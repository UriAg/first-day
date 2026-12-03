import { useCallback, useRef } from 'react';
import {
  createFS,
  createShell,
  execute,
  promptText,
  type NodeMeta,
  type ShellState,
} from '../simuladores/shell';
import type { TerminalRunResult } from './terminal/Terminal';

export interface ShellSessionOptions {
  files: Record<string, string>;
  dirs?: string[];
  meta?: Record<string, NodeMeta>;
}

/**
 * Sesión de shell de la terminal: guarda el estado del shell simulado entre comandos.
 * En B3 esto pasa a un store compartido con el motor de misiones.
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
    // `ls` arma sus columnas según el ancho real de la terminal, como en bash.
    const withColumns = { ...current, env: { ...current.env, COLUMNS: String(columns) } };
    const result = execute(line, withColumns);
    stateRef.current = result.state;
    // `output` respeta el orden real de stdout y stderr intercalados.
    const output = result.output
      ? result.output.map((chunk) => chunk.text).join('')
      : result.stdout + result.stderr;
    return result.clear ? { output, clear: true } : { output };
  }, []);

  return { prompt, run };
}
