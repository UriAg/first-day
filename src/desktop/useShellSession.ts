import { useCallback, useRef } from 'react';
import {
  complete as completeLine,
  interrupt as interruptMachine,
  isStreaming,
  poll,
  prompt as machinePrompt,
  run as runMachine,
  type Machine,
} from '../simulators/docker';
import { createFS, createShell, type NodeMeta, type ShellState } from '../simulators/shell';
import type { DockerServer } from './dockerServer';
import type { TerminalRunResult } from './terminal/Terminal';

export interface ShellSessionOptions {
  server: DockerServer;
  files: Record<string, string>;
  dirs?: string[];
  meta?: Record<string, NodeMeta>;
}

/** What belongs to one terminal: its host shell and the sessions open in it. */
type Session = Omit<Machine, 'world' | 'behaviors'>;

const chunksToText = (chunks: { text: string }[]) => chunks.map((c) => c.text).join('');

/**
 * A terminal's SSH session on the server: its own shell (cwd, history), nested `exec -it`
 * shells and a `logs -f` that keeps printing. The Docker world is the server's, shared.
 */
export function useShellSession({ server, files, dirs, meta }: ShellSessionOptions) {
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current ??= {
    host: createShell({
      user: 'dev',
      host: 'prod-01',
      home: '/home/dev',
      fs: createFS(files, dirs, meta),
    }),
    sessions: [],
  };

  const machine = useCallback(
    (): Machine => ({
      ...(sessionRef.current as Session),
      world: server.world,
      behaviors: server.behaviors,
    }),
    [server],
  );
  const store = useCallback(
    (next: Machine) => {
      server.replaceWorld(next.world);
      const session: Partial<Machine> = { ...next };
      delete session.world;
      delete session.behaviors;
      sessionRef.current = session as Session;
    },
    [server],
  );

  const prompt = useCallback(() => machinePrompt(machine()), [machine]);
  const busy = useCallback(() => isStreaming(machine()), [machine]);

  const run = useCallback(
    (line: string, columns: number): TerminalRunResult => {
      const current = machine();
      // `ls` lays out its columns by the real terminal width, like in bash.
      const host: ShellState = {
        ...current.host,
        env: { ...current.host.env, COLUMNS: String(columns) },
      };
      const result = runMachine({ ...current, host }, line);
      store(result.machine);
      const output = chunksToText(result.output);
      return result.clear ? { output, clear: true } : { output };
    },
    [machine, store],
  );

  const interrupt = useCallback(() => store(interruptMachine(machine())), [machine, store]);

  /** New output of a `logs -f` after the server advanced. `done` if the stream ended on its own. */
  const pollOutput = useCallback((): { text: string; done: boolean } => {
    const current = machine();
    if (!isStreaming(current)) return { text: '', done: false };
    const result = poll(current);
    store(result.machine);
    return { text: chunksToText(result.output), done: !isStreaming(result.machine) };
  }, [machine, store]);

  /** Tab: completes against the innermost shell (the host's or a container's). */
  const complete = useCallback((before: string) => completeLine(machine(), before), [machine]);

  /**
   * Ctrl+D on an empty line: inside `exec -it` the container's shell ends, like `exit`;
   * on the host the login shell ends and bash says `logout` before the window closes.
   */
  const eof = useCallback((): { output: string; close: boolean } => {
    const current = machine();
    if (current.sessions.length === 0) return { output: 'logout\n', close: true };
    const result = runMachine(current, 'exit');
    store(result.machine);
    return { output: chunksToText(result.output), close: false };
  }, [machine, store]);

  return { prompt, run, busy, interrupt, pollOutput, complete, eof };
}
