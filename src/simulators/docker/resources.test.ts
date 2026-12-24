/**
 * B6: memory, the OOM killer, the restart manager and the commands around them (`stats`,
 * `update`, `kill`, stop/start of a restarting container), the registry (`run` with an implicit
 * pull, `pull`, `rmi`), Redis inside a container, the server's `curl` and `dmesg`, and the
 * foreground `run` and `compose up`. Outputs are compared with the real captures in
 * reference/outputs (Engine 29.10, Compose v5.8) without their IDs and times.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RESTART_FIRST_WAIT, RESTART_MAX_WAIT } from './daemon';
import { createFS, createShell, type ShellState } from '../shell';
import {
  composeBehaviors,
  composeHost,
  COMPOSE_YAML,
  dotenv,
  emptyWorld,
  T0,
} from './fixture-compose';
import { publishedRequest } from './host';
import { advance, createMachine, interrupt, isStreaming, poll, run, type Machine } from './machine';
import { MIB } from './memory';
import { withRedis } from './redis';
import type { AppBehavior, Behaviors, Container, SimEvent } from './types';

interface Shot {
  stdout: string;
  stderr: string;
  exit: number;
  machine: Machine;
  events: SimEvent[];
}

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
  };
}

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

/** Advances `ms` and returns the machine with what happened by itself. */
function wait(machine: Machine, ms: number): { machine: Machine; events: SimEvent[] } {
  const r = advance(machine, ms);
  return { machine: r.machine, events: r.events };
}

/** Waits until `name`'s scheduled restart. */
function untilRestart(machine: Machine, name: string): Machine {
  const c = byName(machine, name);
  const at = c.state.restartAt;
  if (at === undefined) throw new Error(`${name} has no restart scheduled`);
  return advance(machine, at - machine.world.now).machine;
}

/**
 * A worker that takes a batch at +1200 ms and grows 50 MiB per second from 61.2 MiB: under a
 * 256 MiB limit the kernel kills it at about +5.1 s. `slow` grows ten times slower (a run of
 * more than 10 s).
 */
function hog(slow = false): AppBehavior {
  const rate = (slow ? 5 : 50) * MIB;
  return {
    onStart(ctx) {
      const now = ctx.world.now;
      ctx.log('Worker started', 'stdout', now + 771);
      ctx.log('Processing invoice batch (5000 items)...', 'stdout', now + 1200);
      ctx.log('Invoice batch done: 5000 invoices', 'stdout', now + 60_000);
      return {
        memory: [
          { after: 1200, bytes: 61.2 * MIB },
          { after: 1200 + 60_000, bytes: 61.2 * MIB + rate * 60 },
        ],
      };
    },
  };
}

const LOOPING_YAML = COMPOSE_YAML.replace(
  '    command: ["node", "dist/worker.js"]\n',
  '    command: ["node", "dist/worker.js"]\n    mem_limit: 256m\n',
);

/** The server's shell with `yaml` as the project's compose.yaml. */
function hostWith(yaml: string): ShellState {
  const fs = createFS(
    { '/srv/lumen/compose.yaml': yaml, '/srv/lumen/.env': dotenv('demo-pay-old') },
    ['/tmp', '/home/dev'],
  );
  return createShell({ user: 'dev', host: 'prod-01', home: '/home/dev', cwd: '/srv/lumen', fs });
}

/** The fixture project with a worker that dies of OOM in a loop. */
function looping(behaviors: Partial<Behaviors> = {}): Machine {
  const machine = createMachine(hostWith(LOOPING_YAML), { ...emptyWorld(), now: T0 - 3_600_000 }, {
    ...composeBehaviors,
    worker: hog(),
    ...behaviors,
  } as Behaviors);
  const up = run(machine, 'docker compose up -d', {}, { tty: false });
  if (up.exitCode !== 0) throw new Error(up.output.map((c) => c.text).join(''));
  return up.machine;
}

/** Advances in 50 ms steps until `name` stops running (its next death). */
function untilDeath(machine: Machine, name = 'lumen-worker'): Machine {
  let m = machine;
  for (let i = 0; i < 3000; i++) {
    if (byName(m, name).state.status !== 'running') return m;
    m = advance(m, 50).machine;
  }
  throw new Error(`${name} did not die`);
}

/**
 * A machine whose worker just died for the `deaths`-th time and waits for its next restart. By
 * the seventh death the wait is 6.4 s, longer than any command here takes.
 */
function restarting(deaths = 7): Machine {
  let m = untilDeath(looping());
  for (let i = 1; i < deaths; i++) m = untilDeath(untilRestart(m, 'lumen-worker'));
  return m;
}

describe('memory and the OOM killer', () => {
  it('the kernel kills a process that reaches its memory limit: exit 137, OOMKilled true', () => {
    const m = looping();
    const startedAt = byName(m, 'lumen-worker').state.startedAt;
    // 61.2 MiB + 50 MiB/s reaches 256 MiB 3.896 s after the batch begins.
    const before = wait(m, 1200 + 3895 - (m.world.now - startedAt)).machine;
    expect(byName(before, 'lumen-worker').state.status).toBe('running');
    const r = wait(before, 2);
    const w = byName(r.machine, 'lumen-worker');
    expect(w.state.exitCode).toBe(137);
    expect(w.state.oomKilled).toBe(true);
    expect(r.events).toContainEqual(
      expect.objectContaining({ type: 'container.oom', id: w.id, name: 'lumen-worker' }),
    );
  });

  it('a process killed by the kernel has no time to log anything else: its log is cut', () => {
    const m = restarting(1);
    const logs = sh(m, 'docker logs lumen-worker').stdout;
    expect(logs).toBe('Worker started\nProcessing invoice batch (5000 items)...\n');
    expect(byName(m, 'lumen-worker').logs.map((l) => l.text)).not.toContain(
      'Invoice batch done: 5000 invoices',
    );
  });

  it('with only a memory limit, MemorySwap is twice the memory (reference 11)', () => {
    const r = sh(
      looping(),
      "docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' lumen-worker",
    );
    expect(r.stdout).toBe('268435456 536870912\n');
  });

  it('on a host without swap the memory limit is the real ceiling', () => {
    const m = restarting();
    // Killed at 256 MiB, not at the 512 MiB that MemorySwap allows.
    expect(byName(m, 'lumen-worker').state.oomKilled).toBe(true);
  });

  it('on a host with swap the kill comes later: memory plus swap', () => {
    const base = looping();
    const m: Machine = {
      ...base,
      world: {
        ...base.world,
        host: { names: [], memory: 8 * 1024 * MIB, cpus: 2, swap: 2048 * MIB },
      },
    };
    const after = wait(m, 7000).machine;
    expect(byName(after, 'lumen-worker').state.status).toBe('running');
  });
});

describe('the restart manager', () => {
  it('RestartCount goes up when the container enters Restarting, not when it starts again', () => {
    const m = restarting(1);
    const w = byName(m, 'lumen-worker');
    expect(w.state.restartCount).toBe(1);
    expect(w.state.restartAt).toBe((w.state.finishedAt ?? 0) + RESTART_FIRST_WAIT);
    const started = untilRestart(m, 'lumen-worker');
    expect(byName(started, 'lumen-worker').state.status).toBe('running');
    expect(byName(started, 'lumen-worker').state.restartCount).toBe(1);
  });

  it('the wait starts at 100 ms and doubles after each quick death, up to a minute', () => {
    let m = restarting(1);
    const waits: number[] = [];
    for (let i = 0; i < 12; i++) {
      const w = byName(m, 'lumen-worker');
      waits.push((w.state.restartAt ?? 0) - (w.state.finishedAt ?? 0));
      m = untilDeath(untilRestart(m, 'lumen-worker'));
    }
    expect(waits).toEqual([
      100,
      200,
      400,
      800,
      1600,
      3200,
      6400,
      12_800,
      25_600,
      51_200,
      RESTART_MAX_WAIT,
      RESTART_MAX_WAIT,
    ]);
    expect(byName(m, 'lumen-worker').state.restartCount).toBe(13);
  });

  it('a run of 10 s or more sends the wait back to 100 ms', () => {
    let m = looping({ worker: hog(true) });
    const waits: number[] = [];
    for (let i = 0; i < 3; i++) {
      m = untilDeath(m);
      const w = byName(m, 'lumen-worker');
      expect(w.state.status).toBe('restarting');
      waits.push((w.state.restartAt ?? 0) - (w.state.finishedAt ?? 0));
      m = untilRestart(m, 'lumen-worker');
    }
    expect(waits).toEqual([100, 100, 100]);
  });

  it('each policy restart clears OOMKilled and ExitCode and emits container.restarted (policy)', () => {
    const m = restarting(1);
    const r = advance(m, (byName(m, 'lumen-worker').state.restartAt ?? 0) - m.world.now);
    const w = byName(r.machine, 'lumen-worker');
    expect([w.state.status, w.state.exitCode, w.state.oomKilled]).toEqual(['running', 0, false]);
    expect(r.events).toContainEqual({
      type: 'container.restarted',
      id: w.id,
      name: 'lumen-worker',
      policy: true,
    });
    // The logs of every run stay with the container.
    expect(w.logs.filter((l) => l.text === 'Worker started').length).toBe(2);
  });

  it('while Restarting, inspect shows the last death (act3-03)', () => {
    const r = sh(
      restarting(),
      "docker inspect -f '{{.State.OOMKilled}} {{.State.ExitCode}} {{.State.Status}} {{.State.Restarting}} {{.State.Running}} {{.State.Pid}}' lumen-worker",
    );
    expect(r.stdout).toBe('true 137 restarting true true 0\n');
  });

  it('docker ps lists a restarting container with its last code and an empty PORTS (act3-04)', () => {
    const m = wait(restarting(), 5).machine;
    const r = sh(m, 'docker ps');
    const header = r.stdout.split('\n')[0] ?? '';
    const row = r.stdout.split('\n').find((l) => l.endsWith('lumen-worker')) ?? '';
    expect(row.slice(header.indexOf('STATUS'), header.indexOf('PORTS')).trimEnd()).toMatch(
      /^Restarting \(137\) (Less than a second|\d+ seconds?) ago$/,
    );
    expect(row.slice(header.indexOf('PORTS'), header.indexOf('NAMES')).trim()).toBe('');
    expect(sh(m, 'docker ps --filter status=restarting -q').stdout.trim()).toBe(
      byName(m, 'lumen-worker').id.slice(0, 12),
    );
  });

  it('the IP is released at each death and taken again at each start', () => {
    const m = restarting();
    expect(byName(m, 'lumen-worker').ipAddress).toBe('');
    const started = untilRestart(m, 'lumen-worker');
    expect(byName(started, 'lumen-worker').ipAddress).toMatch(/^172\.18\.0\.\d+$/);
  });

  it('on-failure:N restarts only N times; no never restarts', () => {
    const m = sh(looping(), 'docker update --restart on-failure:2 lumen-worker').machine;
    let next = wait(m, 60_000).machine;
    next = wait(next, 60_000).machine;
    const w = byName(next, 'lumen-worker');
    expect(w.state.status).toBe('exited');
    expect(w.state.restartCount).toBe(2);
  });

  it('fast-forwarding a whole night of the loop is cheap', () => {
    const m = looping();
    const t = performance.now();
    const night = wait(m, 9 * 3_600_000).machine;
    expect(performance.now() - t).toBeLessThan(3000);
    // 5.1 s up and 60 s waiting once the backoff tops out.
    expect(byName(night, 'lumen-worker').state.restartCount).toBeGreaterThan(450);
  });
});

describe('stop, kill and start while Restarting', () => {
  it('docker stop is immediate, keeps the last death and cancels the restart (act3-14)', () => {
    const m = restarting();
    const before = byName(m, 'lumen-worker');
    const r = sh(m, 'docker stop lumen-worker');
    expect([r.stdout, r.exit]).toEqual(['lumen-worker\n', 0]);
    expect(r.machine.world.now).toBe(m.world.now);
    const w = byName(r.machine, 'lumen-worker');
    expect([w.state.status, w.state.exitCode, w.state.oomKilled]).toEqual(['exited', 137, true]);
    expect(w.state.finishedAt).toBe(before.state.finishedAt);
    expect(w.state.restartCount).toBe(before.state.restartCount);
    expect(byName(wait(r.machine, 120_000).machine, 'lumen-worker').state.status).toBe('exited');
  });

  it('docker kill and container kill are immediate too (act3-15)', () => {
    for (const cmd of ['docker kill lumen-worker', 'docker container kill lumen-worker']) {
      const r = sh(restarting(), cmd);
      expect([r.stdout, r.exit]).toEqual(['lumen-worker\n', 0]);
      const w = byName(wait(r.machine, 120_000).machine, 'lumen-worker');
      expect([w.state.status, w.state.exitCode, w.state.oomKilled]).toEqual(['exited', 137, true]);
    }
  });

  it('docker compose stop worker stops it at once (act3-16)', () => {
    const r = sh(restarting(), 'docker compose stop worker', false);
    expect(r.stderr).toBe(' Container lumen-worker Stopping \n Container lumen-worker Stopped \n');
    expect(byName(r.machine, 'lumen-worker').state.status).toBe('exited');
  });

  it('kill on a running container: Exited (137), OOMKilled false, and the policy respects it', () => {
    const m = looping();
    const r = sh(m, 'docker kill lumen-api');
    expect(r.stdout).toBe('lumen-api\n');
    const api = byName(wait(r.machine, 60_000).machine, 'lumen-api');
    expect([api.state.status, api.state.exitCode, api.state.oomKilled]).toEqual([
      'exited',
      137,
      false,
    ]);
  });

  it('kill of a container that is not running is an error', () => {
    const m = sh(restarting(), 'docker stop lumen-worker').machine;
    const r = sh(m, 'docker kill lumen-worker');
    expect(r.exit).toBe(1);
    expect(r.stderr).toMatch(/is not running/);
  });

  it('docker start of a restarting container is a no-op: same count, still restarting', () => {
    const m = restarting();
    const r = sh(m, 'docker start lumen-worker');
    expect([r.stdout, r.exit]).toEqual(['lumen-worker\n', 0]);
    expect(byName(r.machine, 'lumen-worker').state).toEqual(byName(m, 'lumen-worker').state);
  });

  it('docker start of a stopped container resets RestartCount and the backoff', () => {
    const m = sh(restarting(), 'docker stop lumen-worker').machine;
    const r = sh(m, 'docker start lumen-worker');
    expect(byName(r.machine, 'lumen-worker').state.restartCount).toBe(0);
    const died = byName(untilDeath(r.machine), 'lumen-worker');
    expect((died.state.restartAt ?? 0) - (died.state.finishedAt ?? 0)).toBe(RESTART_FIRST_WAIT);
  });

  it('docker compose up -d worker on a restarting worker changes nothing (act3-07)', () => {
    const m = restarting();
    const r = sh(m, 'docker compose up -d worker', false);
    expect(r.stderr).toBe(
      reference('act3-07-compose-up-d-worker-restarting').body.split('\n').slice(1, 4).join('\n') +
        '\n',
    );
    const before = byName(m, 'lumen-worker');
    const after = byName(r.machine, 'lumen-worker');
    expect([after.id, after.state.status, after.state.restartCount]).toEqual([
      before.id,
      'restarting',
      before.state.restartCount,
    ]);
  });

  it('exec on a restarting container is an error; on a stopped one too', () => {
    const m = restarting();
    const id = byName(m, 'lumen-worker').id;
    const r = sh(m, 'docker exec lumen-worker ls');
    expect(r.stderr).toBe(
      `Error response from daemon: Container ${id} is restarting, wait until the container is running\n`,
    );
    expect(r.exit).toBe(1);
    const stopped = sh(sh(m, 'docker stop lumen-worker').machine, 'docker exec lumen-worker ls');
    expect(stopped.stderr).toBe(`Error response from daemon: container ${id} is not running\n`);
    expect(stopped.exit).toBe(1);
  });
});

describe('docker update', () => {
  it('--restart no during the wait: the scheduled restart still happens, then it stays down (act3-10/11)', () => {
    const m = restarting();
    const count = byName(m, 'lumen-worker').state.restartCount;
    const r = sh(m, 'docker update --restart=no lumen-worker');
    expect([r.stdout, r.exit]).toEqual(['lumen-worker\n', 0]);
    const up = untilRestart(r.machine, 'lumen-worker');
    expect(byName(up, 'lumen-worker').state.status).toBe('running');
    const down = byName(wait(up, 10_000).machine, 'lumen-worker');
    expect([down.state.status, down.state.exitCode, down.state.restartCount]).toEqual([
      'exited',
      137,
      count,
    ]);
    expect(
      sh(r.machine, "docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-worker").stdout,
    ).toBe('no\n');
  });

  it('-m above the current swap limit is refused (act3-17)', () => {
    const m = looping();
    const id = byName(m, 'lumen-worker').id;
    const r = sh(m, 'docker update -m 1g lumen-worker');
    expect(r.stderr).toBe(
      `Error response from daemon: Cannot update container ${id}: Memory limit should be smaller than already set memoryswap limit, update the memoryswap at the same time\n`,
    );
    expect(r.exit).toBe(1);
  });

  it('-m below the swap limit is accepted and the swap limit stays (act3-17)', () => {
    const r = sh(looping(), 'docker update -m 512m lumen-worker');
    expect([r.stdout, r.exit]).toEqual(['lumen-worker\n', 0]);
    expect(
      sh(
        r.machine,
        "docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' lumen-worker",
      ).stdout,
    ).toBe('536870912 536870912\n');
  });

  it('a raised limit is used at the next start: the batch fits and the loop stops', () => {
    const m = restarting();
    const r = sh(m, 'docker update -m 512m lumen-worker');
    const up = untilRestart(r.machine, 'lumen-worker');
    const later = byName(wait(up, 6000).machine, 'lumen-worker');
    expect(later.state.status).toBe('running');
  });

  it('a limit lower than what the process uses now makes the kernel kill it', () => {
    const m = looping();
    const r = sh(m, 'docker update -m 20m --memory-swap 20m lumen-worker');
    expect(r.exit).toBe(0);
    const w = byName(wait(r.machine, 5).machine, 'lumen-worker');
    expect(w.state.oomKilled).toBe(true);
  });

  it('without flags it asks for one (act3-18); below 6 MB it is refused', () => {
    const none = sh(looping(), 'docker update lumen-worker');
    expect([none.stderr, none.exit]).toEqual([
      'you must provide one or more flags when using this command\n',
      1,
    ]);
    const tiny = sh(looping(), 'docker update -m 4m --memory-swap 8m lumen-worker');
    expect([tiny.stderr, tiny.exit]).toEqual([
      'Error response from daemon: Minimum memory limit allowed is 6MB\n',
      1,
    ]);
  });
});

describe('docker stats --no-stream', () => {
  it('a restarting container is a row of zeros (act3-06)', () => {
    const r = sh(restarting(), 'docker stats --no-stream lumen-worker');
    const expected = reference('act3-06-stats-worker-restarting')
      .body.split('\n')
      .slice(1, 3)
      .join('\n');
    const id = byName(r.machine, 'lumen-worker').id.slice(0, 12);
    expect(r.stdout).toBe(expected.replace('cfce0d6c0a64', id) + '\n');
  });

  it("uses reference 51's columns, the container's limit or the host's RAM", () => {
    const r = sh(looping(), 'docker stats --no-stream');
    const lines = r.stdout.trimEnd().split('\n');
    expect(lines[0]).toMatch(
      /^CONTAINER ID {3}NAME +CPU % +MEM USAGE \/ LIMIT +MEM % +NET I\/O +BLOCK I\/O +PIDS$/,
    );
    expect(lines.find((l) => l.includes('lumen-worker'))).toMatch(/ \/ 256MiB /);
    expect(lines.find((l) => l.includes('lumen-api'))).toMatch(/ \/ 7\.765GiB /);
  });

  it('without --no-stream it says honestly that the live view is not there', () => {
    const r = sh(looping(), 'docker stats');
    expect(r.stderr).toBe(
      'simulador: la vista en vivo de docker stats todavía no está disponible: probá docker stats --no-stream (una foto).\n',
    );
    expect(r.exit).toBe(2);
  });
});

describe('compose: the worker recreated on a mem_limit change (act3-19)', () => {
  it('a new mem_limit changes the hash: Compose recreates the restarting worker with it', () => {
    const m = restarting();
    const edited: Machine = {
      ...m,
      host: {
        ...m.host,
        fs: hostWith(LOOPING_YAML.replace('mem_limit: 256m', 'mem_limit: 512m')).fs,
      },
    };
    const r = sh(edited, 'docker compose up -d worker', false);
    expect(r.stderr).toContain(' Container lumen-worker Recreate \n');
    expect(r.stderr).toContain(' Container lumen-worker Recreated \n');
    const w = byName(r.machine, 'lumen-worker');
    expect(w.id).not.toBe(byName(m, 'lumen-worker').id);
    expect([w.config.memoryLimit, w.state.restartCount]).toEqual([512 * MIB, 0]);
    expect(
      sh(r.machine, "docker inspect -f '{{.HostConfig.MemorySwap}}' lumen-worker").stdout,
    ).toBe('1073741824\n');
  });
});

describe('docker run, pull and rmi with the registry', () => {
  it('a port taken: pull, ID, the bind error, exit 125, and the container stays Created (act3-21/22)', () => {
    const r = sh(looping(), 'docker run -d --name status -p 80:80 nginx:1.27-alpine');
    const status = byName(r.machine, 'status');
    expect(r.stdout).toBe(`${status.id}\n`);
    expect(r.stderr).toMatch(
      /^Unable to find image 'nginx:1\.27-alpine' locally\n1\.27-alpine: Pulling from library\/nginx\n/,
    );
    expect(r.stderr).toMatch(
      /\ndocker: Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint status \([0-9a-f]{64}\): Bind for 0\.0\.0\.0:80 failed: port is already allocated\n\nRun 'docker run --help' for more information\n$/,
    );
    expect(r.exit).toBe(125);
    expect(status.state.status).toBe('created');
    const ps = sh(r.machine, 'docker ps -a --filter name=status').stdout.split('\n')[1] ?? '';
    expect(ps).toMatch(
      /nginx:1\.27-alpine\s+"\/docker-entrypoint\.…"\s+Less than a second ago\s+Created\s+status$/,
    );
  });

  it('start of the Created container with the port still taken (act3-24)', () => {
    const m = sh(looping(), 'docker run -d --name status -p 80:80 nginx:1.27-alpine').machine;
    const r = sh(m, 'docker start status');
    expect(r.stderr).toMatch(
      /^Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint status \([0-9a-f]{64}\): Bind for 0\.0\.0\.0:80 failed: port is already allocated\nfailed to start containers: status\n$/,
    );
    expect(r.exit).toBe(1);
  });

  it('a free port: only the ID, the image already local (act3-26)', () => {
    const m = sh(looping(), 'docker pull nginx:1.27-alpine').machine;
    const r = sh(m, 'docker run -d --name status -p 8080:80 nginx:1.27-alpine');
    expect(r.stderr).toBe('');
    expect(r.stdout).toMatch(/^[0-9a-f]{64}\n$/);
    expect(byName(r.machine, 'status').ipAddress).toBe('172.17.0.2');
  });

  it('pull prints the progress and the full reference; again, it is up to date', () => {
    const first = sh(looping(), 'docker pull nginx:1.27-alpine');
    expect(first.stdout).toMatch(/^1\.27-alpine: Pulling from library\/nginx\n/);
    expect(first.stdout).toMatch(
      /Status: Downloaded newer image for nginx:1\.27-alpine\ndocker\.io\/library\/nginx:1\.27-alpine\n$/,
    );
    const again = sh(first.machine, 'docker pull nginx:1.27-alpine');
    expect(again.stdout).toMatch(
      /^1\.27-alpine: Pulling from library\/nginx\nDigest: sha256:[0-9a-f]{64}\nStatus: Image is up to date for nginx:1\.27-alpine\ndocker\.io\/library\/nginx:1\.27-alpine\n$/,
    );
  });

  it('rmi untags and deletes; while a container uses the image it is a conflict', () => {
    const pulled = sh(looping(), 'docker pull nginx:1.27-alpine').machine;
    const image = pulled.world.images.find((i) => i.tags.includes('nginx:1.27-alpine'));
    const r = sh(pulled, 'docker rmi nginx:1.27-alpine');
    expect(r.stdout).toBe(`Untagged: nginx:1.27-alpine\nDeleted: sha256:${image?.id}\n`);
    const used = sh(pulled, 'docker create --name c nginx:1.27-alpine');
    const withContainer =
      used.exit === 0
        ? used.machine
        : sh(pulled, 'docker run -d --name c -p 8080:80 nginx:1.27-alpine').machine;
    const c = byName(withContainer, 'c');
    const conflict = sh(withContainer, 'docker image rm nginx:1.27-alpine');
    expect(conflict.stderr).toBe(
      `Error response from daemon: conflict: unable to delete nginx:1.27-alpine (must be forced) - container ${c.id.slice(0, 12)} is using its referenced image ${image?.id.slice(0, 12)}\n`,
    );
    expect(conflict.exit).toBe(1);
  });

  it('a tag the simulated registry lacks gets a simulator message, not a false not found', () => {
    const r = sh(looping(), 'docker run -d nginx:1.25');
    expect(r.stderr).toMatch(
      /^Unable to find image 'nginx:1\.25' locally\nsimulador: el registro simulado no tiene nginx:1\.25/,
    );
  });

  it('--rm removes the container when it stops; a generated name when there is no --name', () => {
    const r = sh(looping(), 'docker run -d --rm -p 8080:80 nginx:1.27-alpine');
    const c = r.machine.world.containers.find((x) => x.image === 'nginx:1.27-alpine');
    expect(c?.name).toMatch(/^[a-z]+_[a-z]+$/);
    const stopped = sh(r.machine, `docker stop ${c?.name ?? ''}`);
    expect(stopped.machine.world.containers.some((x) => x.id === c?.id)).toBe(false);
  });
});

describe('the server: published ports, curl and dmesg', () => {
  const withStatus = (binding: string) =>
    sh(looping(), `docker run -d --name status -p ${binding} nginx:1.27-alpine`).machine;

  it('curl to localhost reaches a port published on 127.0.0.1; the Browser does not', () => {
    const m = withStatus('127.0.0.1:8081:80');
    expect(sh(m, 'curl -s http://localhost:8081/').stdout).toBe('store');
    expect(
      publishedRequest(m.world, m.behaviors, 8081, { method: 'GET', path: '/' }).response,
    ).toBeNull();
    expect(
      publishedRequest(m.world, m.behaviors, 8081, { method: 'GET', path: '/' }, 'server').response
        ?.status,
    ).toBe(200);
    const ps = sh(m, 'docker ps --filter name=status --format {{.Ports}}').stdout;
    expect(ps).toBe('127.0.0.1:8081->80/tcp\n');
  });

  it('a published port with nothing listening inside is refused (act3-34)', () => {
    const m = withStatus('8080:8080');
    const r = sh(m, 'curl -s http://localhost:8080/');
    expect(r.exit).toBe(7);
    expect(
      publishedRequest(m.world, m.behaviors, 8080, { method: 'GET', path: '/' }).response,
    ).toBeNull();
  });

  it('nothing published: curl (7)', () => {
    const r = sh(looping(), 'curl http://localhost:9999/');
    expect(r.stderr).toBe(
      "curl: (7) Failed to connect to localhost port 9999 after 0 ms: Couldn't connect to server\n",
    );
    expect(r.exit).toBe(7);
  });

  it('dmesg needs root on Ubuntu', () => {
    const r = sh(looping(), 'dmesg');
    expect([r.stderr, r.exit]).toEqual([
      'dmesg: read kernel buffer failed: Operation not permitted\n',
      1,
    ]);
  });
});

describe('redis-cli in the Redis container (act3-31/32)', () => {
  const redis: AppBehavior = {
    datastore: 'redis',
    listens: [6379],
    onStart(ctx) {
      ctx.log('Ready to accept connections tcp');
      return undefined;
    },
  };
  const seeded = () => {
    const m = looping({ redis });
    // The fixture's images are minimal: the real redis image ships redis-cli.
    const images = m.world.images.map((i) =>
      i.tags.includes('redis:7.2')
        ? { ...i, rootfs: { ...i.rootfs, binaries: [...i.rootfs.binaries, 'redis-cli'] } }
        : i,
    );
    return {
      ...m,
      world: withRedis({ ...m.world, images }, 'lumen-redis', (c) => {
        c.rpush('queue:emails', 'a', 'b', 'c');
      }),
    };
  };

  it('without a TTY the bare value; with one, the typed reply', () => {
    expect(sh(seeded(), 'docker exec lumen-redis redis-cli llen queue:emails').stdout).toBe(
      reference('act3-31-redis-llen-no-tty').body,
    );
    expect(sh(seeded(), 'docker exec -t lumen-redis redis-cli llen queue:emails').stdout).toBe(
      reference('act3-32-redis-llen-tty').body,
    );
  });

  it('commands are case-insensitive; keys lists; a missing list has length 0', () => {
    const m = seeded();
    expect(sh(m, 'docker exec lumen-redis redis-cli LLEN queue:invoices').stdout).toBe('0\n');
    expect(sh(m, "docker exec -t lumen-redis redis-cli keys 'queue:*'").stdout).toBe(
      '1) "queue:emails"\n',
    );
    expect(sh(m, 'docker exec lumen-redis redis-cli ping').stdout).toBe('PONG\n');
  });

  it('interactive redis-cli answers honestly', () => {
    const r = sh(seeded(), 'docker exec -it lumen-redis redis-cli');
    expect(r.stdout).toMatch(/^simulador: redis-cli interactivo todavía no está disponible/);
  });
});

describe('attached to the terminal', () => {
  it('docker run without -d follows the output until Ctrl+C, which stops the container', () => {
    const r = sh(looping(), 'docker run --name fg -p 8080:80 nginx:1.27-alpine');
    expect(isStreaming(r.machine)).toBe(true);
    const stopped = interrupt(r.machine);
    const later = advance(stopped, 1000).machine;
    expect(isStreaming(later)).toBe(false);
    expect(byName(later, 'fg').state.status).toBe('exited');
  });

  it('docker compose up without -d attaches; Ctrl+C stops the project', () => {
    const base = createMachine(composeHost(), { ...emptyWorld(), now: T0 }, composeBehaviors);
    const r = sh(base, 'docker compose up');
    expect(r.stdout).toMatch(
      /Attaching to lumen-api, lumen-db, lumen-migrations, lumen-redis, lumen-web, lumen-worker\n/,
    );
    expect(isStreaming(r.machine)).toBe(true);
    const stopping = interrupt(r.machine);
    const out = poll(stopping);
    expect(out.output.map((c) => c.text).join('')).toMatch(
      /^Gracefully Stopping\.\.\. press Ctrl\+C again to force\n/,
    );
    expect(isStreaming(out.machine)).toBe(false);
    expect(byName(out.machine, 'lumen-api').state.status).toBe('exited');
  });

  it('attached to one service, Ctrl+C stops only that one (up-attached-05, -06)', () => {
    const base = createMachine(composeHost(), { ...emptyWorld(), now: T0 }, composeBehaviors);
    const r = sh(base, 'docker compose up api');
    expect(r.stdout).toMatch(/Attaching to lumen-api\n/);
    const out = poll(interrupt(r.machine));
    expect(out.output.map((c) => c.text).join('')).toMatch(
      /^Gracefully Stopping\.\.\. press Ctrl\+C again to force\nContainer lumen-api Stopping\nContainer lumen-api Stopped\nlumen-api exited with code \d+\n$/,
    );
    expect(byName(out.machine, 'lumen-api').state.status).toBe('exited');
    expect(byName(out.machine, 'lumen-db').state.status).toBe('running');
  });
});
