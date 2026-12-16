/**
 * Naming a project's network (`networks: default: name: <n>`, script D211) and what follows on
 * the next `up`, as the world's Compose v5.8.2 (v5.8.1's reconciliation plus the fix of
 * docker/compose#14584, D222) does it (`pkg/compose/reconcile.go`
 * `reconcileNetworks`, `planRecreateNetworks`, `mustRecreate`, `hasNetworkMismatch`;
 * `observed_state.go` `selectNetwork`; `executor_ops.go` `execRemoveNetwork`): a network whose
 * config hash diverged (a rename) is recreated and the containers of the plan's services that use
 * it are moved onto the new one, keeping their IDs and aliases; the old one is removed
 * best-effort; a container not on the selected network is recreated, whatever its state.
 * TODO(reference): C7-17/C7-18 capture these outputs on Compose 5.8 / Engine 29.10.
 */
import { describe, expect, it } from 'vitest';
import { putNode } from '../shell';
import { networkConfigHash, serviceConfigHash, composeServices } from './compose-project';
import { COMPOSE_YAML, composeMachine } from './fixture-compose';
import { given, MONOREPO_YAML, networksHost, networksWorld, PROD_YAML } from './fixture-networks';
import { advance, createMachine, run, type Machine } from './machine';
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

const NETWORK_BLOCK = 'networks:\n  default:\n    name: lumen\n';
/** Lucía's M7.3 edit on the reference stack: `name: lumen` on top, the network block at the end. */
const NAMED = `name: lumen\n${COMPOSE_YAML}\n${NETWORK_BLOCK}`;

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

/** The reference stack (on `lumen_default`, `migrations` exited) with the file renaming its network. */
const renamed = (): Machine => write(hashed(composeMachine()), '/srv/lumen/compose.yaml', NAMED);

/** After the plain `up -d` that moves the project, once `migrations` exited again. */
const moved = (): Machine => later(given(renamed(), 'docker compose up -d'), 10_000);

/** After `up -d api worker`: web and migrations left on `lumen_default`, which stays. */
const split = (): Machine => later(given(renamed(), 'docker compose up -d api worker'), 10_000);

const ALL = [
  'lumen-api',
  'lumen-db',
  'lumen-migrations',
  'lumen-redis',
  'lumen-web',
  'lumen-worker',
];

/** The plain output of the plain `up -d` that renames the network. */
const RENAME_OUTPUT = lines(
  ' Container lumen-api Stopping ',
  ' Container lumen-db Stopping ',
  ' Container lumen-migrations Stopping ',
  ' Container lumen-redis Stopping ',
  ' Container lumen-web Stopping ',
  ' Container lumen-worker Stopping ',
  ' Network lumen Creating ',
  ' Network lumen Created ',
  ' Container lumen-migrations Stopped ',
  ' Container lumen-db Stopped ',
  ' Container lumen-redis Stopped ',
  ' Container lumen-web Stopped ',
  ' Container lumen-worker Stopped ',
  ' Container lumen-api Stopped ',
  ' Network lumen_default Removing ',
  ' Network lumen_default Removed ',
  ' Container lumen-redis Starting ',
  ' Container lumen-db Starting ',
  ' Container lumen-redis Started ',
  ' Container lumen-worker Starting ',
  ' Container lumen-db Started ',
  ' Container lumen-api Starting ',
  ' Container lumen-migrations Starting ',
  ' Container lumen-worker Started ',
  ' Container lumen-api Started ',
  ' Container lumen-web Starting ',
  ' Container lumen-migrations Started ',
  ' Container lumen-web Started ',
);

const IN_USE =
  'network lumen_default is still in use and was left in place; remove it manually once no container is attached';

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

describe('a renamed network is recreated and its containers moved, not recreated', () => {
  it('up stops every container that uses it, creates the new network, removes the old one and starts them again', () => {
    const r = plain(renamed(), 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(RENAME_OUTPUT);
  });

  it('the new network has Compose labels, its hash and the next free subnet', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d');
    const created = network(r.machine, 'lumen');
    expect(created).toMatchObject({
      driver: 'bridge',
      subnet: '172.19.0.0/16',
      gateway: '172.19.0.1',
      created: m.world.now,
    });
    expect(created?.labels).toEqual({
      'com.docker.compose.config-hash': networkConfigHash('lumen'),
      'com.docker.compose.network': 'default',
      'com.docker.compose.project': 'lumen',
      'com.docker.compose.version': '5.8.2',
    });
    expect(ofType(r, 'network.created')).toEqual([{ type: 'network.created', name: 'lumen' }]);
  });

  it('the containers keep their IDs and creation times; none is recreated', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d');
    for (const name of ALL) {
      expect(must(r.machine, name).id, name).toBe(must(m, name).id);
      expect(must(r.machine, name).created, name).toBe(must(m, name).created);
      expect(networkOf(r.machine, name), name).toBe('lumen');
    }
    expect(ofType(r, 'container.recreated')).toEqual([]);
  });

  it('an exited container that uses the network is moved too, and started like the rest', () => {
    const m = renamed();
    expect(must(m, 'lumen-migrations').state.status).toBe('exited');
    const r = plain(m, 'docker compose up -d');
    expect(must(r.machine, 'lumen-migrations').state.status).toBe('running');
    expect(networkOf(r.machine, 'lumen-migrations')).toBe('lumen');
  });

  it('each container gets a new address on the new network when it starts', () => {
    const r = plain(renamed(), 'docker compose up -d');
    expect(
      ['lumen-redis', 'lumen-db', 'lumen-worker', 'lumen-api', 'lumen-migrations', 'lumen-web'].map(
        (n) => must(r.machine, n).ipAddress,
      ),
    ).toEqual(['172.19.0.2', '172.19.0.3', '172.19.0.4', '172.19.0.5', '172.19.0.6', '172.19.0.7']);
  });

  it('the old network goes once nothing is attached to it', () => {
    const r = plain(renamed(), 'docker compose up -d');
    expect(network(r.machine, 'lumen_default')).toBeUndefined();
    expect(ofType(r, 'network.removed')).toEqual([
      { type: 'network.removed', name: 'lumen_default' },
    ]);
  });

  it('a reconnected container keeps the aliases Compose gave it: its service name resolves', () => {
    const r = plain(renamed(), 'docker compose up -d');
    const world = r.machine.world;
    const api = must(r.machine, 'lumen-api');
    expect(api.config.networks).toEqual([
      { name: 'lumen', aliases: ['lumen-api', 'api'], id: network(r.machine, 'lumen')?.id },
    ]);
    expect(lookupName(world, api, 'db')).toMatchObject({ kind: 'found', ip: '172.19.0.3' });
    expect(lookupName(world, api, 'lumen-db')).toMatchObject({ kind: 'found', ip: '172.19.0.3' });
    const inspect = plain(
      r.machine,
      'docker inspect -f "{{json .NetworkSettings.Networks.lumen.Aliases}} {{json .NetworkSettings.Networks.lumen.DNSNames}}" lumen-api',
    );
    expect(text(inspect)).toBe(
      `["lumen-api","api"] ["lumen-api","api","${api.id.slice(0, 12)}"]\n`,
    );
  });

  it('so nginx, which asks for api by its service name, reaches it on the new network', () => {
    const m = moved();
    expect(text(plain(m, 'curl -s localhost/api/health'))).toBe('{"status":"ok"}');
    expect(lookupName(m.world, must(m, 'lumen-web'), 'api')).toMatchObject({
      kind: 'found',
      ip: must(m, 'lumen-api').ipAddress,
    });
  });

  it('a second up changes nothing: the network matches, the containers are on it', () => {
    const r = plain(moved(), 'docker compose up -d');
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
  });

  it('in a terminal, the networks get their own rows in the progress view', () => {
    const r = tty(renamed(), 'docker compose up -d');
    expect(text(r, 'stderr')).toContain('Network lumen              \x1b[32mCreated\x1b[0m');
    expect(text(r, 'stderr')).toContain('Network lumen_default      \x1b[32mRemoved\x1b[0m');
    expect(text(r, 'stderr')).toContain('[+] up 8/8');
  });

  it('networkStatusOf follows the container onto the new network', () => {
    const m = moved();
    expect(networkStatusOf(m.world, must(m, 'lumen-api'))).toEqual({
      name: 'lumen',
      id: network(m, 'lumen')?.id,
      exists: true,
      attached: true,
    });
    expect(networkStatusOf(m.world, must(m, 'lumen-migrations'))).toEqual({
      name: 'lumen',
      id: network(m, 'lumen')?.id,
      exists: true,
      attached: false,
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

describe('a named up with the renamed network', () => {
  it('moves only the named services and their dependencies; the old removal warns', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d api worker');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      lines(
        ' Container lumen-api Stopping ',
        ' Container lumen-db Stopping ',
        ' Container lumen-redis Stopping ',
        ' Container lumen-worker Stopping ',
        ' Network lumen Creating ',
        ' Network lumen Created ',
        ' Container lumen-db Stopped ',
        ' Container lumen-redis Stopped ',
        ' Container lumen-worker Stopped ',
        ' Container lumen-api Stopped ',
        ' Network lumen_default Removing ',
        `time="${time(m)}" level=warning msg="${IN_USE}"`,
        ' Network lumen_default Removed ',
        ' Container lumen-redis Starting ',
        ' Container lumen-db Starting ',
        ' Container lumen-redis Started ',
        ' Container lumen-worker Starting ',
        ' Container lumen-db Started ',
        ' Container lumen-api Starting ',
        ' Container lumen-worker Started ',
        ' Container lumen-api Started ',
      ),
    );
    expect(
      ['lumen-redis', 'lumen-db', 'lumen-api', 'lumen-worker'].map((n) => networkOf(r.machine, n)),
    ).toEqual(['lumen', 'lumen', 'lumen', 'lumen']);
    expect(['lumen-web', 'lumen-migrations'].map((n) => networkOf(r.machine, n))).toEqual([
      'lumen_default',
      'lumen_default',
    ]);
    expect(must(r.machine, 'lumen-web').id).toBe(must(m, 'lumen-web').id);
    expect(network(r.machine, 'lumen_default')).toBeDefined();
    expect(ofType(r, 'network.removed')).toEqual([]);
  });

  it('in a terminal the warning is logrus colored, after the live view', () => {
    const r = tty(renamed(), 'docker compose up -d api worker');
    expect(text(r, 'stderr').endsWith(`\x1b[33mWARN\x1b[0m[0000] ${IN_USE} \n`)).toBe(true);
    expect(text(r, 'stderr')).toContain('Network lumen_default  \x1b[32mRemoved\x1b[0m');
  });

  it('network rm lists the container still running on the old network', () => {
    const rm = plain(split(), 'docker network rm lumen_default');
    expect(rm.exitCode).toBe(1);
    expect(text(rm, 'stderr')).toMatch(
      /^Error response from daemon: error while removing network: network lumen_default has active endpoints \(name:"lumen-web" id:"[0-9a-f]{12}"\)\nexit status 1\n$/,
    );
  });

  it('every later up warns about the leftover network carrying the label', () => {
    const m = split();
    const id = network(m, 'lumen_default')?.id ?? '';
    const r = plain(m, 'docker compose up -d api');
    expect(text(r)).toBe(
      `time="${time(m)}" level=warning msg="network \\"lumen_default\\" (id ${id}) carries the compose label \\"default\\" but does not match the compose file (using \\"lumen\\"); it is left untouched — remove it manually if it is no longer needed"\n` +
        lines(
          ' Container lumen-redis Running ',
          ' Container lumen-db Running ',
          ' Container lumen-api Running ',
        ),
    );
  });

  it('a full up recreates the containers left behind, the exited one included', () => {
    const m = split();
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toContain(
      lines(
        ' Container lumen-redis Running ',
        ' Container lumen-db Running ',
        ' Container lumen-api Running ',
        ' Container lumen-worker Running ',
        ' Container lumen-migrations Recreate ',
        ' Container lumen-web Recreate ',
        ' Container lumen-migrations Recreated ',
        ' Container lumen-web Recreated ',
        ' Container lumen-migrations Starting ',
        ' Container lumen-web Starting ',
        ' Container lumen-migrations Started ',
        ' Container lumen-web Started ',
      ),
    );
    expect(ofType(r, 'container.recreated').map((e) => e.name)).toEqual([
      'lumen-migrations',
      'lumen-web',
    ]);
    for (const name of ['lumen-web', 'lumen-migrations']) {
      expect(must(r.machine, name).id).not.toBe(must(m, name).id);
      expect(networkOf(r.machine, name)).toBe('lumen');
      // A new container gets Compose's aliases again.
      expect(must(r.machine, name).config.networks[0]?.aliases).toEqual([
        name,
        name.replace('lumen-', ''),
      ]);
    }
    // The leftover network is not the plan's to remove.
    expect(network(r.machine, 'lumen_default')).toBeDefined();
  });

  it('--no-deps moves only the named service', () => {
    const r = plain(renamed(), 'docker compose up -d --no-deps api');
    expect(networkOf(r.machine, 'lumen-api')).toBe('lumen');
    for (const name of ['lumen-db', 'lumen-redis', 'lumen-worker', 'lumen-web']) {
      expect(networkOf(r.machine, name)).toBe('lumen_default');
    }
  });
});

describe('orphans are not moved', () => {
  it('a container of a service the file no longer has stays on the old network, which stays', () => {
    const withRecos = COMPOSE_YAML.replace(
      '\n  redis:',
      '\n  recos:\n    image: redis:7.2\n    container_name: lumen-recos\n\n  redis:',
    );
    const base = given(
      write(hashed(composeMachine()), '/srv/lumen/compose.yaml', withRecos),
      'docker compose up -d recos',
    );
    const m = write(base, '/srv/lumen/compose.yaml', NAMED);
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toContain('level=warning msg="Found orphan containers (lumen-recos)');
    expect(text(r)).toMatch(
      new RegExp(
        ` Network lumen_default Removing \ntime="[^"]+" level=warning msg="${IN_USE}"\n Network lumen_default Removed \n`,
      ),
    );
    expect(text(r)).not.toContain('Container lumen-recos');
    expect(networkOf(r.machine, 'lumen-recos')).toBe('lumen_default');
    expect(must(r.machine, 'lumen-recos').state.status).toBe('running');
    expect(network(r.machine, 'lumen_default')).toBeDefined();
  });
});

describe('selecting among the networks that carry the key', () => {
  it('with no exact name, the first by name is selected (and moved from); the other is left with a warning', () => {
    // After the split and a full up, `lumen` and the empty `lumen_default` both carry the key.
    const both = later(given(split(), 'docker compose up -d'), 10_000);
    const file = `name: lumen\n${COMPOSE_YAML}\nnetworks:\n  default:\n    name: lumen2\n`;
    const r = plain(write(both, '/srv/lumen/compose.yaml', file), 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    const id = network(both, 'lumen_default')?.id ?? '';
    expect(text(r)).toContain(
      `msg="network \\"lumen_default\\" (id ${id}) carries the compose label \\"default\\" but does not match the compose file (using \\"lumen\\"); it is left untouched`,
    );
    expect(text(r)).toContain(' Network lumen2 Created \n');
    expect(text(r)).toContain(' Network lumen Removing \n Network lumen Removed \n');
    for (const name of ALL) expect(networkOf(r.machine, name)).toBe('lumen2');
    expect(r.machine.world.networks.map((n) => n.name).sort()).toEqual(['lumen2', 'lumen_default']);
  });
});

describe('a container not on the network selected for its key is recreated, whatever its state', () => {
  it('the old network removed under stopped containers: up recreates them onto the new one', () => {
    const m = given(split(), 'docker stop lumen-web', 'docker network rm lumen_default');
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      lines(
        ' Container lumen-redis Running ',
        ' Container lumen-db Running ',
        ' Container lumen-api Running ',
        ' Container lumen-worker Running ',
        ' Container lumen-migrations Recreate ',
        ' Container lumen-web Recreate ',
        ' Container lumen-migrations Recreated ',
        ' Container lumen-web Recreated ',
        ' Container lumen-migrations Starting ',
        ' Container lumen-web Starting ',
        ' Container lumen-migrations Started ',
        ' Container lumen-web Started ',
      ),
    );
    expect(networkOf(r.machine, 'lumen-migrations')).toBe('lumen');
  });

  it('the same network removed and created again: every container is recreated, none started where it was', () => {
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
    expect(text(r)).not.toContain('not found');
  });

  it('docker start of such a container still fails: the daemon looks the network up by its ID', () => {
    const m = split();
    const id = network(m, 'lumen_default')?.id ?? '';
    const removed = given(m, 'docker stop lumen-web', 'docker network rm lumen_default');
    const r = plain(removed, 'docker start lumen-migrations');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      `Error response from daemon: failed to set up container networking: network ${id} not found\nfailed to start containers: lumen-migrations\n`,
    );
    expect(ofType(r, 'network.missing')).toEqual([
      {
        type: 'network.missing',
        id: must(m, 'lumen-migrations').id,
        name: 'lumen-migrations',
        network: 'lumen_default',
        networkId: id,
      },
    ]);
  });

  it('and so does up --no-recreate, which only starts it', () => {
    const m = split();
    const id = network(m, 'lumen_default')?.id ?? '';
    const removed = given(m, 'docker rm -f lumen-web', 'docker network rm lumen_default');
    const r = plain(removed, 'docker compose up -d --no-recreate migrations');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      lines(
        ' Container lumen-db Running ',
        ' Container lumen-migrations Starting ',
        `Error response from daemon: failed to set up container networking: network ${id} not found`,
      ),
    );
  });
});

describe('up --no-recreate', () => {
  it('skips recreations only: the renamed network is still recreated and its containers moved', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d --no-recreate');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(RENAME_OUTPUT);
    for (const name of ALL) {
      expect(must(r.machine, name).id).toBe(must(m, name).id);
      expect(networkOf(r.machine, name)).toBe('lumen');
    }
  });

  it('not even a changed configuration is recreated', () => {
    const changed = NAMED.replace(
      'image: lumen-api:4f2a91c\n    container_name: lumen-api',
      'image: lumen-api:4f2a91c\n    container_name: lumen-api\n    mem_limit: 512m',
    );
    const m = write(hashed(composeMachine()), '/srv/lumen/compose.yaml', changed);
    const r = plain(m, 'docker compose up -d --no-recreate api');
    expect(must(r.machine, 'lumen-api').id).toBe(must(m, 'lumen-api').id);
    expect(networkOf(r.machine, 'lumen-api')).toBe('lumen');
  });

  it('a service without a container is created, on the network the file names', () => {
    const withRecos = NAMED.replace(
      '\nvolumes:',
      '  recos:\n    image: redis:7.2\n    container_name: lumen-recos\n\nvolumes:',
    );
    const r = plain(
      write(hashed(composeMachine()), '/srv/lumen/compose.yaml', withRecos),
      'docker compose up -d --no-recreate',
    );
    expect(text(r)).toContain(' Container lumen-recos Created \n');
    expect(networkOf(r.machine, 'lumen-recos')).toBe('lumen');
    // A new container has Compose's aliases.
    expect(must(r.machine, 'lumen-recos').config.networks[0]?.aliases).toEqual([
      'lumen-recos',
      'recos',
    ]);
  });

  it('is incompatible with --force-recreate', () => {
    const r = plain(renamed(), 'docker compose up -d --no-recreate --force-recreate');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe('--force-recreate and --no-recreate are incompatible\n');
  });
});

describe('up --force-recreate with the renamed network', () => {
  it('moves the containers first, then recreates them', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d --force-recreate');
    expect(r.exitCode).toBe(0);
    const out = text(r);
    expect(out.indexOf(' Network lumen_default Removed ')).toBeLessThan(
      out.indexOf(' Container lumen-redis Recreate '),
    );
    expect(
      ofType(r, 'container.recreated')
        .map((e) => e.name)
        .sort(),
    ).toEqual(ALL);
    for (const name of ALL) expect(networkOf(r.machine, name)).toBe('lumen');
    // Recreated containers have Compose's aliases: the store answers.
    expect(text(plain(later(r.machine, 2000), 'curl -s localhost/api/health'))).toBe(
      '{"status":"ok"}',
    );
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
  it('removes the network the file names', () => {
    const r = plain(moved(), 'docker compose down');
    expect(text(r)).toContain(' Network lumen Removing \n Network lumen Removed \n');
    expect(network(r.machine, 'lumen')).toBeUndefined();
  });

  it('a leftover network the file no longer names stays', () => {
    const m = later(given(split(), 'docker compose up -d'), 10_000);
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
