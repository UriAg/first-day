/**
 * B5: commands that change the world (`restart`, `stop`, `start`, `rm`, `run`, `compose up -d`,
 * `compose restart|stop|start|down`) and the Docker rules behind them. Outputs are compared with
 * the real captures in reference/outputs (Engine 29.10, Compose v5.8): IDs and times differ, so
 * the goldens are the outputs without them.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { composeServices } from './compose-project';
import { lowestFreeIp } from './daemon';
import { composeMachine, COMPOSE_YAML, dotenv, editEnv, T0 } from './fixture-compose';
import { advance, run, type Machine } from './machine';
import { composeService, container } from './predicates';
import type { Container, SimEvent } from './types';

interface Shot {
  stdout: string;
  stderr: string;
  exit: number;
  machine: Machine;
  events: SimEvent[];
  output: { stream: string; text: string; at?: number }[];
}

/** Runs a line. `tty: false` is a one-shot `ssh prod-01 <line>` (no terminal). */
function sh(machine: Machine, line: string, tty = true): Shot {
  const result = run(machine, line, {}, { tty });
  const text = (stream: string) =>
    result.output
      .filter((c) => c.stream === stream)
      .map((c) => c.text)
      .join('');
  return {
    stdout: text('stdout'),
    stderr: text('stderr'),
    exit: result.exitCode,
    machine: result.machine,
    events: result.events,
    output: result.output,
  };
}

/** A capture's output (between the `$ command` line and `[exit N]`) and its exit code. */
function reference(name: string): { body: string; exit: number } {
  const text = readFileSync(`reference/outputs/${name}.txt`, 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const exitAt = lines.findIndex((l) => /^\[exit \d+\]$/.test(l));
  return {
    body: lines.slice(1, exitAt).join('\n') + (exitAt > 1 ? '\n' : ''),
    exit: Number(/\d+/.exec(lines[exitAt] ?? '')?.[0]),
  };
}

const byName = (m: Machine, name: string): Container => {
  const found = m.world.containers.find((c) => c.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

/** Without the cursor-show code that ends each frame. */
const SHOW_CURSOR = '\u001b[?25h';
const dropShow = (text: string) =>
  text.endsWith(SHOW_CURSOR) ? text.slice(0, -SHOW_CURSOR.length) : text;

const sortedLines = (text: string) => text.split('\n').filter(Boolean).sort();

/** The project after Lucía's edit to `.env`. */
const edited = () => editEnv(composeMachine(), dotenv('demo-pay-new'));

describe('docker restart', () => {
  it('prints the name and the variable is still the old one (reference 39)', () => {
    const r = sh(
      edited(),
      'docker restart lumen-api && docker exec lumen-api printenv PAYMENT_API_KEY',
    );
    expect(r.stdout).toBe('lumen-api\ndemo-pay-old\n');
    expect(r.exit).toBe(0);
  });

  it('restart keeps the config the container was created with', () => {
    const before = edited();
    const after = sh(before, 'docker restart lumen-api').machine;
    expect(byName(after, 'lumen-api').config).toEqual(byName(before, 'lumen-api').config);
  });

  it('keeps the ID, updates StartedAt, appends the start-up and resets RestartCount and health', () => {
    const before = composeMachine();
    const old = byName(before, 'lumen-api');
    const tweaked: Machine = {
      ...before,
      world: {
        ...before.world,
        containers: before.world.containers.map((c) =>
          c.id === old.id ? { ...c, state: { ...c.state, restartCount: 3 } } : c,
        ),
      },
    };
    const r = sh(tweaked, 'docker container restart lumen-api');
    const api = byName(r.machine, 'lumen-api');
    expect(api.id).toBe(old.id);
    expect(api.created).toBe(old.created);
    expect(api.state.startedAt).toBeGreaterThan(old.state.startedAt);
    expect(api.state.restartCount).toBe(0);
    expect(api.state.health).toBe('starting');
    expect(api.logs.slice(0, old.logs.length)).toEqual(old.logs);
    expect(api.logs.length).toBe(old.logs.length + 2);
    expect(r.events).toContainEqual({
      type: 'container.restarted',
      id: old.id,
      name: 'lumen-api',
      policy: false,
    });
    // Reference act2-06.
    expect(
      sh(r.machine, "docker inspect -f '{{.RestartCount}} {{.State.Health.Status}}' lumen-api")
        .stdout,
    ).toBe('0 starting\n');
  });

  it('takes the time of a stop and a start, and prints the name when it is back', () => {
    const before = composeMachine();
    const r = sh(before, 'docker restart lumen-api');
    expect(r.output).toEqual([{ stream: 'stdout', text: 'lumen-api\n', at: T0 + 600 }]);
    expect(r.machine.world.now).toBe(T0 + 600);
  });

  it('health goes back to healthy after the first probe (30 s)', () => {
    const r = sh(composeMachine(), 'docker restart lumen-api');
    const later = advance(r.machine, 31_000).machine;
    expect(byName(later, 'lumen-api').state.health).toBe('healthy');
  });

  it('a container that does not exist is an error, reported after the rest', () => {
    const r = sh(composeMachine(), 'docker restart nope lumen-redis');
    expect(r.stdout).toBe('lumen-redis\n');
    expect(r.stderr).toBe('Error response from daemon: No such container: nope\n');
    expect(r.exit).toBe(1);
  });
});

describe('docker stop and start', () => {
  it('stop prints the name (reference 44) and frees the address', () => {
    const r = sh(composeMachine(), 'docker stop lumen-worker');
    expect(r.stdout).toBe(reference('44-stop').body);
    const worker = byName(r.machine, 'lumen-worker');
    expect(worker.state.status).toBe('exited');
    expect(worker.state.exitCode).toBe(0);
    expect(worker.ipAddress).toBe('');
    expect(
      sh(r.machine, 'docker ps -a --format "{{.Names}} {{.Status}}" --filter name=lumen-worker')
        .stdout,
    ).toBe('lumen-worker Exited (0) Less than a second ago\n');
  });

  it('start prints the name (reference 45) and takes the lowest free address', () => {
    const stopped = sh(composeMachine(), 'docker stop lumen-worker lumen-api').machine;
    const r = sh(stopped, 'docker start lumen-api');
    expect(r.stdout).toBe('lumen-api\n');
    // .4 (the worker's) and .5 (the api's) are free: the lowest goes to the api.
    expect(byName(r.machine, 'lumen-api').ipAddress).toBe('172.18.0.4');
    expect(sh(r.machine, 'docker start lumen-worker').stdout).toBe(reference('45-start').body);
  });

  it('stop + start is a restart in place', () => {
    const before = composeMachine();
    const after = sh(before, 'docker stop lumen-api && docker start lumen-api').machine;
    expect(container('lumen-api').restartedInPlaceSince(before.world)(after.world)).toBe(true);
    expect(container('lumen-api').idChangedSince(before.world)(after.world)).toBe(false);
  });

  it('an app that ignores SIGTERM is killed at the timeout with 137', () => {
    const m = composeMachine();
    const slow: Machine = {
      ...m,
      behaviors: { ...m.behaviors, worker: { stop: { after: 60_000, exitCode: 0 } } },
    };
    const r = sh(slow, 'docker stop -t 2 lumen-worker');
    expect(byName(r.machine, 'lumen-worker').state.exitCode).toBe(137);
    expect(r.machine.world.now).toBe(T0 + 2000);
  });
});

describe('docker rm', () => {
  it('a running container fails with the real error (reference 46)', () => {
    const r = sh(composeMachine(), 'docker rm lumen-migrations-x; docker rm lumen-api');
    expect(r.stdout + r.stderr).toBe(reference('46-rm-running').body);
    expect(r.exit).toBe(reference('46-rm-running').exit);
    expect(byName(r.machine, 'lumen-api').state.status).toBe('running');
  });

  it('-f removes it and prints the name (reference act2-10)', () => {
    const before = composeMachine();
    const r = sh(before, 'docker rm -f lumen-api');
    expect(r.stdout).toBe(reference('act2-10-rm-f-api').body);
    expect(r.machine.world.containers.some((c) => c.name === 'lumen-api')).toBe(false);
    expect(r.events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['container.stopped', 'container.removed']),
    );
  });

  it('removes a stopped container; -f ignores one that does not exist', () => {
    const r = sh(composeMachine(), 'docker rm lumen-migrations && docker rm -f nope');
    expect(r.stdout).toBe('lumen-migrations\n');
    expect(r.exit).toBe(0);
  });
});

describe('docker compose up -d', () => {
  it('recreates only the service whose configuration changed (reference act2-02)', () => {
    const before = edited();
    const r = sh(before, 'docker compose up -d', false);
    expect(r.stderr).toBe(reference('act2-02-up-d-recreates-api').body);
    expect(r.stdout).toBe('');
    expect(r.exit).toBe(0);
    for (const name of ['lumen-web', 'lumen-worker', 'lumen-redis', 'lumen-db']) {
      expect(byName(r.machine, name)).toEqual(byName(before, name));
    }
  });

  it('the new container: new ID, current env, fresh logs, RestartCount 0, health starting', () => {
    const before = edited();
    const old = byName(before, 'lumen-api');
    const r = sh(before, 'docker compose up -d');
    const api = byName(r.machine, 'lumen-api');
    expect(api.id).not.toBe(old.id);
    expect(api.config.env).toContain('PAYMENT_API_KEY=demo-pay-new');
    expect(api.logs.map((l) => l.text)).toEqual([
      'Starting Nest application...',
      'Listening on port 3000',
    ]);
    expect(api.state.restartCount).toBe(0);
    expect(api.state.health).toBe('starting');
    expect(sh(r.machine, 'docker exec lumen-api printenv PAYMENT_API_KEY').stdout).toBe(
      'demo-pay-new\n',
    );
    expect(r.events).toContainEqual({
      type: 'container.recreated',
      oldId: old.id,
      newId: api.id,
      name: 'lumen-api',
      project: 'lumen',
      service: 'api',
    });
    expect(
      composeService('lumen', 'api').recreatedWithEnv(
        before.world,
        'PAYMENT_API_KEY',
        'demo-pay-new',
      )(r.machine.world),
    ).toBe(true);
  });

  it('a restart in place does not count as recreated with the change', () => {
    const before = edited();
    const after = sh(before, 'docker compose restart api').machine;
    expect(composeService('lumen', 'api').restartedInPlaceSince(before.world)(after.world)).toBe(
      true,
    );
    expect(
      composeService('lumen', 'api').recreatedWithEnv(
        before.world,
        'PAYMENT_API_KEY',
        'demo-pay-new',
      )(after.world),
    ).toBe(false);
  });

  it('a recreated container gets the lowest free address (reference extra-recreate-keeps-ip)', () => {
    const before = edited();
    // The lowest one free: the one `migrations` released when it ended.
    const ip = lowestFreeIp(before.world, 'lumen_default');
    expect(ip).toBe('172.18.0.4');
    const after = sh(before, 'docker compose up -d').machine;
    expect(byName(after, 'lumen-api').ipAddress).toBe(ip);
    // migrations takes the next free one while it runs, and frees it when it ends.
    expect(byName(after, 'lumen-migrations').ipAddress).toBe('172.18.0.6');
    const later = advance(after, 5000).machine;
    expect(byName(later, 'lumen-migrations').state.status).toBe('exited');
    expect(byName(later, 'lumen-migrations').ipAddress).toBe('');
  });

  it('when a lower address is free, the recreated container moves to it', () => {
    const stopped = sh(edited(), 'docker stop lumen-worker').machine; // frees .4
    const after = sh(stopped, 'docker compose up -d api').machine;
    expect(byName(after, 'lumen-api').ipAddress).toBe('172.18.0.4');
  });

  it('during the recreation the API is not there; it answers once it listens', () => {
    const r = sh(edited(), 'docker compose up -d');
    const api = byName(r.machine, 'lumen-api');
    // The old one stopped at +0.4 s; the new one was created at +0.9 s and started at +3.8 s.
    expect(api.created).toBe(T0 + 900);
    expect(api.state.startedAt).toBe(T0 + 3800);
    const now = sh(
      r.machine,
      'docker exec lumen-web curl -s -o /dev/null -w "%{http_code}\\n" -X POST localhost/api/checkout',
    );
    expect(now.stdout).toBe('502\n');
    const ready = advance(r.machine, 1000).machine;
    const later = sh(
      ready,
      'docker exec lumen-web curl -s -o /dev/null -w "%{http_code}\\n" -X POST localhost/api/checkout',
    );
    expect(later.stdout).toBe('201\n');
  });

  it('with nothing changed, only the exited job starts (reference 42)', () => {
    const r = sh(composeMachine(), 'docker compose up -d', false);
    expect(r.stderr).toBe(reference('42-up-d-nothing-changed').body);
  });

  it('every up -d without names runs migrations again: same container, two runs in its log', () => {
    const before = composeMachine();
    const r = sh(before, 'docker compose up -d');
    const later = advance(r.machine, 5000).machine;
    const job = byName(later, 'lumen-migrations');
    expect(job.id).toBe(byName(before, 'lumen-migrations').id);
    expect(job.state).toMatchObject({ status: 'exited', exitCode: 0 });
    expect(job.logs.filter((l) => l.text === '[migrate] No pending migrations')).toHaveLength(2);
  });

  it('up -d <service> touches that service and reports its dependencies (reference act2-09)', () => {
    const r = sh(edited(), 'docker compose up -d api', false);
    expect(sortedLines(r.stderr)).toEqual(sortedLines(reference('act2-09-up-d-api').body));
    expect(r.stderr.split('\n').slice(2).join('\n')).toBe(
      reference('act2-09-up-d-api').body.split('\n').slice(2).join('\n'),
    );
  });

  it('--force-recreate <service> recreates it even unchanged (reference 43)', () => {
    const r = sh(composeMachine(), 'docker compose up -d --force-recreate api', false);
    expect(r.stderr).toBe(reference('43-up-d-force-recreate').body);
  });

  it('a change only the worker uses recreates only the worker (reference 48)', () => {
    const m = editEnv(composeMachine(), dotenv('demo-pay-old', 'demo-smtp-2'));
    const r = sh(m, 'docker compose up -d worker', false);
    expect(r.stderr).toBe(reference('48-up-d-worker-batch').body);
    const all = sh(m, 'docker compose up -d', false);
    expect(all.stderr).toContain(' Container lumen-api Running \n');
    expect(all.stderr).toContain(' Container lumen-worker Recreate \n');
  });

  it('after rm -f, up -d creates the missing container (reference act2-11)', () => {
    const removed = sh(composeMachine(), 'docker rm -f lumen-api').machine;
    const r = sh(removed, 'docker compose up -d', false);
    const ref = reference('act2-11-up-d-after-rm').body;
    expect(sortedLines(r.stderr)).toEqual(sortedLines(ref));
    expect(r.stderr.split('\n').slice(4).join('\n')).toBe(ref.split('\n').slice(4).join('\n'));
    expect(byName(r.machine, 'lumen-api').state.status).toBe('running');
  });

  it('progress goes to stderr, so a pipe does not filter it (reference act2-15)', () => {
    const r = sh(composeMachine(), 'docker compose up -d | grep -c Running', false);
    const ref = reference('act2-15-compose-up-to-grep').body.split('\n');
    expect(sortedLines(r.stderr)).toEqual(sortedLines(ref.slice(0, 7).join('\n')));
    expect(r.stdout).toBe('0\n');
    expect(r.exit).toBe(1);
  });

  it('with 2>&1 the progress goes through the pipe', () => {
    const r = sh(composeMachine(), 'docker compose up -d 2>&1 | grep -c Running');
    expect(r.stdout).toBe('5\n');
    expect(r.stderr).toBe('');
  });

  it('the snapshot hash helper agrees with the label up -d writes', () => {
    const m = composeMachine();
    const { services } = composeServices(
      'lumen',
      COMPOSE_YAML,
      { DB_PASSWORD: 'demo-db', PAYMENT_API_KEY: 'demo-pay-old', SMTP_PASSWORD: 'demo-smtp-1' },
      '/srv/lumen',
    );
    for (const s of services) {
      expect(byName(m, s.containerName).config.labels['com.docker.compose.config-hash']).toBe(
        s.hash,
      );
    }
  });

  it('without -d inside a pipe it answers honestly and runs nothing', () => {
    const m = edited();
    const r = sh(m, 'docker compose up | cat');
    expect(r.stderr).toMatch(/^simulador: docker compose up sin -d/);
    expect(r.machine.world).toEqual(m.world);
  });
});

describe('docker compose up -d in a terminal', () => {
  /** The capture's frames, after the `docker:cli` pull that precedes them. */
  const captured = readFileSync('reference/outputs/tty-up-d-recreates-api.txt', 'utf8')
    .replace(/\r\n/g, '\n')
    .split('\x1b[?25h')
    .map((frame) => frame.slice(frame.indexOf('\x1b[?25l')))
    .filter((frame) => frame.startsWith('\x1b[?25l'));

  it('draws the live view on stderr, frame by frame in time', () => {
    const r = sh(edited(), 'docker compose up -d');
    expect(r.stdout).toBe('');
    expect(r.output.every((c) => c.stream === 'stderr' && c.at !== undefined)).toBe(true);
    const times = r.output.map((c) => c.at ?? 0);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBe(T0 + 100);
    expect(times.at(-1)).toBe(T0 + 4000);
  });

  it('its last frame is the capture last frame, byte for byte', () => {
    const r = sh(edited(), 'docker compose up -d');
    const frames = r.output.map((c) => dropShow(c.text));
    expect(frames.at(-1)).toBe(captured.at(-1));
    // The frame where the API is started also matches, but for the spinner's step.
    const spinner = (frame: string | undefined) => frame?.replace(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/g, '⠿');
    expect(spinner(frames.at(-3))).toBe(spinner(captured.at(-3)));
  });

  it('its first frame has the capture layout (the spinner may be on another step)', () => {
    const r = sh(edited(), 'docker compose up -d');
    expect(dropShow(r.output[0]?.text ?? '')).toBe(captured[0]);
  });

  it('a one-shot ssh command (no terminal) gets the plain lines', () => {
    const r = sh(edited(), 'docker compose up -d', false);
    expect(r.stderr.startsWith(' Container lumen-redis Running \n')).toBe(true);
  });
});

describe('docker compose restart, stop, start', () => {
  it('restart <service> (reference act2-05)', () => {
    const r = sh(composeMachine(), 'docker compose restart api', false);
    expect(r.stderr).toBe(reference('act2-05-compose-restart-api').body);
  });

  it('restart without names restarts all six; migrations runs again (references act2-07, act2-08)', () => {
    const before = composeMachine();
    const r = sh(before, 'docker compose restart', false);
    const lines = r.stderr.split('\n').filter(Boolean);
    expect(sortedLines(r.stderr)).toEqual(
      sortedLines(reference('act2-07-compose-restart-all').body),
    );
    expect(lines.slice(0, 6).every((l) => l.endsWith(' Restarting '))).toBe(true);
    expect(lines[6]).toBe(' Container lumen-migrations Started ');
    for (const c of before.world.containers) expect(byName(r.machine, c.name).id).toBe(c.id);
    const later = advance(r.machine, 3000).machine;
    expect(sh(later, "docker compose ps -a --format '{{.Name}} {{.State}}'").stdout).toBe(
      'lumen-api running\nlumen-db running\nlumen-migrations exited\nlumen-redis running\nlumen-web running\nlumen-worker running\n',
    );
  });

  it('-p lumen works from any folder for restart, but up needs the file (references act2-13, act2-14)', () => {
    const m = composeMachine();
    const elsewhere: Machine = { ...m, host: { ...m.host, cwd: '/tmp' } };
    const up = sh(elsewhere, 'docker compose -p lumen up -d', false);
    expect(up.stderr).toBe(reference('act2-13-p-without-file').body);
    expect(up.exit).toBe(1);
    const restart = sh(elsewhere, 'docker compose -p lumen restart api', false);
    expect(restart.stderr).toBe(reference('act2-14-p-restart-without-file').body);
  });

  it('--project-directory finds the file and the .env there', () => {
    const m = edited();
    const elsewhere: Machine = { ...m, host: { ...m.host, cwd: '/tmp' } };
    const r = sh(elsewhere, 'docker compose --project-directory /srv/lumen up -d', false);
    expect(r.stderr).toContain(' Container lumen-api Recreate \n');
    expect(byName(r.machine, 'lumen-api').config.env).toContain('PAYMENT_API_KEY=demo-pay-new');
  });

  it('a container name is not a service (reference 34)', () => {
    const r = sh(composeMachine(), 'docker compose up -d lumen-api');
    expect(r.stderr).toBe('no such service: lumen-api\n');
    expect(r.exit).toBe(1);
    expect(sh(composeMachine(), 'docker compose restart lumen-api').stderr).toBe(
      'no such service: lumen-api\n',
    );
  });

  it('stop <service> and start <service> restart it in place', () => {
    const before = composeMachine();
    const stopped = sh(before, 'docker compose stop api', false);
    expect(stopped.stderr).toBe(' Container lumen-api Stopping \n Container lumen-api Stopped \n');
    const started = sh(stopped.machine, 'docker compose start api', false);
    expect(started.stderr).toBe(' Container lumen-api Starting \n Container lumen-api Started \n');
    expect(
      composeService('lumen', 'api').restartedInPlaceSince(before.world)(started.machine.world),
    ).toBe(true);
  });

  it('down stops and removes everything, dependents first, then the network', () => {
    const r = sh(composeMachine(), 'docker compose down', false);
    expect(r.machine.world.containers).toEqual([]);
    expect(r.machine.world.networks.some((n) => n.name === 'lumen_default')).toBe(false);
    expect(r.machine.world.volumes.some((v) => v.name === 'lumen_dbdata')).toBe(true);
    const lines = r.stderr.split('\n');
    expect(lines.indexOf(' Container lumen-web Stopped ')).toBeLessThan(
      lines.indexOf(' Container lumen-api Stopping '),
    );
    expect(lines.at(-2)).toBe(' Network lumen_default Removed ');
    // up -d brings it all back.
    const up = sh(r.machine, 'docker compose up -d', false);
    expect(up.stderr.startsWith(' Network lumen_default Creating \n')).toBe(true);
    expect(up.machine.world.containers).toHaveLength(6);
  });
});

describe('help and versions', () => {
  it('up --help starts as reference act2-12', () => {
    const r = sh(composeMachine(), 'docker compose up --help | head -8', false);
    expect(r.stdout).toBe(reference('act2-12-up-help').body);
  });

  it('down --help starts as reference 47', () => {
    const r = sh(composeMachine(), 'docker compose down --help | head -5', false);
    expect(r.stdout).toBe(reference('47-compose-down-help').body);
  });

  it.each(['restart', 'stop', 'start'])('%s --help has its usage', (cmd) => {
    expect(sh(composeMachine(), `docker compose ${cmd} --help`).stdout).toMatch(
      new RegExp(`^Usage:  docker compose ${cmd} `),
    );
  });

  it('versions of the world (reference 01)', () => {
    expect(sh(composeMachine(), 'docker --version').stdout).toBe(
      'Docker version 29.10.1, build b0d7e6f\n',
    );
    expect(sh(composeMachine(), 'docker compose version').stdout).toBe(
      (reference('01-versions').body.split('\n')[1] ?? '') + '\n',
    );
  });
});

describe('docker run', () => {
  it('a taken port leaves the container Created (references 54 and 55)', () => {
    const r = sh(
      composeMachine(),
      'docker run -d --name lumen-maintenance -p 80:80 nginx:1.27-alpine',
      false,
    );
    const created = byName(r.machine, 'lumen-maintenance');
    expect(r.stdout).toBe(`${created.id}\n`);
    expect(r.stderr).toContain(
      `docker: Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint lumen-maintenance (`,
    );
    expect(
      r.stderr.endsWith(
        `): Bind for 0.0.0.0:80 failed: port is already allocated\n\nRun 'docker run --help' for more information\n`,
      ),
    ).toBe(true);
    expect(r.exit).toBe(125);
    expect(created.state.status).toBe('created');
    expect(r.events).toContainEqual({
      type: 'port.bind.failed',
      port: 80,
      container: 'lumen-maintenance',
    });
    const ps = sh(advance(r.machine, 1000).machine, 'docker ps -a --filter name=lumen-maintenance');
    expect(ps.stdout.split('\n')[1]).toMatch(
      /^[0-9a-f]{12} {3}nginx:1\.27-alpine {3}"\/docker-entrypoint\.…" {3}1 second ago {3}Created {13}lumen-maintenance$/,
    );
  });

  it('it pulls an image that is not local, then starts once the port is free', () => {
    const freed = sh(composeMachine(), 'docker stop lumen-web').machine;
    const r = sh(freed, 'docker run -d --name lumen-maintenance -p 80:80 nginx:1.27-alpine', false);
    expect(r.stderr.split('\n').slice(0, 2)).toEqual([
      "Unable to find image 'nginx:1.27-alpine' locally",
      '1.27-alpine: Pulling from library/nginx',
    ]);
    expect(r.stderr).toContain('Status: Downloaded newer image for nginx:1.27-alpine\n');
    expect(r.exit).toBe(0);
    expect(byName(r.machine, 'lumen-maintenance').state.status).toBe('running');
    expect(byName(r.machine, 'lumen-maintenance').behavior).toBe('web');
    expect(r.machine.world.images.some((i) => i.tags.includes('nginx:1.27-alpine'))).toBe(true);
  });

  it('an unknown tag fails as reference 56', () => {
    const r = sh(composeMachine(), 'docker run -d nginx:9.99-nope', false);
    expect(r.stderr).toBe(reference('56-run-unknown-tag').body);
    expect(r.exit).toBe(reference('56-run-unknown-tag').exit);
  });

  it('a name in use is a conflict, after the pull of a missing image (the image stays)', () => {
    const r = sh(composeMachine(), 'docker run -d --name lumen-api nginx:1.27-alpine');
    expect(r.stderr).toMatch(/^Unable to find image 'nginx:1\.27-alpine' locally\n/);
    expect(r.stderr).toMatch(
      /Status: Downloaded newer image for nginx:1\.27-alpine\ndocker: Error response from daemon: Conflict\. The container name "\/lumen-api" is already in use/,
    );
    expect(r.exit).toBe(125);
    expect(r.machine.world.images.some((i) => i.tags.includes('nginx:1.27-alpine'))).toBe(true);
  });
});

describe('curl -X inside a container', () => {
  it.each(['-X POST', '-XPOST', '--request POST', '--request=POST', '-sXPOST'])('%s', (flag) => {
    const r = sh(composeMachine(), `docker exec lumen-web curl -s ${flag} localhost/api/checkout`);
    expect(r.stdout).toBe('{"order":1,"status":"paid"}');
  });

  it('-X without a value is curl error', () => {
    const r = sh(composeMachine(), 'docker exec lumen-web curl -X');
    expect(r.stderr).toMatch(/^curl: option -X: requires parameter/);
  });
});

describe('the IP rule', () => {
  it('the lowest address no running container holds, skipping the gateway', () => {
    const m = composeMachine();
    expect(lowestFreeIp(m.world, 'lumen_default')).toBe('172.18.0.4');
    const stopped = sh(m, 'docker stop lumen-db').machine;
    expect(lowestFreeIp(stopped.world, 'lumen_default')).toBe('172.18.0.2');
  });

  it('an exited container shows "invalid IP" in a template (reference act2-01)', () => {
    const r = sh(
      composeMachine(),
      "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' lumen-migrations",
    );
    expect(r.stdout).toBe('invalid IP\n');
  });
});
