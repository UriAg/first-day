import { useCallback, useEffect, useRef } from 'react';
import { createMachine } from '../simulators/docker';
import { createFS, createShell, type NodeMeta } from '../simulators/shell';
import {
  complete as completeLine,
  createWorkstation,
  endOfInput,
  interrupt as interruptWorkstation,
  isStreaming,
  poll,
  prompt as workstationPrompt,
  run as runWorkstation,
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

const shellOf = ({ host, files, dirs, meta }: MachineFiles) =>
  createShell({ user: USER, host, home: HOME, fs: createFS(files, dirs, meta) });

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
}: ShellSessionOptions) {
  const listeners = useRef({ onEvents, onOutput, stop });
  useEffect(() => {
    listeners.current = { onEvents, onOutput, stop };
  }, [onEvents, onOutput, stop]);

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

  /** The workstation with the server's current world and disk (shared by every Terminal). */
  const current = useCallback((): Workstation => {
    const ws = ref.current as Workstation;
    return {
      ...ws,
      remote: { ...ws.remote, world: server.world, host: { ...ws.remote.host, fs: server.files } },
    };
  }, [server]);
  const store = useCallback(
    (next: Workstation) => {
      server.replaceWorld(next.remote.world);
      server.replaceFiles(next.remote.host.fs);
      ref.current = next;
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
      return {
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
      if (stopped !== null) return { output: stopped };
      const ws = current();
      // `ls` lays out its columns by the real terminal width, like in bash.
      const withColumns = (env: Record<string, string>) => ({ ...env, COLUMNS: String(columns) });
      const sized: Workstation = {
        ...ws,
        local: { ...ws.local, env: withColumns(ws.local.env) },
        remote: { ...ws.remote, host: { ...ws.remote.host, env: withColumns(ws.remote.host.env) } },
      };
      return toTerminal(runWorkstation(sized, line), line);
    },
    [current, toTerminal],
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

  return { prompt, run, busy, interrupt, pollOutput, complete, eof };
}
