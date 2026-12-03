/**
 * FS de prueba para los tests del shell. Ficticio, parecido al servidor de Lumen.
 */
import { createFS } from './fs';
import { createShell, execute } from './shell';
import type { ExternalCommand, ShellResult, ShellState } from './types';

export const COMPOSE =
  'services:\n  api:\n    image: lumen-api:4f2a91c\n  db:\n    image: mysql:8\n';
export const ENV_FILE = 'DB_HOST=db\nPAYMENT_API_KEY=pk_test_123\nSMTP_PASSWORD=hunter2\n';

export function testShell(overrides: Partial<Parameters<typeof createShell>[0]> = {}): ShellState {
  const fs = createFS(
    {
      '/home/dev/.bashrc': '# ~/.bashrc\n',
      '/home/dev/notas.txt': 'uno\ndos\ntres\n',
      '/srv/lumen/compose.yaml': COMPOSE,
      '/srv/lumen/.env': ENV_FILE,
      '/root/secreto.txt': 'x\n',
    },
    ['/tmp', '/srv/lumen/data'],
    {
      '/home/dev': { owner: 'dev', group: 'dev' },
      '/home/dev/.bashrc': { owner: 'dev', group: 'dev' },
      '/home/dev/notas.txt': { owner: 'dev', group: 'dev', mtime: Date.UTC(2025, 10, 28, 9, 5) },
      '/root': { mode: '700' },
      '/tmp': { mode: '1777' },
    },
  );
  return createShell({ user: 'dev', host: 'prod-01', home: '/home/dev', fs, ...overrides });
}

/** Ejecuta varias líneas en orden y devuelve el último resultado. */
export function run(
  state: ShellState,
  lines: string[],
  externals?: Record<string, ExternalCommand>,
): ShellResult {
  let current = state;
  let last: ShellResult | undefined;
  for (const line of lines) {
    last = execute(line, current, externals);
    current = last.state;
  }
  if (last === undefined) throw new Error('run: sin líneas');
  return last;
}
