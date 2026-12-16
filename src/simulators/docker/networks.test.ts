/**
 * Act 7's Docker and Compose rules (reference/outputs/act7-*, reference/capture-act7.sh): project
 * names, orphans, `down` with a network still in use, `docker network`, and name resolution from
 * inside containers.
 */
import { describe, expect, it } from 'vitest';
import { putNode } from '../shell';
import {
  given,
  MONOREPO_YAML,
  toolsImage,
  networksHost,
  networksWorld,
  PROD_YAML,
  sharedProject,
} from './fixture-networks';
import { createMachine, run, type Machine } from './machine';
import { endpointId } from './daemon';
import { shortId } from './format';
import type { SimEvent } from './types';

type Result = ReturnType<typeof run>;
const text = (r: Result, stream?: 'stdout' | 'stderr') =>
  r.output
    .filter((c) => stream === undefined || c.stream === stream)
    .map((c) => c.text)
    .join('');
const plain = (m: Machine, line: string) => run(m, line, {}, { tty: false });
const tty = (m: Machine, line: string) => run(m, line, {}, { tty: true });
const at = (m: Machine, dir: string) => given(m, `cd ${dir}`);
const container = (m: Machine, name: string) => m.world.containers.find((c) => c.name === name);
const ip = (m: Machine, name: string) => container(m, name)?.ipAddress ?? '';
const time = (m: Machine) => new Date(m.world.now).toISOString().slice(0, 19) + 'Z';
const write = (m: Machine, path: string, content: string): Machine => ({
  ...m,
  host: { ...m.host, fs: putNode(m.host.fs, path, { kind: 'file', content }) },
});
const ofType = <T extends SimEvent['type']>(r: Result, type: T) =>
  r.events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);

const ORPHANS = (names: string) =>
  `Found orphan containers (${names}) for this project. If you removed or renamed this service in your compose file, you can run this command with the --remove-orphans flag to clean it up.`;

describe('Compose project names', () => {
  it('two folders with the same base name are the same project: same network, same labels', () => {
    const m = sharedProject();
    const recos = container(m, 'lumen-recos-1');
    expect(recos?.config.labels['com.docker.compose.project']).toBe('lumen');
    expect(recos?.config.labels['com.docker.compose.project.working_dir']).toBe('/srv/build/lumen');
    expect(recos?.config.networks[0]?.name).toBe('lumen_default');
    expect(m.world.networks.map((n) => n.name)).toEqual(['lumen_default']);
  });

  it('-p beats COMPOSE_PROJECT_NAME, which beats name:, which beats the folder', () => {
    const base = createMachine(networksHost(), networksWorld(), {});
    const named = write(base, '/srv/build/lumen/compose.yaml', `name: lumen-dev\n${MONOREPO_YAML}`);
    const inBuild = at(named, '/srv/build/lumen');
    const first = given(inBuild, 'docker compose up -d');
    expect(container(first, 'lumen-dev-recos-1')).toBeDefined();
    const env = given(first, 'export COMPOSE_PROJECT_NAME=envname', 'docker compose up -d');
    expect(container(env, 'envname-recos-1')).toBeDefined();
    const flag = given(env, 'docker compose -p flagname up -d');
    expect(container(flag, 'flagname-recos-1')).toBeDefined();
    expect(flag.world.networks.map((n) => n.name).sort()).toEqual([
      'envname_default',
      'flagname_default',
      'lumen-dev_default',
    ]);
  });

  it('COMPOSE_PROJECT_NAME in the project .env names the project too', () => {
    const m = write(
      createMachine(networksHost(), networksWorld(), {}),
      '/srv/build/lumen/.env',
      'COMPOSE_PROJECT_NAME=fromdotenv\n',
    );
    const up = given(at(m, '/srv/build/lumen'), 'docker compose up -d');
    expect(container(up, 'fromdotenv-recos-1')).toBeDefined();
  });

  it("a folder's name is lowercased and stripped to [a-z0-9_-] with no leading - or _", () => {
    const m = write(
      createMachine(networksHost(), networksWorld(), {}),
      '/srv/_Mi App!/compose.yaml',
      MONOREPO_YAML,
    );
    const up = given(at(m, "'/srv/_Mi App!'"), 'docker compose up -d');
    expect(container(up, 'miapp-recos-1')).toBeDefined();
  });

  it('an invalid -p is refused', () => {
    const r = plain(
      createMachine(networksHost(), networksWorld(), {}),
      'docker compose -p Lumen ps',
    );
    expect(r.exitCode).toBe(1);
    expect(text(r, 'stderr')).toBe(
      'invalid project name "Lumen": must consist only of lowercase alphanumeric characters, hyphens, and underscores as well as start with a letter or number\n',
    );
  });

  it('adding name: equal to the folder name recreates nothing (act7-19)', () => {
    const m = write(sharedProject(), '/srv/lumen/compose.yaml', `name: lumen\n${PROD_YAML}`);
    const r = plain(m, 'docker compose up -d');
    expect(text(r)).toBe(
      `time="${time(m)}" level=warning msg="${ORPHANS('lumen-recos-1')}"\n` +
        ' Container lumen-db Running \n Container lumen-api Running \n Container lumen-worker Running \n',
    );
  });
});

describe('orphans', () => {
  it('up warns about the containers of the project that the file does not name, newest first, no brackets (act7-02)', () => {
    const m = at(sharedProject(), '/srv/build/lumen');
    const r = plain(m, 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      `time="${time(m)}" level=warning msg="${ORPHANS('lumen-api, lumen-worker, lumen-db')}"\n` +
        ' Container lumen-recos-1 Running \n',
    );
    expect(ofType(r, 'compose.orphans')).toEqual([
      {
        type: 'compose.orphans',
        project: 'lumen',
        containers: ['lumen-api', 'lumen-worker', 'lumen-db'],
        action: 'warned',
      },
    ]);
  });

  it('the first up of the second folder warns and creates its own container (act7-02)', () => {
    const base = createMachine(networksHost(), networksWorld(), {});
    const prod = given(base, 'docker compose up -d');
    const m = at(
      { ...prod, world: { ...prod.world, now: prod.world.now + 1000 } },
      '/srv/build/lumen',
    );
    const r = plain(m, 'docker compose up -d');
    expect(text(r)).toBe(
      `time="${time(m)}" level=warning msg="${ORPHANS('lumen-api, lumen-worker, lumen-db')}"\n` +
        ' Container lumen-recos-1 Creating \n Container lumen-recos-1 Created \n' +
        ' Container lumen-recos-1 Starting \n Container lumen-recos-1 Started \n',
    );
  });

  it('in a terminal the warning is logrus colored WARN[0000], before the progress frames (act7-03)', () => {
    const r = tty(at(sharedProject(), '/srv/build/lumen'), 'docker compose up -d');
    const out = text(r, 'stderr');
    expect(
      out.startsWith(
        `\x1b[33mWARN\x1b[0m[0000] ${ORPHANS('lumen-api, lumen-worker, lumen-db')} \n`,
      ),
    ).toBe(true);
    expect(out).toContain('[+] up 1/1');
  });

  it('compose ps lists orphans by default and --orphans=false hides them (act7-04/05)', () => {
    const m = sharedProject();
    const names = (r: Result) =>
      text(r)
        .split('\n')
        .slice(1, -1)
        .map((l) => l.split(/\s+/)[0]);
    const all = plain(m, 'docker compose ps');
    expect(names(all)).toEqual(['lumen-api', 'lumen-db', 'lumen-recos-1', 'lumen-worker']);
    expect(text(all)).toMatch(/lumen-recos-1 +alpine:3\.20 +"sleep 36000" +recos /);
    expect(ofType(all, 'compose.orphans')[0]?.action).toBe('listed');
    expect(names(plain(m, 'docker compose ps --orphans=false'))).toEqual([
      'lumen-api',
      'lumen-db',
      'lumen-worker',
    ]);
  });

  it('both folders of a shared project see the same list (act7-06)', () => {
    const m = sharedProject();
    const fromProd = text(plain(m, 'docker compose ps --format "{{.Name}}"'));
    const fromBuild = text(
      plain(at(m, '/srv/build/lumen'), 'docker compose ps --format "{{.Name}}"'),
    );
    expect(fromBuild).toBe(fromProd);
  });

  it('compose ls shows every config file of the project, comma-joined (act7-07/22)', () => {
    const m = sharedProject();
    const line =
      'lumen               running(4)          /srv/build/lumen/compose.yaml,/srv/lumen/compose.yaml\n';
    expect(text(plain(m, 'docker compose ls'))).toBe(
      'NAME                STATUS              CONFIG FILES\n' + line,
    );
    expect(text(plain(m, 'docker compose ls -a'))).toBe(
      'NAME                STATUS              CONFIG FILES\n' + line,
    );
  });

  it('up --remove-orphans stops and removes them before converging', () => {
    const r = plain(
      at(sharedProject(), '/srv/build/lumen'),
      'docker compose up -d --remove-orphans',
    );
    expect(text(r)).not.toContain('level=warning');
    for (const name of ['lumen-api', 'lumen-worker', 'lumen-db']) {
      expect(text(r)).toContain(` Container ${name} Stopping \n`);
      expect(text(r)).toContain(` Container ${name} Removed \n`);
      expect(container(r.machine, name)).toBeUndefined();
    }
    expect(container(r.machine, 'lumen-recos-1')?.state.status).toBe('running');
    expect(ofType(r, 'compose.orphans')[0]?.action).toBe('removed');
  });

  it('stop from one folder leaves the other folder containers running', () => {
    const r = plain(sharedProject(), 'docker compose stop');
    expect(container(r.machine, 'lumen-api')?.state.status).toBe('exited');
    expect(container(r.machine, 'lumen-recos-1')?.state.status).toBe('running');
  });
});

describe('down', () => {
  it('removes only the file services; a network still in use is a warning and exit 0 (act7-01)', () => {
    const r = plain(sharedProject(), 'docker compose down');
    expect(r.exitCode).toBe(0);
    const lines = text(r).split('\n');
    expect(lines.slice(-3)).toEqual([
      ' Network lumen_default Removing ',
      ' Network lumen_default Resource is still in use ',
      '',
    ]);
    expect(text(r)).toContain(' Container lumen-db Removed \n');
    expect(r.machine.world.containers.map((c) => c.name)).toEqual(['lumen-recos-1']);
    expect(r.machine.world.networks.map((n) => n.name)).toEqual(['lumen_default']);
  });

  it('again with nothing of its own left: only the network lines (act7-01)', () => {
    const once = given(sharedProject(), 'docker compose down');
    expect(text(plain(once, 'docker compose down'))).toBe(
      ' Network lumen_default Removing \n Network lumen_default Resource is still in use \n',
    );
  });

  it('a project with nothing prints nothing and exits 0, plain and in a terminal (act7-20/21)', () => {
    const m = at(
      write(sharedProject(), '/srv/build/lumen/compose.yaml', `name: lumen-dev\n${MONOREPO_YAML}`),
      '/srv/build/lumen',
    );
    for (const r of [plain(m, 'docker compose down'), tty(m, 'docker compose down')]) {
      expect(r.exitCode).toBe(0);
      expect(r.output).toEqual([]);
    }
  });

  it('down --remove-orphans takes the other folder containers and the network too', () => {
    const r = plain(sharedProject(), 'docker compose down --remove-orphans');
    expect(r.machine.world.containers).toEqual([]);
    expect(text(r)).toContain(' Network lumen_default Removed \n');
    expect(ofType(r, 'network.removed')).toEqual([
      { type: 'network.removed', name: 'lumen_default' },
    ]);
  });

  it('in a terminal the in-use network row is a warning, not a check', () => {
    const r = tty(sharedProject(), 'docker compose down');
    expect(text(r)).toContain('\x1b[33m!\x1b[0m Network lumen_default');
  });

  it('up -d <services> after a down creates them and their dependencies only (act7-16)', () => {
    const down = given(sharedProject(), 'docker compose down');
    const r = plain(down, 'docker compose up -d --wait api worker');
    expect(text(r).split('\n')[0]).toBe(
      `time="${time(down)}" level=warning msg="${ORPHANS('lumen-recos-1')}"`,
    );
    for (const name of ['lumen-db', 'lumen-api', 'lumen-worker'])
      expect(text(r)).toContain(` Container ${name} Created \n`);
  });
});

describe('adoption by labels', () => {
  it('a same-project, same-service container from another folder is recreated under the new name (act7-01, C7-05)', () => {
    const withRecos = `${PROD_YAML}  recos:\n    image: alpine:3.20\n    container_name: lumen-recos\n    command: sleep 36000\n`;
    const m = write(sharedProject(), '/srv/lumen/compose.yaml', withRecos);
    const r = plain(m, 'docker compose up -d recos');
    expect(text(r)).toBe(
      ' Container lumen-recos-1 Recreate \n Container lumen-recos-1 Recreated \n' +
        ' Container lumen-recos Starting \n Container lumen-recos Started \n',
    );
    const recos = container(r.machine, 'lumen-recos');
    expect(recos?.config.labels['com.docker.compose.project.working_dir']).toBe('/srv/lumen');
    expect(container(r.machine, 'lumen-recos-1')).toBeUndefined();
  });
});

describe('docker network', () => {
  it('ls lists the predefined networks and the project one, by name (act7-08)', () => {
    const m = sharedProject();
    const id = (name: string) => shortId(m.world.networks.find((n) => n.name === name)?.id ?? '');
    const out = text(plain(m, 'docker network ls'));
    const rows = out.split('\n');
    expect(rows[0]).toBe('NETWORK ID     NAME            DRIVER    SCOPE');
    expect(rows.slice(1, -1).map((r) => r.slice(15))).toEqual([
      'bridge          bridge    local',
      'host            host      local',
      'lumen_default   bridge    local',
      'none            null      local',
    ]);
    expect(rows[3]?.slice(0, 12)).toBe(id('lumen_default'));
  });

  it('inspect -f ranges over the endpoints with their address and prefix (act7-09)', () => {
    const m = sharedProject();
    const out = text(
      plain(
        m,
        'docker network inspect lumen_default --format "{{range .Containers}}{{.Name}} {{.IPv4Address}}{{println}}{{end}}"',
      ),
    );
    const lines = out.split('\n');
    expect(lines.slice(-2)).toEqual(['', '']);
    expect(lines.slice(0, -2).sort()).toEqual(
      ['lumen-api', 'lumen-db', 'lumen-recos-1', 'lumen-worker'].map((n) => `${n} ${ip(m, n)}/16`),
    );
  });

  it('addresses are the lowest free ones after the gateway, in start order', () => {
    const m = sharedProject();
    expect(ip(m, 'lumen-db')).toBe('172.18.0.2');
    expect(ip(m, 'lumen-recos-1')).toBe('172.18.0.5');
  });

  it('rm refuses a network with endpoints, listing every one, then exit status 1 (act7-10)', () => {
    const m = sharedProject();
    const r = plain(m, 'docker network rm lumen_default');
    expect(r.exitCode).toBe(1);
    const ep = (n: string) => {
      const c = container(m, n);
      return `name:"${n}" id:"${c ? shortId(endpointId(c)) : ''}"`;
    };
    expect(text(r, 'stderr')).toBe(
      `Error response from daemon: error while removing network: network lumen_default has active endpoints (${['lumen-db', 'lumen-api', 'lumen-worker', 'lumen-recos-1'].map(ep).join(', ')})\nexit status 1\n`,
    );
    expect(r.machine.world.networks).toHaveLength(1);
  });

  it('stopped containers are not endpoints: rm removes the network, and they cannot start without it (act7-net-11, -43)', () => {
    const stopped = given(
      sharedProject(),
      'docker stop lumen-api lumen-worker lumen-db lumen-recos-1',
    );
    const r = plain(stopped, 'docker network rm lumen_default');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe('lumen_default\n');
    expect(ofType(r, 'network.removed')).toHaveLength(1);
    const start = plain(r.machine, 'docker start lumen-db');
    expect(start.exitCode).toBe(1);
    expect(text(start, 'stderr')).toBe(
      'Error response from daemon: failed to set up container networking: could not find a network matching network mode lumen_default: network lumen_default not found\nfailed to start containers: lumen-db\n',
    );
  });

  it('predefined networks cannot be removed', () => {
    const r = plain(sharedProject(), 'docker network rm bridge');
    expect(text(r, 'stderr')).toBe(
      'Error response from daemon: bridge is a pre-defined network and cannot be removed\nexit status 1\n',
    );
  });

  it('inspect of a missing network fails', () => {
    const r = plain(sharedProject(), 'docker network inspect nada');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe('[]\nError response from daemon: network nada not found\n');
  });

  it('connect, disconnect, create and prune answer honestly', () => {
    for (const sub of ['connect', 'disconnect', 'create', 'prune']) {
      const r = plain(sharedProject(), `docker network ${sub} x y`);
      expect(r.exitCode).toBe(1);
      expect(text(r)).toMatch(/^simulador: /);
    }
  });
});

describe('name resolution from inside containers', () => {
  it('getent hosts: musl format, service and container names on the Compose network (act7-11)', () => {
    const m = sharedProject();
    const r = plain(m, 'docker exec lumen-api getent hosts lumen-recos-1 recos db');
    const recos = ip(m, 'lumen-recos-1');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      `${recos.padEnd(16)}  lumen-recos-1  lumen-recos-1\n${recos.padEnd(16)}  recos  recos\n${ip(m, 'lumen-db').padEnd(16)}  db  db\n`,
    );
    const lookups = ofType(r, 'dns.lookup');
    expect(lookups[1]).toEqual({
      type: 'dns.lookup',
      from: 'lumen-api',
      name: 'recos',
      network: 'lumen_default',
      ok: true,
      to: 'lumen-recos-1',
      ip: recos,
    });
  });

  it('getent hosts of a name nobody has prints nothing and exits 2 (act7-12)', () => {
    const r = plain(sharedProject(), 'docker exec lumen-api getent hosts nada db');
    expect(r.exitCode).toBe(2);
    expect(r.output).toEqual([]);
  });

  it('nslookup on the Compose network: the embedded DNS answers (act7-13)', () => {
    const m = sharedProject();
    const r = plain(m, 'docker run --rm --network lumen_default alpine:3.20 nslookup recos');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      `Server:\t\t127.0.0.11\nAddress:\t127.0.0.11:53\n\nNon-authoritative answer:\n\nNon-authoritative answer:\nName:\trecos\nAddress: ${ip(m, 'lumen-recos-1')}\n\n`,
    );
  });

  it('the default bridge has no embedded DNS: the host resolver says NXDOMAIN (act7-14)', () => {
    const r = plain(sharedProject(), 'docker run --rm alpine:3.20 nslookup recos');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      "Server:\t\t192.168.65.7\nAddress:\t192.168.65.7:53\n\n** server can't find recos: NXDOMAIN\n\n** server can't find recos: NXDOMAIN\n\n",
    );
    expect(ofType(r, 'dns.lookup')[0]).toMatchObject({ network: 'bridge', ok: false });
  });

  it("without the host's resolvers in the world, the bridge uses Docker's fallback", () => {
    const m = sharedProject();
    const world = { ...m.world, host: { names: [], memory: 1, cpus: 1, swap: 0 } };
    const r = plain({ ...m, world }, 'docker run --rm alpine:3.20 nslookup recos');
    expect(text(r).split('\n')[0]).toBe('Server:\t\t8.8.8.8');
  });

  it('a container on the bridge cannot resolve a Compose service with getent', () => {
    const r = plain(sharedProject(), 'docker run --rm alpine:3.20 getent hosts recos');
    expect(r.exitCode).toBe(2);
  });

  it('wget to localhost is the container itself: refused (act7-15)', () => {
    const r = plain(sharedProject(), 'docker exec lumen-api wget -qO- http://localhost:4000/');
    expect(r.exitCode).toBe(1);
    expect(text(r, 'stderr')).toBe("wget: can't connect to remote host: Connection refused\n");
  });

  it('wget of a name that does not resolve is a bad address', () => {
    const r = plain(sharedProject(), 'docker exec lumen-api wget -qO- nada:4000/health');
    expect(text(r, 'stderr')).toBe("wget: bad address 'nada:4000'\n");
    expect(r.exitCode).toBe(1);
  });

  it('wget without -qO- and names of the internet answer honestly', () => {
    const m = sharedProject();
    expect(text(plain(m, 'docker exec lumen-api wget http://recos:4000/'))).toMatch(/^simulador: /);
    expect(text(plain(m, 'docker exec lumen-api getent hosts example.com'))).toMatch(
      /^simulador: /,
    );
  });

  it('curl in a container uses the current curl wording for a refused port', () => {
    // lumen-api's image, with curl added.
    const shared = sharedProject();
    const m = {
      ...shared,
      world: {
        ...shared.world,
        containers: shared.world.containers.map((c) =>
          c.name === 'lumen-api' ? { ...c, imageId: toolsImage.id } : c,
        ),
      },
    };
    const r = plain(m, 'docker exec lumen-api curl localhost:4000/health');
    expect(r.exitCode).toBe(7);
    expect(text(r, 'stderr')).toBe(
      'curl: (7) Failed to connect to localhost:4000 after 0 ms: Could not connect to server\n',
    );
    const named = plain(m, 'docker exec lumen-api curl -s recos:4000/');
    expect(named.exitCode).toBe(7);
    expect(ofType(named, 'dns.lookup')[0]).toMatchObject({ name: 'recos', ok: true });
  });

  it('docker run --network with a missing network fails at creation', () => {
    const r = plain(sharedProject(), 'docker run --rm --network nada alpine:3.20 nslookup recos');
    expect(r.exitCode).toBe(125);
    expect(text(r, 'stderr')).toBe(
      "docker: Error response from daemon: network nada not found\n\nRun 'docker run --help' for more information\n",
    );
  });
});

describe('missing containers (act7-17/18)', () => {
  it('start of a missing container: the daemon line, then failed to start containers', () => {
    const r = plain(sharedProject(), 'docker start lumen-web');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe(
      'Error response from daemon: No such container: lumen-web\nfailed to start containers: lumen-web\n',
    );
  });

  it('restart of a missing container: only the daemon line', () => {
    const r = plain(sharedProject(), 'docker restart lumen-web');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toBe('Error response from daemon: No such container: lumen-web\n');
  });
});

describe('the alpine image', () => {
  it('is pulled from the registry when it is not local', () => {
    const m = sharedProject();
    const world = {
      ...m.world,
      images: m.world.images.filter((i) => !i.tags.includes('alpine:3.20')),
    };
    const r = plain({ ...m, world }, 'docker pull alpine:3.20');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toContain('3.20: Pulling from library/alpine');
    expect(r.machine.world.images.some((i) => i.tags.includes('alpine:3.20'))).toBe(true);
  });
});
