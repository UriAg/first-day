import { describe, expect, it } from 'vitest';
import { writeFile } from '../shell';
import { composeBehaviors, composeMachine } from './fixture-compose';
import { advance, interrupt, run, type Machine } from './machine';
import type { AppBehavior } from './types';

const text = (r: { output: { text: string }[] }) => r.output.map((c) => c.text).join('');
const plain = (m: Machine, line: string) => run(m, line, {}, { tty: false });

/** The API answers /health with this status. */
function apiHealth(m: Machine, status: number): Machine {
  const api = composeBehaviors.api as AppBehavior;
  const sick: AppBehavior = {
    ...api,
    onHttp: (ctx, req) =>
      req.path === '/health'
        ? { status, body: status < 400 ? '{"status":"ok"}' : '{"status":"error"}' }
        : (api.onHttp?.(ctx, req) ?? { status: 404, body: '' }),
  };
  return { ...m, behaviors: { ...m.behaviors, api: sick } };
}

describe('docker compose up --wait', () => {
  it('waits for the healthcheck; containers without one count as Healthy when running (act4-27)', () => {
    const r = plain(
      apiHealth(composeMachine(), 200),
      'docker compose up -d --wait --force-recreate api worker',
    );
    expect(r.exitCode).toBe(0);
    const lines = text(r).split('\n');
    expect(lines).toContain(' Container lumen-api Waiting ');
    expect(lines[lines.length - 2]).toBe(' Container lumen-api Healthy ');
    // The first probe comes one interval (30 s) after the start.
    expect(r.machine.world.now - composeMachine().world.now).toBeGreaterThanOrEqual(30_000);
  });

  it('--wait does not roll back: unhealthy ends it with exit 1 and the new container stays (act4-28)', () => {
    const r = plain(
      apiHealth(composeMachine(), 503),
      'docker compose up -d --wait --force-recreate api',
    );
    expect(r.exitCode).toBe(1);
    expect(text(r).endsWith('container lumen-api is unhealthy\n')).toBe(true);
    const api = r.machine.world.containers.find((c) => c.name === 'lumen-api');
    expect(api?.state.status).toBe('running');
    expect(api?.state.health).toBe('unhealthy');
  });

  it('the health log keeps each probe: curl -f exits 22 with its progress meter (act4-29)', () => {
    const r = plain(
      apiHealth(composeMachine(), 503),
      'docker compose up -d --wait --force-recreate api',
    );
    const health = text(plain(r.machine, "docker inspect -f '{{json .State.Health}}' lumen-api"));
    const parsed = JSON.parse(health) as {
      FailingStreak: number;
      Log: { ExitCode: number; Output: string }[];
    };
    expect(parsed.FailingStreak).toBe(3);
    expect(parsed.Log).toHaveLength(3);
    expect(parsed.Log[0]?.ExitCode).toBe(22);
    expect(parsed.Log[0]?.Output).toBe(
      '  % Total    % Received % Xferd  Average Speed  Time    Time    Time   Current\n                                 Dload  Upload  Total   Spent   Left   Speed\n\r  0      0   0      0   0      0      0      0                              0\ncurl: (22) The requested URL returned error: 503\n',
    );
  });

  it('--wait-timeout: application not healthy after N s, exit 1 (act4-42)', () => {
    const r = plain(
      apiHealth(composeMachine(), 503),
      'docker compose up -d --wait --wait-timeout 20 --force-recreate api',
    );
    expect(r.exitCode).toBe(1);
    expect(text(r).endsWith('application not healthy after 20s\n')).toBe(true);
  });

  it('a waited container that exits fails the wait at once, whatever its code and run time (act4-43)', () => {
    // The fixture's migrations run 2.87 s and exit 0, during a recreation.
    const r = plain(
      apiHealth(composeMachine(), 200),
      'docker compose up -d --wait --force-recreate api worker migrations',
    );
    expect(r.exitCode).toBe(1);
    const out = text(r);
    expect(out.endsWith('container lumen-migrations exited (0)\n')).toBe(true);
    expect(out).not.toContain('Container lumen-migrations Healthy');
    expect(out).not.toContain('Container lumen-api Healthy');
    const api = r.machine.world.containers.find((c) => c.name === 'lumen-api');
    expect(api?.state.health).toBe('starting');
  });

  it('also when nothing was recreated: the plain form waits for the one-off too (act4-26)', () => {
    const r = plain(composeMachine(), 'docker compose up -d --wait');
    expect(r.exitCode).toBe(1);
    expect(text(r).endsWith('container lumen-migrations exited (0)\n')).toBe(true);
  });

  it('in a terminal it is a stream; Ctrl+C ends it with 130 and leaves the containers (act4-41)', () => {
    const started = run(
      apiHealth(composeMachine(), 503),
      'docker compose up -d --wait --force-recreate api',
    );
    expect(started.machine.stream?.wait).toBeDefined();
    const later = advance(started.machine, 5000);
    expect(text(later)).toContain('Waiting');
    const stopped = interrupt(later.machine);
    expect(stopped.stream).toBeUndefined();
    expect(stopped.host.lastExit).toBe(130);
    expect(stopped.world.containers.find((c) => c.name === 'lumen-api')?.state.status).toBe(
      'running',
    );
  });

  it('in a terminal the frame freezes on failure and $? is 1', () => {
    let m = run(
      apiHealth(composeMachine(), 503),
      'docker compose up -d --wait --force-recreate api',
    ).machine;
    let out = '';
    for (let i = 0; i < 200 && m.stream; i++) {
      const step = advance(m, 1000);
      out += text(step);
      m = step.machine;
    }
    expect(out.endsWith('\x1b[?25hcontainer lumen-api is unhealthy\n')).toBe(true);
    expect(m.host.lastExit).toBe(1);
  });
});

describe('Compose interpolation', () => {
  it('the shell environment wins over .env (a prefix assignment, act4-35)', () => {
    const m = composeMachine();
    const fs = writeFile(
      m.host.fs,
      '/srv/lumen/compose.yaml',
      'services:\n  api:\n    image: lumen-api:${API_TAG:-latest}\n',
    );
    const env = writeFile(fs, '/srv/lumen/.env', 'API_TAG=4f2a91c\n');
    const host = { ...m.host, fs: env };
    expect(text(plain({ ...m, host }, 'docker compose config --images'))).toBe(
      'lumen-api:4f2a91c\n',
    );
    expect(text(plain({ ...m, host }, 'API_TAG=c5a09f3 docker compose config --images'))).toBe(
      'lumen-api:c5a09f3\n',
    );
    const exported = plain({ ...m, host }, 'export API_TAG=d2f6b18').machine;
    expect(text(plain(exported, 'docker compose config --images'))).toBe('lumen-api:d2f6b18\n');
  });

  it('${VAR:-default} takes the default for an empty value (act4-36)', () => {
    const m = composeMachine();
    const fs = writeFile(
      m.host.fs,
      '/srv/lumen/compose.yaml',
      'services:\n  api:\n    image: lumen-api:${API_TAG:-latest}\n',
    );
    const host = { ...m.host, fs: writeFile(fs, '/srv/lumen/.env', 'API_TAG=\n') };
    expect(text(plain({ ...m, host }, 'docker compose config --images'))).toBe(
      'lumen-api:latest\n',
    );
  });

  it('--env-file replaces .env; a missing one is an error with its absolute path (act4-37)', () => {
    const m = composeMachine();
    const fs = writeFile(
      m.host.fs,
      '/srv/lumen/compose.yaml',
      'services:\n  api:\n    image: lumen-api:${API_TAG:-latest}\n',
    );
    const host = { ...m.host, fs: writeFile(fs, '/srv/lumen/rollback.env', 'API_TAG=4f2a91c\n') };
    expect(
      text(plain({ ...m, host }, 'docker compose --env-file rollback.env config --images')),
    ).toBe('lumen-api:4f2a91c\n');
    const missing = plain({ ...m, host }, 'docker compose --env-file nope.env config');
    expect(text(missing)).toBe("couldn't find env file: /srv/lumen/nope.env\n");
    expect(missing.exitCode).toBe(1);
  });
});
