/**
 * Naming a project's network (`networks: default: name: <n>`, script D211) and what follows on
 * the next `up`, as Compose v5.0.0 does it (`pkg/compose/create.go` `resolveOrCreateNetwork`,
 * `convergence.go` `mustRecreate`, `hash.go`): the network is created under its own name, the
 * running containers are recreated onto it, an exited one is started where it was, the old
 * network stays, and a network removed under a stopped container keeps it from starting.
 * TODO(reference): C7-17/C7-18 capture these outputs on Compose 5.8 / Engine 29.10.
 */
import { describe, expect, it } from 'vitest';
import { putNode } from '../shell';
import { serviceConfigHash, composeServices } from './compose-project';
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
const networkOf = (m: Machine, name: string) => container(m, name)?.config.networks[0]?.name;
const network = (m: Machine, name: string) => m.world.networks.find((n) => n.name === name);
const later = (m: Machine, ms: number) => advance(m, ms).machine;
const time = (m: Machine) => new Date(m.world.now).toISOString().slice(0, 19) + 'Z';
const ofType = <T extends SimEvent['type']>(r: Result, type: T) =>
  r.events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);

const NETWORK_BLOCK = 'networks:\n  default:\n    name: lumen\n';
/** Lucía's M7.3 edit on the reference stack: `name: lumen` on top, the network block at the end. */
const NAMED = `name: lumen\n${COMPOSE_YAML}\n${NETWORK_BLOCK}`;

/** The reference stack (on `lumen_default`, `migrations` exited) with the file renaming its network. */
const renamed = (): Machine => write(composeMachine(), '/srv/lumen/compose.yaml', NAMED);

/** After the plain `up -d` that moves the project, once `migrations` exited on the old network. */
const moved = (): Machine => later(given(renamed(), 'docker compose up -d'), 10_000);

const RUNNING = ['lumen-redis', 'lumen-db', 'lumen-worker', 'lumen-api', 'lumen-web'];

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

  it("the network's name is not part of a service's config hash", () => {
    const before = composeServices('lumen', COMPOSE_YAML, {}, '/srv/lumen').services;
    const after = composeServices('lumen', NAMED, {}, '/srv/lumen').services;
    expect(after.map((s) => s.hash)).toEqual(before.map((s) => s.hash));
    expect(after.map((s) => s.network)).toEqual(before.map(() => 'default'));
    expect(serviceConfigHash(after[0]?.config ?? {})).toBe(before[0]?.hash);
  });

  it('up creates the missing network first, with Compose labels and the next free subnet', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r).split('\n').slice(0, 2)).toEqual([
      ' Network lumen Creating ',
      ' Network lumen Created ',
    ]);
    const created = network(r.machine, 'lumen');
    expect(created).toMatchObject({
      driver: 'bridge',
      subnet: '172.19.0.0/16',
      gateway: '172.19.0.1',
      created: m.world.now,
    });
    expect(Object.keys(created?.labels ?? {})).toEqual([
      'com.docker.compose.config-hash',
      'com.docker.compose.network',
      'com.docker.compose.project',
      'com.docker.compose.version',
    ]);
    expect(created?.labels).toMatchObject({
      'com.docker.compose.network': 'default',
      'com.docker.compose.project': 'lumen',
      'com.docker.compose.version': '5.8.1',
    });
    expect(ofType(r, 'network.created')).toEqual([{ type: 'network.created', name: 'lumen' }]);
  });

  it('every running container is recreated onto it in dependency order, though its hash is unchanged', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d');
    expect(text(r)).toBe(
      [
        ' Network lumen Creating ',
        ' Network lumen Created ',
        ' Container lumen-redis Recreate ',
        ' Container lumen-db Recreate ',
        ' Container lumen-redis Recreated ',
        ' Container lumen-db Recreated ',
        ' Container lumen-worker Recreate ',
        ' Container lumen-api Recreate ',
        ' Container lumen-worker Recreated ',
        ' Container lumen-api Recreated ',
        ' Container lumen-web Recreate ',
        ' Container lumen-web Recreated ',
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
        '',
      ].join('\n'),
    );
    for (const name of RUNNING) {
      expect(networkOf(r.machine, name)).toBe('lumen');
      expect(container(r.machine, name)?.id).not.toBe(container(m, name)?.id);
      expect(container(r.machine, name)?.config.labels['com.docker.compose.config-hash']).toBe(
        container(m, name)?.config.labels['com.docker.compose.config-hash'],
      );
    }
    expect(ofType(r, 'container.recreated').map((e) => e.name)).toEqual(RUNNING);
  });

  it('an exited container with an unchanged hash is started again on the network it was created on', () => {
    const m = renamed();
    const before = container(m, 'lumen-migrations');
    const r = plain(m, 'docker compose up -d');
    const after = container(r.machine, 'lumen-migrations');
    expect(after?.id).toBe(before?.id);
    expect(networkOf(r.machine, 'lumen-migrations')).toBe('lumen_default');
    expect(after?.state.status).toBe('running');
    expect(after?.ipAddress).toBe('172.18.0.2');
  });

  it('there, the moved services do not resolve: DNS answers only on a shared network', () => {
    const { world } = given(renamed(), 'docker compose up -d');
    const from = (name: string): Container => {
      const found = world.containers.find((c) => c.name === name);
      if (!found) throw new Error(name);
      return found;
    };
    expect(lookupName(world, from('lumen-migrations'), 'db')).toEqual({ kind: 'missing' });
    expect(lookupName(world, from('lumen-api'), 'db')).toMatchObject({
      kind: 'found',
      ip: '172.19.0.3',
    });
  });

  it('each network hands out its own lowest free address', () => {
    const m = given(renamed(), 'docker compose up -d');
    expect(RUNNING.map((n) => container(m, n)?.ipAddress)).toEqual([
      '172.19.0.2',
      '172.19.0.3',
      '172.19.0.4',
      '172.19.0.5',
      '172.19.0.6',
    ]);
  });

  it('up never removes the old network', () => {
    const r = plain(renamed(), 'docker compose up -d');
    expect(network(r.machine, 'lumen_default')).toBeDefined();
    expect(ofType(r, 'network.removed')).toEqual([]);
  });

  it('a second up recreates nothing: everything running is already on lumen', () => {
    const r = plain(moved(), 'docker compose up -d');
    expect(text(r)).toBe(
      ' Container lumen-redis Running \n Container lumen-db Running \n Container lumen-web Running \n' +
        ' Container lumen-api Running \n Container lumen-worker Running \n' +
        ' Container lumen-migrations Starting \n Container lumen-migrations Started \n',
    );
    expect(networkOf(r.machine, 'lumen-migrations')).toBe('lumen_default');
  });

  it('in a terminal, the network gets its own row in the progress view', () => {
    const r = tty(renamed(), 'docker compose up -d');
    expect(text(r, 'stderr')).toContain('Network lumen          \x1b[32mCreated\x1b[0m');
    expect(text(r, 'stderr')).toContain('[+] up 7/7');
  });

  it('networkStatusOf tells the configured network apart from an attachment', () => {
    const m = moved();
    const of = (name: string): Container => {
      const found = container(m, name);
      if (!found) throw new Error(name);
      return found;
    };
    expect(networkStatusOf(m.world, of('lumen-api'))).toMatchObject({
      name: 'lumen',
      exists: true,
      attached: true,
    });
    expect(networkStatusOf(m.world, of('lumen-migrations'))).toMatchObject({
      name: 'lumen_default',
      id: network(m, 'lumen_default')?.id,
      exists: true,
      attached: false,
    });
  });
});

describe('a named up after the rename', () => {
  it('moves the named services and their dependencies; the rest stay on the old network', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d api');
    expect(text(r)).toBe(
      [
        ' Network lumen Creating ',
        ' Network lumen Created ',
        ' Container lumen-redis Recreate ',
        ' Container lumen-db Recreate ',
        ' Container lumen-redis Recreated ',
        ' Container lumen-db Recreated ',
        ' Container lumen-api Recreate ',
        ' Container lumen-api Recreated ',
        ' Container lumen-redis Starting ',
        ' Container lumen-db Starting ',
        ' Container lumen-redis Started ',
        ' Container lumen-db Started ',
        ' Container lumen-api Starting ',
        ' Container lumen-api Started ',
        '',
      ].join('\n'),
    );
    expect(['lumen-redis', 'lumen-db', 'lumen-api'].map((n) => networkOf(r.machine, n))).toEqual([
      'lumen',
      'lumen',
      'lumen',
    ]);
    expect(['lumen-web', 'lumen-worker'].map((n) => networkOf(r.machine, n))).toEqual([
      'lumen_default',
      'lumen_default',
    ]);
  });

  it('the web left on the old network cannot reach the API any more: 502', () => {
    const r = plain(renamed(), 'docker compose up -d api');
    const page = plain(r.machine, 'curl -s localhost/api/health');
    expect(text(page)).toBe('502 Bad Gateway');
  });

  it('network rm lists the containers still running on it', () => {
    const r = plain(renamed(), 'docker compose up -d api');
    const rm = plain(r.machine, 'docker network rm lumen_default');
    expect(rm.exitCode).toBe(1);
    expect(text(rm, 'stderr')).toMatch(
      /^Error response from daemon: error while removing network: network lumen_default has active endpoints \(name:"lumen-worker" id:"[0-9a-f]{12}", name:"lumen-web" id:"[0-9a-f]{12}"\)\nexit status 1\n$/,
    );
  });
});

describe('the old network removed under a stopped container', () => {
  it('network rm succeeds when only stopped containers are configured on it', () => {
    const m = moved();
    expect(container(m, 'lumen-migrations')?.state.status).toBe('exited');
    const r = plain(m, 'docker network rm lumen_default');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe('lumen_default\n');
    expect(network(r.machine, 'lumen_default')).toBeUndefined();
    expect(networkOf(r.machine, 'lumen-migrations')).toBe('lumen_default');
  });

  it('then docker start fails: the daemon looks the network up by its ID', () => {
    const m = moved();
    const id = network(m, 'lumen_default')?.id ?? '';
    const removed = given(m, 'docker network rm lumen_default');
    const r = plain(removed, 'docker start lumen-migrations');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      `Error response from daemon: failed to set up container networking: network ${id} not found\nfailed to start containers: lumen-migrations\n`,
    );
    expect(container(r.machine, 'lumen-migrations')?.state.status).toBe('exited');
    expect(ofType(r, 'network.missing')).toEqual([
      {
        type: 'network.missing',
        id: container(m, 'lumen-migrations')?.id,
        name: 'lumen-migrations',
        network: 'lumen_default',
        networkId: id,
      },
    ]);
  });

  it('and so does Compose: Starting, then the daemon error, exit 1', () => {
    const m = moved();
    const id = network(m, 'lumen_default')?.id ?? '';
    const removed = given(m, 'docker network rm lumen_default');
    const r = plain(removed, 'docker compose up -d');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      ' Container lumen-redis Running \n Container lumen-db Running \n Container lumen-web Running \n' +
        ' Container lumen-api Running \n Container lumen-worker Running \n' +
        ' Container lumen-migrations Starting \n' +
        `Error response from daemon: failed to set up container networking: network ${id} not found\n`,
    );
  });

  it('a network created again with the same name is not the one it was created on', () => {
    const m = moved();
    const removed = given(m, 'docker network rm lumen_default');
    // The old file again: Compose creates a new lumen_default, with another ID.
    const old = write(removed, '/srv/lumen/compose.yaml', COMPOSE_YAML);
    const r = plain(old, 'docker compose up -d worker');
    expect(r.exitCode).toBe(0);
    expect(network(r.machine, 'lumen_default')).toBeDefined();
    const start = plain(r.machine, 'docker start lumen-migrations');
    expect(start.exitCode).toBe(1);
    expect(text(start)).toContain('failed to set up container networking: network ');
  });

  it('only a recreation fixes it: --force-recreate creates it on the network the file names', () => {
    const removed = given(moved(), 'docker network rm lumen_default');
    const r = plain(removed, 'docker compose up -d --force-recreate migrations');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      ' Container lumen-db Running \n' +
        ' Container lumen-migrations Recreate \n Container lumen-migrations Recreated \n' +
        ' Container lumen-migrations Starting \n Container lumen-migrations Started \n',
    );
    expect(networkOf(r.machine, 'lumen-migrations')).toBe('lumen');
  });

  it('rm and up -d fix it too', () => {
    const removed = given(moved(), 'docker network rm lumen_default', 'docker rm lumen-migrations');
    const r = plain(removed, 'docker compose up -d migrations');
    expect(r.exitCode).toBe(0);
    expect(networkOf(r.machine, 'lumen-migrations')).toBe('lumen');
  });
});

describe('up --no-recreate', () => {
  it('recreates nothing: the network is created, running containers stay where they are', () => {
    const m = renamed();
    const r = plain(m, 'docker compose up -d --no-recreate');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      ' Network lumen Creating \n Network lumen Created \n' +
        ' Container lumen-redis Running \n Container lumen-db Running \n Container lumen-web Running \n' +
        ' Container lumen-api Running \n Container lumen-worker Running \n' +
        ' Container lumen-migrations Starting \n Container lumen-migrations Started \n',
    );
    for (const name of RUNNING) {
      expect(container(r.machine, name)?.id).toBe(container(m, name)?.id);
      expect(networkOf(r.machine, name)).toBe('lumen_default');
    }
  });

  it('not even a changed configuration', () => {
    const changed = NAMED.replace(
      'image: lumen-api:4f2a91c\n    container_name: lumen-api',
      'image: lumen-api:4f2a91c\n    container_name: lumen-api\n    mem_limit: 512m',
    );
    const m = write(composeMachine(), '/srv/lumen/compose.yaml', changed);
    const r = plain(m, 'docker compose up -d --no-recreate api');
    expect(container(r.machine, 'lumen-api')?.id).toBe(container(m, 'lumen-api')?.id);
  });

  it('a service without a container is created, on the network the file names', () => {
    const withRecos = NAMED.replace(
      '\nvolumes:',
      '  recos:\n    image: redis:7.2\n    container_name: lumen-recos\n\nvolumes:',
    );
    const r = plain(
      write(composeMachine(), '/srv/lumen/compose.yaml', withRecos),
      'docker compose up -d --no-recreate',
    );
    expect(text(r)).toContain(' Container lumen-recos Created \n');
    expect(networkOf(r.machine, 'lumen-recos')).toBe('lumen');
  });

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

  it('declared under another key, Compose refuses it on the network label', () => {
    const dev = `name: lumen-dev\nservices:\n  recos:\n    image: alpine:3.20\n    command: sleep 36000\n    networks:\n      - shared\nnetworks:\n  shared:\n    name: lumen\n`;
    const m = twoProjects(dev);
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      `time="${time(m)}" level=warning msg="a network with name lumen exists but was not created for project \\"lumen-dev\\".\\nSet \`external: true\` to use an existing network"\n` +
        'network lumen was found but has incorrect label com.docker.compose.network set to "default" (expected: "shared")\n',
    );
    expect(r.machine.world.containers.some((c) => c.name.startsWith('lumen-dev'))).toBe(false);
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
  it('removes the network the file names, not the old one', () => {
    const m = moved();
    const r = plain(given(m, 'docker rm lumen-migrations'), 'docker compose down');
    expect(text(r)).toContain(' Network lumen Removing \n Network lumen Removed \n');
    expect(text(r)).not.toContain('lumen_default');
    expect(network(r.machine, 'lumen_default')).toBeDefined();
    expect(network(r.machine, 'lumen')).toBeUndefined();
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
