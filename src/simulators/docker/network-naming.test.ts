/**
 * Naming a project's network (`networks: default: name: <n>`, script D211) and what follows, as
 * the world's Compose v5.8.1 does it on Engine 29.10.1 (D223; reference/outputs/act7-net-*, one
 * capture run; reference/README.md, "Act 7: the named default network on Compose v5.8.1"):
 *
 * - the first `up` after the rename runs the rename plan: it stops the plan's containers, creates
 *   the new network, moves them onto it without their aliases (`NetworkMode` unchanged), recreates
 *   those it must, and removes the old network;
 * - that removal fails while a running container is still attached (exit 1, nothing started);
 *   when it works, the first start fails on the network mode (exit 1);
 * - later `up`s warn about the old network while it exists and converge normally: a container
 *   connected to the new network is only started, one that is not is recreated;
 * - `docker start`/`restart` and `docker compose start`/`restart` follow the daemon's rule.
 *
 * Where the real tool races, the simulator uses the order of the capture the script quotes
 * (`compose-races.ts`); the goldens compare with those captures, IDs and times aside.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { putNode } from '../shell';
import { networkConfigHash, serviceConfigHash, composeServices } from './compose-project';
import { COMPOSE_YAML, composeMachine } from './fixture-compose';
import { given, MONOREPO_YAML, networksHost, networksWorld, PROD_YAML } from './fixture-networks';
import { advance, createMachine, run, type Machine } from './machine';
import { endpointId } from './daemon';
import { shortId } from './format';
import { lookupName } from './dns';
import { networkStatusOf } from './network-model';
import type { Container, SimEvent } from './types';

type Result = ReturnType<typeof run>;
const text = (r: Result, stream?: 'stdout' | 'stderr') =>
  r.output
    .filter((c) => stream === undefined || c.stream === stream)
    .map((c) => c.text)
    .join('');
const plain = (m: Machine, line: string) => run(m, line, {}, { tty: false });
const tty = (m: Machine, line: string) => run(m, line, {}, { tty: true });
const write = (m: Machine, path: string, content: string): Machine => ({
  ...m,
  host: { ...m.host, fs: putNode(m.host.fs, path, { kind: 'file', content }) },
});
const container = (m: Machine, name: string) => m.world.containers.find((c) => c.name === name);
const must = (m: Machine, name: string): Container => {
  const found = container(m, name);
  if (!found) throw new Error(name);
  return found;
};
const networkOf = (m: Machine, name: string) => container(m, name)?.config.networks[0]?.name;
const network = (m: Machine, name: string) => m.world.networks.find((n) => n.name === name);
const later = (m: Machine, ms: number) => advance(m, ms).machine;
const time = (m: Machine) => new Date(m.world.now).toISOString().slice(0, 19) + 'Z';
const ofType = <T extends SimEvent['type']>(r: Result, type: T) =>
  r.events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
const lines = (...l: string[]) => l.map((x) => `${x}\n`).join('');
/** Runs a line that is expected to fail, and returns the machine after it. */
const failing = (m: Machine, line: string): Machine => {
  const r = plain(m, line);
  if (r.exitCode === 0) throw new Error(`${line} did not fail`);
  return r.machine;
};

/** A capture's output (without its command line and exit line) and its exit code. */
function capture(name: string): { body: string; exit: number } {
  const file = readFileSync(`reference/outputs/${name}.txt`, 'utf8').replace(/\r\n/g, '\n');
  const all = file.split('\n');
  const exitAt = all.findIndex((l) => /^\[exit \d+\]$/.test(l));
  return {
    body: all.slice(1, exitAt).join('\n') + (exitAt > 1 ? '\n' : ''),
    exit: Number(/\d+/.exec(all[exitAt] ?? '')?.[0]),
  };
}

/** What differs between runs: times, IDs (each checked against the state elsewhere). */
const normalized = (output: string) =>
  output
    .replace(/time="[^"]+"/g, 'time="<time>"')
    .replace(/id:"[0-9a-f]{12}"/g, 'id:"<endpoint>"')
    .replace(/\(id [0-9a-f]{64}\)/g, '(id <network>)')
    .replace(/container [0-9a-f]{64}:/g, 'container <id>:')
    .replace(/[0-9a-f]{12}_lumen-/g, '<old-id>_lumen-');

/** The simulator's output matches the capture, line for line. */
function expectCapture(r: Result, name: string) {
  const c = capture(name);
  expect(normalized(text(r))).toBe(normalized(c.body));
  expect(r.exitCode).toBe(c.exit);
}

const NETWORK_BLOCK = 'networks:\n  default:\n    name: lumen\n';
/** Lucía's edit on the reference stack: `name: lumen` on top, the network block at the end. */
const NAMED = `name: lumen\n${COMPOSE_YAML}\n${NETWORK_BLOCK}`;
/** The same, with `migrations`' configuration changed (the canonical world's `.env`, D223). */
const NAMED_MIGRATIONS_CHANGED = NAMED.replace(
  '      DB_PASSWORD: ${DB_PASSWORD}\n    depends_on:\n      - db\n    restart: "no"',
  '      DB_PASSWORD: ${DB_PASSWORD}\n      LOG_LEVEL: info\n    depends_on:\n      - db\n    restart: "no"',
);

/**
 * The reference stack with its network as Compose (2.31 and later) creates it: with its config
 * hash. The fixture's `lumen_default` predates that label.
 */
const hashed = (m: Machine): Machine => ({
  ...m,
  world: {
    ...m.world,
    networks: m.world.networks.map((n) => ({
      ...n,
      labels: { ...n.labels, 'com.docker.compose.config-hash': networkConfigHash(n.name) },
    })),
  },
});

/** Nico's stray: project `lumen` from `/srv/build/lumen`, running on `lumen_default`. */
const withStray = (m: Machine): Machine =>
  given(
    write(m, '/srv/build/lumen/compose.yaml', 'services:\n  recos:\n    image: redis:7.2\n'),
    'cd /srv/build/lumen',
    'docker compose up -d',
    'cd /srv/lumen',
  );

/** The reference stack on `lumen_default` (`migrations` exited) with the file renaming it. */
const renamed = (file = NAMED): Machine =>
  write(hashed(composeMachine()), '/srv/lumen/compose.yaml', file);
/** The same with the stray attached. */
const renamedWithStray = (file = NAMED): Machine =>
  write(withStray(hashed(composeMachine())), '/srv/lumen/compose.yaml', file);

const ALL = [
  'lumen-api',
  'lumen-db',
  'lumen-migrations',
  'lumen-redis',
  'lumen-web',
  'lumen-worker',
];
const NOT_FOUND =
  'failed to set up container networking: could not find a network matching network mode lumen_default: network lumen_default not found';

describe('networks: default: name:', () => {
  it('config prints the network block with the name as is (no project prefix)', () => {
    const r = plain(renamed(), 'docker compose config');
    expect(text(r)).toContain(
      '\nnetworks:\n  default:\n    name: lumen\nvolumes:\n  dbdata:\n    name: lumen_dbdata\n',
    );
  });

  it('without the block, config names the default network <project>_default', () => {
    const r = plain(composeMachine(), 'docker compose config');
    expect(text(r)).toContain('\nnetworks:\n  default:\n    name: lumen_default\n');
  });

  it("the network's name is not part of a service's config hash, but it is of the network's", () => {
    const before = composeServices('lumen', COMPOSE_YAML, {}, '/srv/lumen').services;
    const after = composeServices('lumen', NAMED, {}, '/srv/lumen').services;
    expect(after.map((s) => s.hash)).toEqual(before.map((s) => s.hash));
    expect(after.map((s) => s.network)).toEqual(before.map(() => 'default'));
    expect(serviceConfigHash(after[0]?.config ?? {})).toBe(before[0]?.hash);
    expect(networkConfigHash('lumen')).not.toBe(networkConfigHash('lumen_default'));
  });
});

describe('state A: the first up, with a running container still on the old network', () => {
  it('stops the plan, creates the new network and fails to remove the old one (act7-net-02)', () => {
    const m = renamedWithStray();
    const r = plain(m, 'docker compose up -d');
    expectCapture(r, 'act7-net-02-up-move-stray-attached');
    // The endpoint in the error is the stray's, from state.
    const stray = must(m, 'lumen-recos-1');
    expect(text(r)).toContain(`(name:"lumen-recos-1" id:"${shortId(endpointId(stray))}")`);
    expect(text(r)).not.toContain('left in place');
  });

  it('nothing is started: the plan stays stopped, the stray runs, both networks exist (act7-net-03, -04)', () => {
    const r = plain(renamedWithStray(), 'docker compose up -d');
    for (const name of ALL) expect(must(r.machine, name).state.status, name).toBe('exited');
    expect(must(r.machine, 'lumen-recos-1').state.status).toBe('running');
    expect(r.machine.world.networks.map((n) => n.name).sort()).toEqual(['lumen', 'lumen_default']);
    expect(network(r.machine, 'lumen')?.labels).toEqual({
      'com.docker.compose.config-hash': networkConfigHash('lumen'),
      'com.docker.compose.network': 'default',
      'com.docker.compose.project': 'lumen',
      'com.docker.compose.version': '5.8.1',
    });
  });

  it('the moved containers are on the new network without aliases, created for the old one (act7-net-05, -06, -25)', () => {
    const m = renamedWithStray();
    const r = plain(m, 'docker compose up -d');
    for (const name of ALL) {
      expect(must(r.machine, name).id, name).toBe(must(m, name).id);
      expect(networkOf(r.machine, name), name).toBe('lumen');
    }
    const networks = plain(
      r.machine,
      "docker inspect lumen-api --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{$v.Aliases}}{{println}}{{end}}'",
    );
    expect(text(networks)).toBe(capture('act7-net-05-inspect-api-networks').body);
    const mode = plain(
      r.machine,
      "docker inspect lumen-db --format '{{.HostConfig.NetworkMode}} / {{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{$v.Aliases}}{{end}}'",
    );
    expect(text(mode)).toBe(capture('act7-net-25-inspect-db-network-mode').body);
    expect(networkStatusOf(r.machine.world, must(r.machine, 'lumen-db'))).toMatchObject({
      name: 'lumen',
      mode: 'lumen_default',
      modeExists: true,
      aliases: [],
      named: false,
    });
  });

  it('a container whose configuration changed is recreated inside the plan, on the new network (act7-net-53, -54)', () => {
    const m = renamedWithStray(NAMED_MIGRATIONS_CHANGED);
    const r = plain(m, 'docker compose up -d');
    expectCapture(r, 'act7-net-53-mig-changed-state-a');
    const migrations = must(r.machine, 'lumen-migrations');
    expect(migrations.id).not.toBe(must(m, 'lumen-migrations').id);
    expect(migrations.state.status).toBe('created');
    expect(migrations.config.networks).toEqual([
      { name: 'lumen', aliases: ['lumen-migrations', 'migrations'] },
    ]);
    expect(networkStatusOf(r.machine.world, migrations).mode).toBe('lumen');
    expect(ofType(r, 'container.recreated').map((e) => e.name)).toEqual(['lumen-migrations']);
  });

  it('in a terminal the failed removal is a red row, then the error alone', () => {
    const r = tty(renamedWithStray(), 'docker compose up -d');
    const err = text(r, 'stderr');
    expect(err).toContain('\x1b[31m✘\x1b[0m Network lumen_default');
    const last = err.slice(err.lastIndexOf('\x1b[?25h') + '\x1b[?25h'.length);
    expect(last).toMatch(
      /^Error response from daemon: error while removing network: network lumen_default has active endpoints \(name:"lumen-recos-1" id:"[0-9a-f]{12}"\)\n$/,
    );
    expect(r.exitCode).toBe(1);
  });

  it('docker exec in a stopped container is refused (act7-net-07)', () => {
    const r = plain(
      failing(renamedWithStray(), 'docker compose up -d'),
      'docker exec lumen-web getent hosts api',
    );
    expect(r.exitCode).toBe(1);
    expect(text(r)).toMatch(
      /^Error response from daemon: container [0-9a-f]{64} is not running\n$/,
    );
  });
});

describe('state C: later ups while the old network exists', () => {
  const stateA = () => failing(renamedWithStray(), 'docker compose up -d');

  it('warns that the old network carries the label and starts everything (act7-net-08)', () => {
    const m = stateA();
    const r = plain(m, 'docker compose up -d');
    expectCapture(r, 'act7-net-08-up-again-old-network-left');
    expect(text(r)).toContain(`(id ${network(m, 'lumen_default')?.id})`);
    for (const name of ALL.filter((n) => n !== 'lumen-migrations')) {
      expect(must(r.machine, name).state.status, name).toBe('running');
    }
  });

  it('in a terminal the warning is logrus colored, as the orphan warning', () => {
    const m = stateA();
    const r = tty(m, 'docker compose up -d');
    const id = network(m, 'lumen_default')?.id ?? '';
    expect(text(r, 'stderr')).toContain(
      `\x1b[33mWARN\x1b[0m[0000] network "lumen_default" (id ${id}) carries the compose label "default" but does not match the compose file (using "lumen"); it is left untouched — remove it manually if it is no longer needed \n`,
    );
  });

  it('a container connected to the new network is only started: still without aliases, nothing resolves (act7-net-29, -30)', () => {
    const m = later(given(stateA(), 'docker compose up -d'), 2000);
    const inspect = plain(
      m,
      "docker inspect lumen-api --format '{{.HostConfig.NetworkMode}} / {{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{$v.Aliases}} {{end}}'",
    );
    expect(text(inspect)).toBe(capture('act7-net-29-inspect-api-after-second-up').body);
    expect(lookupName(m.world, must(m, 'lumen-api'), 'db').kind).toBe('missing');
    // Neither the service nor the container name. TODO(reference): C7-19, `getent hosts lumen-db`
    // alone (getent stops at the first name it cannot resolve).
    expect(lookupName(m.world, must(m, 'lumen-api'), 'lumen-db').kind).toBe('missing');
    expect(lookupName(m.world, must(m, 'lumen-web'), 'api').kind).toBe('missing');
  });

  it('the old network keeps only the stray (act7-net-31)', () => {
    const m = given(stateA(), 'docker compose up -d');
    const r = plain(
      m,
      'docker network inspect lumen_default --format "{{range .Containers}}{{.Name}} {{end}}"',
    );
    expect(text(r)).toBe(capture('act7-net-31-network-inspect-old-after-second-up').body);
  });

  it('docker start and docker compose start work while the old network exists (act7-net-56, -57)', () => {
    const m = stateA();
    const start = plain(m, 'docker start lumen-db');
    expectCapture(start, 'act7-net-56-start-old-network-exists');
    expectCapture(
      plain(start.machine, 'docker compose start'),
      'act7-net-57-compose-start-old-network-exists',
    );
  });

  it('--force-recreate recreates everything with its aliases and leaves the old network (act7-net-32 to -34)', () => {
    const m = given(stateA(), 'docker rm -f lumen-recos-1');
    const r = plain(m, 'docker compose up -d --force-recreate');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toContain('carries the compose label');
    expect(
      ofType(r, 'container.recreated')
        .map((e) => e.name)
        .sort(),
    ).toEqual(ALL);
    expect(text(r)).toContain(
      capture('act7-net-32-up-force-recreate-after-failed-stray-removed')
        .body.split('\n')
        .slice(13)
        .join('\n'),
    );
    const names = plain(r.machine, 'docker network ls --format "{{.Name}}"');
    expect(text(names)).toBe(capture('act7-net-33-network-ls-after-recovery').body);
    const ready = later(r.machine, 2000);
    expect(lookupName(ready.world, must(ready, 'lumen-api'), 'db').kind).toBe('found');
    for (const name of ALL) {
      expect(networkStatusOf(ready.world, must(ready, name)).mode, name).toBe('lumen');
    }
  });
});

describe('the old network removed by hand under moved containers', () => {
  it('network rm refuses while the stray runs on it, removes it once only stopped ones name it (act7-net-09 to -13)', () => {
    const m = given(failing(renamedWithStray(), 'docker compose up -d'), 'docker compose up -d');
    const refused = plain(m, 'docker network rm lumen_default');
    expectCapture(refused, 'act7-net-09-network-rm-stray-attached');
    const out = plain(refused.machine, 'docker rm -f lumen-recos-1');
    expectCapture(out, 'act7-net-10-rm-stray');
    const removed = plain(out.machine, 'docker network rm lumen_default');
    expectCapture(removed, 'act7-net-11-network-rm-old');
    // The running ones go on; the exited migrations, created for it, cannot start.
    const up = plain(later(removed.machine, 10_000), 'docker compose up -d');
    expect(normalized(text(up))).toBe(
      lines(
        ' Container lumen-redis Running ',
        ' Container lumen-db Running ',
        ' Container lumen-web Running ',
        ' Container lumen-api Running ',
        ' Container lumen-worker Running ',
        ' Container lumen-migrations Starting ',
        ` Container lumen-migrations Error response from daemon: ${NOT_FOUND} `,
        `Error response from daemon: ${NOT_FOUND}`,
      ),
    );
    expect(up.exitCode).toBe(1);
    expectCapture(
      plain(up.machine, 'docker network rm lumen_default'),
      'act7-net-13-network-rm-not-found',
    );
  });
});

describe('state B: the first up with nothing else on the old network', () => {
  it('removes the old network, then the first start fails on the network mode (act7-net-14)', () => {
    const r = plain(renamed(), 'docker compose up -d');
    expectCapture(r, 'act7-net-14-up-move-clean');
    expect(network(r.machine, 'lumen_default')).toBeUndefined();
    for (const name of ALL) expect(must(r.machine, name).state.status, name).toBe('exited');
    expect(ofType(r, 'network.removed')).toEqual([
      { type: 'network.removed', name: 'lumen_default' },
    ]);
  });

  it('--no-recreate runs the same plan and fails the same way (act7-net-21)', () => {
    const r = plain(renamed(), 'docker compose up -d --no-recreate');
    expect(normalized(text(r))).toBe(normalized(capture('act7-net-14-up-move-clean').body));
    expect(r.exitCode).toBe(1);
  });

  it('a stopped stray holds no endpoint: the removal works (act7-net-39, -40)', () => {
    const m = given(renamedWithStray(), 'docker stop lumen-recos-1');
    const r = plain(m, 'docker compose up -d');
    expect(text(r)).toContain('level=warning msg="Found orphan containers (lumen-recos-1)');
    expect(text(r)).toContain(' Network lumen_default Removed \n');
    expect(r.exitCode).toBe(1);
    expectCapture(
      plain(r.machine, 'docker network rm lumen_default'),
      'act7-net-40-network-rm-stray-stopped',
    );
  });

  it('with a recreation inside the plan, the new container is interrupted too (act7-net-55)', () => {
    const r = plain(renamed(NAMED_MIGRATIONS_CHANGED), 'docker compose up -d');
    expectCapture(r, 'act7-net-55-mig-changed-state-b');
  });

  it('a repeated up fails again on the network mode (act7-net-26)', () => {
    const m = later(failing(renamed(), 'docker compose up -d'), 10_000);
    expectCapture(plain(m, 'docker compose up -d'), 'act7-net-26-up-again-after-clean-move');
  });

  it('--force-recreate recovers: new containers on the new network, with their aliases (act7-net-27)', () => {
    const m = later(failing(renamed(), 'docker compose up -d'), 10_000);
    const r = plain(m, 'docker compose up -d --force-recreate');
    expect(r.exitCode).toBe(0);
    const out = text(r).split('\n');
    // The recreations interleave by the apps' stop times; the starts are act7-net-27's.
    expect(out.slice(12).join('\n')).toBe(
      capture('act7-net-27-up-force-recreate-recovers').body.split('\n').slice(12).join('\n'),
    );
    const ready = later(r.machine, 2000);
    expect(text(plain(ready, 'curl -s localhost/api/health'))).toBe('{"status":"ok"}');
    expect(lookupName(ready.world, must(ready, 'lumen-api'), 'db').kind).toBe('found');
  });

  it('docker start, docker restart, compose start and compose restart fail on the network mode (act7-net-43, -44, -58, -59)', () => {
    const m = later(failing(renamed(), 'docker compose up -d'), 10_000);
    expectCapture(plain(m, 'docker start lumen-db'), 'act7-net-43-docker-start-network-gone');
    expectCapture(plain(m, 'docker restart lumen-db'), 'act7-net-59-docker-restart-network-gone');
    expectCapture(plain(m, 'docker compose start'), 'act7-net-58-compose-start-network-gone');
    const restart = plain(m, 'docker compose restart');
    expectCapture(restart, 'act7-net-44-compose-restart-network-gone');
    // The full ID of the first that fails: lumen-db's.
    expect(text(restart)).toContain(`Cannot restart container ${must(m, 'lumen-db').id}:`);
    const start = plain(m, 'docker start lumen-db');
    expect(ofType(start, 'network.missing')).toEqual([
      {
        type: 'network.missing',
        id: must(m, 'lumen-db').id,
        name: 'lumen-db',
        network: 'lumen_default',
        networkId: 'lumen_default',
      },
    ]);
  });
});

describe('a named first up (the usual deploy)', () => {
  it('stops only the named services and their dependencies; the removal fails on the web (act7-net-15)', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d api worker');
    expectCapture(r, 'act7-net-15-up-move-partial');
    expect(text(r)).toContain(
      `(name:"lumen-web" id:"${shortId(endpointId(must(m, 'lumen-web')))}")`,
    );
    expect(must(r.machine, 'lumen-web').state.status).toBe('running');
    expect(networkOf(r.machine, 'lumen-web')).toBe('lumen_default');
    expect(networkOf(r.machine, 'lumen-migrations')).toBe('lumen_default');
    // The web asks the old network's DNS for api, which is no longer there.
    expect(lookupName(r.machine.world, must(r.machine, 'lumen-web'), 'api').kind).toBe('missing');
  });

  it('with --wait it fails before any wait (act7-net-60)', () => {
    const r = plain(renamed(), 'docker compose up -d --wait api worker');
    expectCapture(r, 'act7-net-60-up-wait-api-worker');
  });

  it('the next plain up recreates the containers not connected to the new network and starts the rest (act7-net-19)', () => {
    const m = later(failing(renamed(), 'docker compose up -d api worker'), 10_000);
    const r = plain(m, 'docker compose up -d');
    expectCapture(r, 'act7-net-19-up-after-partial');
    for (const name of ['lumen-web', 'lumen-migrations']) {
      expect(must(r.machine, name).id).not.toBe(must(m, name).id);
      expect(must(r.machine, name).config.networks[0]?.aliases).toEqual([
        name,
        name.replace('lumen-', ''),
      ]);
    }
    expect(must(r.machine, 'lumen-api').id).toBe(must(m, 'lumen-api').id);
  });
});

describe('--force-recreate as the first up', () => {
  it('with nothing else attached: everything recreated on the new network, exit 0 (act7-net-20)', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d --force-recreate');
    expectCapture(r, 'act7-net-20-up-move-force-recreate');
    expect(network(r.machine, 'lumen_default')).toBeUndefined();
    const ready = later(r.machine, 2000);
    for (const name of ALL) {
      expect(must(ready, name).id, name).not.toBe(must(m, name).id);
      expect(networkStatusOf(ready.world, must(ready, name)), name).toMatchObject({
        name: 'lumen',
        mode: 'lumen',
        named: true,
      });
    }
    expect(text(plain(ready, 'curl -s localhost/api/health'))).toBe('{"status":"ok"}');
    expect(lookupName(ready.world, must(ready, 'lumen-api'), 'db').kind).toBe('found');
  });

  it('with the stray attached: cut halfway, state D (act7-net-45, -46)', () => {
    const m = renamedWithStray();
    const r = plain(m, 'docker compose up -d --force-recreate');
    expectCapture(r, 'act7-net-45-d-up-force-recreate-stray');
    const old = must(m, 'lumen-api');
    const temporary = `${shortId(old.id)}_lumen-api`;
    const status = (name: string) => must(r.machine, name).state.status;
    expect(status(temporary)).toBe('created');
    for (const name of ['lumen-db', 'lumen-redis', 'lumen-worker', 'lumen-migrations']) {
      expect(status(name), name).toBe('created');
      expect(must(r.machine, name).id, name).not.toBe(must(m, name).id);
    }
    expect(must(r.machine, 'lumen-api').id).toBe(old.id);
    expect(status('lumen-api')).toBe('exited');
    expect(must(r.machine, 'lumen-web').id).toBe(must(m, 'lumen-web').id);
    expect(status('lumen-web')).toBe('exited');
    expect(status('lumen-recos-1')).toBe('running');
    // The web was stopped and moved, not recreated (act7-net-73).
    const web = plain(
      r.machine,
      "docker inspect lumen-web --format '{{.HostConfig.NetworkMode}} / {{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{$v.Aliases}} {{end}}'",
    );
    expect(text(web)).toBe(capture('act7-net-73-d2-inspect-web').body);
  });

  describe('the ways out of state D', () => {
    const stateD = () =>
      later(failing(renamedWithStray(), 'docker compose up -d --force-recreate'), 10_000);

    it('the stray out, --force-recreate: the old API removed, its replacement recreated but left Created (act7-net-47, -48)', () => {
      const m = given(stateD(), 'docker rm -f lumen-recos-1');
      const temporary = `${shortId(must(m, 'lumen-api').id)}_lumen-api`;
      const r = plain(m, 'docker compose up -d --force-recreate');
      expect(r.exitCode).toBe(0);
      const out = text(r);
      expect(out).toContain('carries the compose label');
      const at = (line: string) => out.indexOf(`${line} \n`);
      const removal = ['Stopping', 'Stopped', 'Removing', 'Removed'].map((s) =>
        at(` Container lumen-api ${s}`),
      );
      expect(removal.every((i) => i >= 0)).toBe(true);
      expect([...removal].sort((a, b) => a - b)).toEqual(removal);
      expect(out).toContain(` Container ${temporary} Recreate \n`);
      expect(out).toContain(` Container ${temporary} Recreated \n`);
      // The starts of act7-net-47: the API is not among them; the web, which depends on it, is.
      const starts = capture('act7-net-47-d-up-force-recreate-after').body.split('\n').slice(17);
      expect(out.split('\n').slice(-starts.length).join('\n')).toBe(starts.join('\n'));
      expect(must(r.machine, 'lumen-api').state.status).toBe('created');
      expect(container(r.machine, temporary)).toBeUndefined();
      // A plain up starts it (act7-net-49), then the old network can go (act7-net-51).
      const up = plain(later(r.machine, 5000), 'docker compose up -d');
      expect(up.exitCode).toBe(0);
      expect(text(up)).toMatch(
        / Container lumen-api Starting \n Container lumen-migrations Starting \n Container lumen-api Started \n Container lumen-migrations Started \n$/,
      );
      expectCapture(
        plain(up.machine, 'docker network rm lumen_default'),
        'act7-net-51-d-network-rm',
      );
      const ready = later(up.machine, 2000);
      expect(lookupName(ready.world, must(ready, 'lumen-api'), 'db').kind).toBe('found');
    });

    it('a plain up: the old API removed, the rest started, the temporary one left Created (act7-net-61, -62, -74)', () => {
      const m = stateD();
      const temporary = `${shortId(must(m, 'lumen-api').id)}_lumen-api`;
      const r = plain(m, 'docker compose up -d');
      expect(r.exitCode).toBe(0);
      const out = text(r).split('\n');
      expect(out.slice(0, 2).map(normalized)).toEqual(
        capture('act7-net-61-d-up-plain-straight').body.split('\n').slice(0, 2).map(normalized),
      );
      expect(out.slice(2).join('\n')).toBe(
        lines(
          ' Container lumen-api Stopping ',
          ' Container lumen-api Stopped ',
          ' Container lumen-api Removing ',
          ' Container lumen-api Removed ',
          ' Container lumen-db Starting ',
          ' Container lumen-redis Starting ',
          ' Container lumen-db Started ',
          ' Container lumen-migrations Starting ',
          ' Container lumen-redis Started ',
          ' Container lumen-worker Starting ',
          ' Container lumen-web Starting ',
          ' Container lumen-migrations Started ',
          ' Container lumen-worker Started ',
          ' Container lumen-web Started ',
        ),
      );
      expect(must(r.machine, temporary).state.status).toBe('created');
      expect(container(r.machine, 'lumen-api')).toBeUndefined();
      // The web was moved, not recreated: started without aliases (act7-net-74, -75).
      expect(must(r.machine, 'lumen-web').id).toBe(must(m, 'lumen-web').id);

      // The next up starts it under its temporary name (act7-net-63, -64).
      const next = plain(
        later(given(r.machine, 'docker rm -f lumen-recos-1'), 10_000),
        'docker compose up -d',
      );
      expect(next.exitCode).toBe(0);
      expect(text(next).split('\n').slice(-5).join('\n')).toBe(
        lines(
          ` Container ${temporary} Starting `,
          ' Container lumen-migrations Starting ',
          ` Container ${temporary} Started `,
          ' Container lumen-migrations Started ',
        ),
      );
      expect(must(next.machine, temporary).state.status).toBe('running');
      const ready = later(next.machine, 2000);
      // The old web was moved without its names: from it nothing resolves (act7-net-78).
      expect(lookupName(ready.world, must(ready, 'lumen-web'), 'api').kind).toBe('missing');

      // A --force-recreate gives it its name back (act7-net-82 to -84).
      const force = plain(ready, 'docker compose up -d --force-recreate');
      expect(force.exitCode).toBe(0);
      expect(text(force)).toContain(` Container ${temporary} Recreate \n`);
      expect(text(force)).toContain(' Container lumen-api Starting \n');
      expect(container(force.machine, temporary)).toBeUndefined();
      expect(must(force.machine, 'lumen-api').state.status).toBe('running');
    });

    it('docker rm -f of the temporary one, then up creates it under its name (act7-net-79 to -81)', () => {
      const m = given(stateD(), 'docker compose up -d', 'docker rm -f lumen-recos-1');
      const temporary = m.world.containers.find((c) => /^[0-9a-f]{12}_lumen-api$/.test(c.name));
      if (!temporary) throw new Error('no temporary container');
      const r = plain(given(m, `docker rm -f ${temporary.name}`), 'docker compose up -d');
      expect(r.exitCode).toBe(0);
      expect(text(r)).toContain(
        lines(
          ' Container lumen-api Creating ',
          ' Container lumen-api Created ',
          ' Container lumen-api Starting ',
          ' Container lumen-api Started ',
        ),
      );
    });
  });
});

describe('a network without a config hash is reused untouched', () => {
  it('up neither creates the renamed network nor moves anything', () => {
    const m = write(composeMachine(), '/srv/lumen/compose.yaml', NAMED);
    expect(network(m, 'lumen_default')?.labels['com.docker.compose.config-hash']).toBeUndefined();
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      lines(
        ' Container lumen-redis Running ',
        ' Container lumen-db Running ',
        ' Container lumen-web Running ',
        ' Container lumen-api Running ',
        ' Container lumen-worker Running ',
        ' Container lumen-migrations Starting ',
        ' Container lumen-migrations Started ',
      ),
    );
    expect(network(r.machine, 'lumen')).toBeUndefined();
    for (const name of ALL) expect(networkOf(r.machine, name)).toBe('lumen_default');
  });

  it("then a new service's container names a network the daemon does not have", () => {
    const withRecos = NAMED.replace(
      '\nvolumes:',
      '  recos:\n    image: redis:7.2\n    container_name: lumen-recos\n\nvolumes:',
    );
    const m = write(composeMachine(), '/srv/lumen/compose.yaml', withRecos);
    const r = plain(m, 'docker compose up -d recos');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      lines(
        ' Container lumen-recos Creating ',
        'Error response from daemon: network lumen not found',
      ),
    );
  });
});

describe('a network removed and created again under the same name', () => {
  it('up recreates every container: they are not connected to the new one', () => {
    const m = given(
      hashed(composeMachine()),
      'docker compose stop',
      'docker network rm lumen_default',
    );
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r).split('\n').slice(0, 2)).toEqual([
      ' Network lumen_default Creating ',
      ' Network lumen_default Created ',
    ]);
    expect(
      ofType(r, 'container.recreated')
        .map((e) => e.name)
        .sort(),
    ).toEqual(ALL);
  });

  it('docker start of an old one passes the network mode (by name) and fails on the endpoint (by ID)', () => {
    const m = given(
      hashed(composeMachine()),
      'docker compose stop',
      'docker network rm lumen_default',
    );
    const id = network(composeMachine(), 'lumen_default')?.id ?? '';
    const recreated = given(m, 'docker compose up -d redis');
    const r = plain(recreated, 'docker start lumen-migrations');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      `Error response from daemon: failed to set up container networking: network ${id} not found\nfailed to start containers: lumen-migrations\n`,
    );
  });
});

describe('up --no-recreate', () => {
  it('is incompatible with --force-recreate', () => {
    const r = plain(renamed(), 'docker compose up -d --no-recreate --force-recreate');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe('--force-recreate and --no-recreate are incompatible\n');
  });
});

describe('a network name shared by two projects', () => {
  /** prod (from /srv/lumen) on its own network `lumen`; the monorepo as project lumen-dev. */
  function twoProjects(devFile: string): Machine {
    const base = createMachine(networksHost(), networksWorld(), {});
    const prod = write(
      base,
      '/srv/lumen/compose.yaml',
      `name: lumen\n${PROD_YAML}${NETWORK_BLOCK}`,
    );
    const up = given(prod, 'docker compose up -d');
    return given(write(up, '/srv/build/lumen/compose.yaml', devFile), 'cd /srv/build/lumen');
  }

  it('another project that names the same default network joins it, after a warning', () => {
    const m = twoProjects(`name: lumen-dev\n${MONOREPO_YAML}${NETWORK_BLOCK}`);
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      `time="${time(m)}" level=warning msg="a network with name lumen exists but was not created for project \\"lumen-dev\\".\\nSet \`external: true\` to use an existing network"\n` +
        ' Container lumen-dev-recos-1 Creating \n Container lumen-dev-recos-1 Created \n' +
        ' Container lumen-dev-recos-1 Starting \n Container lumen-dev-recos-1 Started \n',
    );
    expect(networkOf(r.machine, 'lumen-dev-recos-1')).toBe('lumen');
    expect(r.machine.world.networks.map((n) => n.name)).toEqual(['lumen']);
    // On the same network, prod's services resolve.
    expect(plain(r.machine, 'docker exec lumen-dev-recos-1 getent hosts api').exitCode).toBe(0);
  });

  it('in a terminal the warning is logrus colored, its two lines as they are', () => {
    const m = twoProjects(`name: lumen-dev\n${MONOREPO_YAML}${NETWORK_BLOCK}`);
    const r = tty(m, 'docker compose up -d');
    expect(
      text(r, 'stderr').startsWith(
        '\x1b[33mWARN\x1b[0m[0000] a network with name lumen exists but was not created for project "lumen-dev".\nSet `external: true` to use an existing network \n',
      ),
    ).toBe(true);
  });

  it('declared under another key, it is joined all the same: the name is what is looked up', () => {
    const dev = `name: lumen-dev\nservices:\n  recos:\n    image: alpine:3.20\n    command: sleep 36000\n    networks:\n      - shared\nnetworks:\n  shared:\n    name: lumen\n`;
    const m = twoProjects(dev);
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toContain(
      'level=warning msg="a network with name lumen exists but was not created for project \\"lumen-dev\\".',
    );
    expect(networkOf(r.machine, 'lumen-dev-recos-1')).toBe('lumen');
    expect(r.machine.world.networks.map((n) => n.name)).toEqual(['lumen']);
  });

  it("its config hash is not this project's to compare: never recreated from the other project", () => {
    const m = twoProjects(`name: lumen-dev\n${MONOREPO_YAML}${NETWORK_BLOCK}`);
    const before = network(m, 'lumen')?.id;
    const r = plain(m, 'docker compose up -d');
    expect(network(r.machine, 'lumen')?.id).toBe(before);
    expect(text(r)).not.toContain('Network lumen');
  });

  it('external: true uses an existing network without a warning', () => {
    const dev = `name: lumen-dev\n${MONOREPO_YAML}networks:\n  default:\n    name: lumen\n    external: true\n`;
    const r = plain(twoProjects(dev), 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r)).not.toContain('level=warning');
    expect(networkOf(r.machine, 'lumen-dev-recos-1')).toBe('lumen');
  });

  it('an external network that does not exist is an error', () => {
    const dev = `name: lumen-dev\n${MONOREPO_YAML}networks:\n  default:\n    name: nada\n    external: true\n`;
    const r = plain(twoProjects(dev), 'docker compose up -d');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe('network nada declared as external, but could not be found\n');
  });

  it('down removes only the networks this project created: the joined one stays', () => {
    const m = given(
      twoProjects(`name: lumen-dev\n${MONOREPO_YAML}${NETWORK_BLOCK}`),
      'docker compose up -d',
    );
    const r = plain(m, 'docker compose down');
    expect(text(r)).toBe(
      ' Container lumen-dev-recos-1 Stopping \n Container lumen-dev-recos-1 Stopped \n' +
        ' Container lumen-dev-recos-1 Removing \n Container lumen-dev-recos-1 Removed \n',
    );
    expect(network(r.machine, 'lumen')).toBeDefined();
  });
});

describe('down with a named network', () => {
  const moved = () => later(given(renamed(), 'docker compose up -d --force-recreate'), 10_000);

  it('removes the network the file names', () => {
    const r = plain(moved(), 'docker compose down');
    expect(text(r)).toContain(' Network lumen Removing \n Network lumen Removed \n');
    expect(network(r.machine, 'lumen')).toBeUndefined();
  });

  it('a leftover network the file no longer names stays', () => {
    const m = given(
      failing(renamedWithStray(), 'docker compose up -d'),
      'docker rm -f lumen-recos-1',
    );
    const r = plain(m, 'docker compose down');
    expect(text(r)).not.toContain('lumen_default');
    expect(network(r.machine, 'lumen_default')).toBeDefined();
  });
});

describe('networks the simulator does not model', () => {
  it('a service naming a network the file does not declare: compose-go refuses the project', () => {
    const file = `services:\n  recos:\n    image: alpine:3.20\n    networks: [nada]\n`;
    const m = given(
      write(
        createMachine(networksHost(), networksWorld(), {}),
        '/srv/build/lumen/compose.yaml',
        file,
      ),
      'cd /srv/build/lumen',
    );
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      'service "recos" refers to undefined network nada: invalid compose project\n',
    );
  });

  it('network options and several networks per service answer honestly', () => {
    const base = createMachine(networksHost(), networksWorld(), {});
    const files = [
      `services:\n  recos:\n    image: alpine:3.20\nnetworks:\n  default:\n    driver: bridge\n`,
      `services:\n  recos:\n    image: alpine:3.20\n    networks: [a, b]\nnetworks:\n  a:\n  b:\n`,
    ];
    for (const file of files) {
      const m = given(write(base, '/srv/build/lumen/compose.yaml', file), 'cd /srv/build/lumen');
      const r = plain(m, 'docker compose up -d');
      expect(r.exitCode).toBe(1);
      expect(text(r)).toMatch(/^simulador: /);
    }
  });
});
