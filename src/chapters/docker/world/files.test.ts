import { describe, expect, it } from 'vitest';
import {
  createFS,
  createShell,
  execute,
  promptText,
  type ShellState,
} from '../../../simulators/shell';
import { baseDirs, baseFiles, baseMeta, composeYaml } from './files';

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

describe('Lumen prod-01 server (B1: done when)', () => {
  it('the session starts in home, not /srv/lumen (M1.7 is discovering that path)', () => {
    expect(promptText(session())).toBe('dev@prod-01:~$ ');
  });

  it('navigates to the project and reads compose.yaml', () => {
    const result = run(session(), 'cd /srv/lumen', 'cat compose.yaml');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe(composeYaml);
    expect(promptText(result.state)).toBe('dev@prod-01:/srv/lumen$ ');
  });

  it('ls hides .env and ls -la shows it with mode 600 owned by dev', () => {
    const state = run(session(), 'cd /srv/lumen').state;
    expect(execute('ls', state).stdout).toBe('compose.yaml\n');
    const longListing = execute('ls -la', state).stdout;
    expect(longListing).toMatch(/-rw------- 1 dev\s+dev\s+\d+ .+ \.env/);
  });

  it('cat .env | grep KEY finds the payments key', () => {
    const result = run(session(), 'cd /srv/lumen', 'cat .env | grep KEY');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('PAYMENT_API_KEY=demo-pay-0a1b2c3d\n');
  });

  it('the compose file declares what the script needs', () => {
    for (const name of [
      'lumen-web',
      'lumen-api',
      'lumen-worker',
      'lumen-redis',
      'lumen-db',
      'lumen-migrations',
    ]) {
      expect(composeYaml).toContain(`container_name: ${name}`);
    }
    expect(composeYaml).toContain('mem_limit: 256m');
    expect(composeYaml).toContain('PAYMENT_API_KEY: ${PAYMENT_API_KEY}');
    expect(composeYaml).toContain('SMTP_PASSWORD: ${SMTP_PASSWORD}');
    expect(composeYaml).toContain('DB_HOST: db');
  });
});
