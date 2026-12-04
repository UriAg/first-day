import { useCallback, useRef } from 'react';
import {
  createFS,
  createShell,
  execute,
  promptText,
  type NodeMeta,
  type ShellState,
} from '../simulators/shell';
import type { TerminalRunResult } from './terminal/Terminal';

export interface ShellSessionOptions {
  files: Record<string, string>;
  dirs?: string[];
  meta?: Record<string, NodeMeta>;
}

/**
 * Terminal shell session: keeps the simulated shell state between commands.
 * In B3 this moves to a store shared with the mission engine.
 */
export function useShellSession({ files, dirs, meta }: ShellSessionOptions) {
  const stateRef = useRef<ShellState | null>(null);
  stateRef.current ??= createShell({
    user: 'dev',
    host: 'prod-01',
    home: '/home/dev',
    fs: createFS(files, dirs, meta),
  });

  const prompt = useCallback(() => promptText(stateRef.current as ShellState), []);

  const run = useCallback((line: string, columns: number): TerminalRunResult => {
    const current = stateRef.current as ShellState;
    // `ls` lays out its columns by the real terminal width, like in bash.
    const withColumns = { ...current, env: { ...current.env, COLUMNS: String(columns) } };
    const result = execute(line, withColumns);
    stateRef.current = result.state;
    // `output` keeps the real interleaved order of stdout and stderr.
    const output = result.output
      ? result.output.map((chunk) => chunk.text).join('')
      : result.stdout + result.stderr;
    return result.clear ? { output, clear: true } : { output };
  }, []);

  return { prompt, run };
}
