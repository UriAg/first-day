import { describe, expect, it } from 'vitest';
import {
  createFS,
  createShell,
  execute,
  promptText,
  type ShellState,
} from '../../../simuladores/shell';
import { baseDirs, baseFiles, baseMeta, composeYaml } from './archivos';

function session(): ShellState {
  return createShell({
    user: 'dev',
    host: 'prod-01',
    home: '/home/dev',
    fs: createFS(baseFiles, baseDirs, baseMeta),
  });
}

function run(state: ShellState, ...lines: string[]) {
  let current = state;
  let last = execute('', current);
  for (const line of lines) {
    last = execute(line, current);
    current = last.state;
  }
  return last;
}

describe('servidor prod-01 de Lumen (B1: terminado cuando)', () => {
  it('la sesión arranca en el home, no en /srv/lumen (M1.7 es descubrir esa ruta)', () => {
    expect(promptText(session())).toBe('dev@prod-01:~$ ');
  });

  it('se navega hasta el proyecto y se lee el compose.yaml', () => {
    const result = run(session(), 'cd /srv/lumen', 'cat compose.yaml');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe(composeYaml);
    expect(promptText(result.state)).toBe('dev@prod-01:/srv/lumen$ ');
  });

  it('ls oculta el .env y ls -la lo muestra con permisos 600 de dev', () => {
    const state = run(session(), 'cd /srv/lumen').state;
    expect(execute('ls', state).stdout).toBe('compose.yaml\n');
    const largo = execute('ls -la', state).stdout;
    expect(largo).toMatch(/-rw------- 1 dev\s+dev\s+\d+ .+ \.env/);
  });

  it('cat .env | grep KEY encuentra la clave de pagos', () => {
    const result = run(session(), 'cd /srv/lumen', 'cat .env | grep KEY');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('PAYMENT_API_KEY=demo-pay-0a1b2c3d\n');
  });

  it('el compose declara lo que el guion necesita', () => {
    for (const nombre of [
      'lumen-web',
      'lumen-api',
      'lumen-worker',
      'lumen-redis',
      'lumen-db',
      'lumen-migrations',
    ]) {
      expect(composeYaml).toContain(`container_name: ${nombre}`);
    }
    expect(composeYaml).toContain('mem_limit: 256m');
    expect(composeYaml).toContain('PAYMENT_API_KEY: ${PAYMENT_API_KEY}');
    expect(composeYaml).toContain('SMTP_PASSWORD: ${SMTP_PASSWORD}');
    expect(composeYaml).toContain('DB_HOST: db');
  });
});
