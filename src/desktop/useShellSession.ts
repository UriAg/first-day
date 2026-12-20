import { useCallback, useEffect, useRef } from 'react';
import { cancelQuestion, createMachine, pendingQuestion } from '../simulators/docker';
import { createFS, createShell, writeFile, type NodeMeta } from '../simulators/shell';
import {
  closeEditor,
  complete as completeLine,
  createWorkstation,
  editing,
  endOfInput,
  historyScope as workstationHistoryScope,
  interrupt as interruptWorkstation,
  isStreaming,
  poll,
  prompt as workstationPrompt,
  run as runWorkstation,
  saveEditor,
  activeMachine,
  withMachine,
  type RemoteHost,
  type SshServer,
  type Workstation,
  type WorkstationEvent,
  type WorkstationResult,
} from '../simulators/ssh';
import type { DockerServer } from './dockerServer';
import type { TerminalRunResult } from './terminal/Terminal';

export interface MachineFiles {
  host: string;
  files: Record<string, string>;
  dirs?: string[];
  meta?: Record<string, NodeMeta>;
  /** `dev` may use `sudo` (true), is not in the sudoers file (false); missing: no `sudo`. */
  sudoer?: boolean;
}

export interface ShellSessionOptions {
  /** The server's Docker world, shared by every terminal. */
  server: DockerServer;
  /** The notebook where the terminal opens. */
  local: MachineFiles;
  /** The server's filesystem (its host shell). */
  remote: MachineFiles;
  ssh: {
    server: SshServer;
    lastLogin: { time: number; from: string };
    address: string;
  };
  /** What happened on each line (for the mission engine). */
  onEvents?: (events: WorkstationEvent[]) => void;
  /**
   * What the Terminal showed: the output of a line, or new output of a command that keeps
   * printing (`line` null). Missions read the screen here, not what the user typed.
   */
  onOutput?: (line: string | null, chunks: { stream: 'stdout' | 'stderr'; text: string }[]) => void;
  /**
   * Checked before a line runs. Returns what to print instead if the line must not run (a
   * mission guard stopped it; the explanation arrives through the chat), or null.
   */
  stop?: (line: string) => string | null;
  /**
   * Other servers the notebook reaches (staging-01 from Act 6): each one's starting machine and
   * the shared `DockerServer` that holds its current world and disk. Read on every line, so a
   * server that appears later (a new act) is reachable from terminals already open.
   */
  others?: () => OtherServer[];
  /** The workstation after each line (the engine reads which server the Terminal is on). */
  onWorkstation?: (ws: Workstation) => void;
}

export interface OtherServer {
  host: RemoteHost;
  docker: DockerServer;
}

/**
 * The workstation with every server's current world and disk: prod-01's from `server`, the
 * others' from theirs. A server in `others` the workstation did not have yet is added.
 */
export function withServers(
  ws: Workstation,
  server: DockerServer,
  others: readonly OtherServer[],
): Workstation {
  const remote = {
    ...ws.remote,
    world: server.world,
    host: { ...ws.remote.host, fs: server.files },
  };
  const hosts = others.map(({ host, docker }) => {
    const known = ws.others?.find((o) => o.server.hostname === host.server.hostname) ?? host;
    const machine = known.machine;
    return {
      ...known,
      machine: { ...machine, world: docker.world, host: { ...machine.host, fs: docker.files } },
    };
  });
  return { ...ws, remote, ...(hosts.length > 0 ? { others: hosts } : {}) };
}

/**
 * The workstation with an act's notebook files and `sudo` rights applied in place (a window left
 * open across an act change): cwd, history and the SSH connection stay.
 */
export function withActSetup(
  ws: Workstation,
  local: MachineFiles,
  remote: Pick<MachineFiles, 'sudoer'>,
): Workstation {
  let fs = ws.local.fs;
  for (const [path, content] of Object.entries(local.files)) {
    fs = writeFile(fs, path, content, local.meta?.[path] ?? {});
  }
  const sudo = (s: boolean | undefined) => (s === undefined ? {} : { sudoer: s });
  return {
    ...ws,
    local: { ...ws.local, fs, ...sudo(local.sudoer) },
    remote: { ...ws.remote, host: { ...ws.remote.host, ...sudo(remote.sudoer) } },
  };
}

const USER = 'dev';
const HOME = '/home/dev';

const chunksToText = (chunks: { text: string }[]) => chunks.map((c) => c.text).join('');

/**
 * Output chunks with their simulated times (`at`) as delays from the first one, so the terminal
 * can draw a command that takes seconds as it happens. A chunk without `at` follows the previous.
 */
export function toTimed(
  chunks: { text: string; at?: number }[],
): { text: string; delay: number }[] | undefined {
  const first = chunks.find((c) => c.at !== undefined)?.at;
  if (first === undefined) return undefined;
  let delay = 0;
  return chunks.map((c) => {
    if (c.at !== undefined) delay = Math.max(delay, c.at - first);
    return { text: c.text, delay };
  });
}

const shellOf = ({ host, files, dirs, meta, sudoer }: MachineFiles) => ({
  ...createShell({ user: USER, host, home: HOME, fs: createFS(files, dirs, meta) }),
  ...(sudoer === undefined ? {} : { sudoer }),
});

/**
 * One terminal window: a shell on the notebook, from which `ssh` reaches the server. The
 * server's Docker world is shared through `DockerServer`; the rest (cwd, history, the SSH
 * connection, `exec -it` sessions, a `logs -f`) belongs to this terminal.
 */
export function useShellSession({
  server,
  local,
  remote,
  ssh,
  onEvents,
  onOutput,
  stop,
  others,
  onWorkstation,
}: ShellSessionOptions) {
  const listeners = useRef({ onEvents, onOutput, stop, others, onWorkstation });
  useEffect(() => {
    listeners.current = { onEvents, onOutput, stop, others, onWorkstation };
  }, [onEvents, onOutput, stop, others, onWorkstation]);

  const ref = useRef<Workstation | null>(null);
  ref.current ??= createWorkstation(
    shellOf(local),
    // The servers are Ubuntu: `dev`'s umask is 002 (a redirection's new file is -rw-rw-r--).
    createMachine(
      { ...shellOf(remote), umask: '002' },
      server.world,
      server.behaviors,
      server.hooks,
    ),
    ssh.server,
    ssh.lastLogin,
    ssh.address,
  );

  // A window left open across an act change keeps its shells: the new act's notebook files (the
  // `staging-01` alias from Act 6) and `sudo` rights (from Act 8) are applied to them in place, so
  // its cwd and SSH connection survive (playtest 2026-12-19: `sudo` and `ssh staging-01` failed
  // until a new window was opened).
  const setup = `${JSON.stringify(local.files)}|${String(local.sudoer)}|${String(remote.sudoer)}`;
  const applied = useRef(setup);
  useEffect(() => {
    if (applied.current === setup || !ref.current) return;
    applied.current = setup;
    ref.current = withActSetup(ref.current, local, remote);
    // `setup` stands for `local` and `remote`, which are new objects on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setup]);

  /** The workstation with the server's current world and disk (shared by every Terminal). */
  const current = useCallback(
    (): Workstation =>
      withServers(ref.current as Workstation, server, listeners.current.others?.() ?? []),
    [server],
  );
  const store = useCallback(
    (next: Workstation) => {
      server.replaceWorld(next.remote.world);
      server.replaceFiles(next.remote.host.fs);
      for (const { host, docker } of listeners.current.others?.() ?? []) {
        const machine = next.others?.find(
          (o) => o.server.hostname === host.server.hostname,
        )?.machine;
        if (!machine) continue;
        docker.replaceWorld(machine.world);
        docker.replaceFiles(machine.host.fs);
      }
      ref.current = next;
      listeners.current.onWorkstation?.(next);
    },
    [server],
  );

  const toTerminal = useCallback(
    (result: WorkstationResult, line: string | null): TerminalRunResult => {
      store(result.workstation);
      if (result.events.length > 0) listeners.current.onEvents?.(result.events);
      if (result.output.length > 0) {
        listeners.current.onOutput?.(
          line,
          result.output.map(({ stream, text }) => ({ stream, text })),
        );
      }
      const timed = toTimed(result.output);
      const edit = editing(result.workstation);
      return {
        ...(edit ? { edit } : {}),
        output: chunksToText(result.output),
        ...(timed ? { timed } : {}),
        ...(result.clear ? { clear: true } : {}),
        ...(result.close ? { close: true } : {}),
      };
    },
    [store],
  );

  const prompt = useCallback(() => workstationPrompt(current()), [current]);
  const busy = useCallback(() => isStreaming(current()), [current]);

  const run = useCallback(
    (line: string, columns: number): TerminalRunResult => {
      const stopped = line.trim() === '' ? null : (listeners.current.stop?.(line) ?? null);
      if (stopped !== null) {
        // A stopped answer to a `[y/N]` question: the question ends without it.
        const ws = current();
        const machine = ws.connected ? activeMachine(ws) : undefined;
        if (machine && pendingQuestion(machine)) {
          store(withMachine(ws, ws.at ?? ws.server.hostname, cancelQuestion(machine)));
        }
        return { output: stopped };
      }
      const open = current();
      // An editor left open (it always closes first) does not reopen on the next line.
      const ws = editing(open) ? closeEditor(open) : open;
      // `ls` lays out its columns by the real terminal width, like in bash.
      const withColumns = (env: Record<string, string>) => ({ ...env, COLUMNS: String(columns) });
      const sized: Workstation = {
        ...ws,
        local: { ...ws.local, env: withColumns(ws.local.env) },
        remote: { ...ws.remote, host: { ...ws.remote.host, env: withColumns(ws.remote.host.env) } },
      };
      return toTerminal(runWorkstation(sized, line), line);
    },
    [current, store, toTerminal],
  );

  const interrupt = useCallback(() => store(interruptWorkstation(current())), [current, store]);

  /** New output of a `logs -f` after the server advanced. `done` if the stream ended on its own. */
  const pollOutput = useCallback((): { text: string; done: boolean } => {
    const ws = current();
    if (!isStreaming(ws)) return { text: '', done: false };
    const result = poll(ws);
    store(result.workstation);
    if (result.output.length > 0) {
      listeners.current.onOutput?.(
        null,
        result.output.map(({ stream, text }) => ({ stream, text })),
      );
    }
    return { text: chunksToText(result.output), done: !isStreaming(result.workstation) };
  }, [current, store]);

  /** Tab: completes where the user is (notebook, server or container). */
  const complete = useCallback((before: string) => completeLine(current(), before), [current]);

  /** Ctrl+D on an empty line. */
  const eof = useCallback(() => toTerminal(endOfInput(current()), null), [current, toTerminal]);

  /** Whose history the arrow keys go through (the notebook, a server, a container's shell). */
  const historyScope = useCallback(() => workstationHistoryScope(current()), [current]);

  /** The editor's Save: the file is written (or nano's error comes back). */
  const saveEdit = useCallback(
    (content: string): string | undefined => {
      const result = saveEditor(current(), content);
      store(result.workstation);
      if (result.events.length > 0) listeners.current.onEvents?.(result.events);
      return result.error;
    },
    [current, store],
  );
  const closeEdit = useCallback(() => store(closeEditor(current())), [current, store]);

  return {
    prompt,
    run,
    busy,
    interrupt,
    pollOutput,
    complete,
    eof,
    historyScope,
    saveEdit,
    closeEdit,
  };
}
