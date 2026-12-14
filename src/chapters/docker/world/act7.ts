/**
 * Initial state of Act 7: prod-01 and staging-01 on Monday 15 December at 09:40. Source of truth:
 * chapters/docker/script.md, section 10, "The Act 7 snapshot".
 *
 * prod-01 goes on from Act 6's canonical end (section 9, "End-of-act state": the 09:41 backup in
 * `/srv/backups`), then Friday afternoon: Nico's two commits, the pull, his builds (two without a
 * tag, then `lumen-api:7b3e5a0` and `lumen-recos:7b3e5a0`), `lumen-recos:dev` and his `up -d` from
 * the monorepo's root (project `lumen` too, so its container joins prod's network); Lucía's
 * `RECOS_URL` line at 17:10; Monday's `API_TAG=7b3e5a0` and Nico's `down && up -d --wait api
 * worker`. Everything runs on the simulator, so every value the script lists comes from its rules.
 *
 * staging-01 is Act 6's challenge end: Caro's 12 orders backed up, Nico's wipe, the restore.
 */
import {
  COMPOSE_VERSION,
  advance,
  hexId,
  run,
  withMysql,
  withRedis,
  type DockerWorld,
  type Machine,
  type Network,
} from '../../../simulators/docker';
import { putNode, type ShellState } from '../../../simulators/shell';
import type { RemoteHost } from '../../../simulators/ssh';
import { pushCommit } from '../../../simulators/git';
import { EMAIL_QUEUE, emailItem } from '../apps/lumen';
import { orderNumber } from '../apps/traffic';
import { at } from './base';
import { API_DIR, CLONE, RECOS_COMMITS, REMOTE, fullSha, RECOS_SHORT } from './clone';
import { readFile } from './effects';
import { registerServerFiles } from './files';
import {
  STAGING_01,
  act6Prod,
  act6Staging,
  applyStagingEffect,
  flatten,
  registerStaging,
} from './act6';

/** Monday 15 December, 09:40:00. */
export const ACT7_START = at(15, 9, 40);

/** Friday after Act 6 (section 9's end and section 10's "Friday afternoon"). */
export const FRIDAY = {
  /** Act 6's backup, "taken at 09:41". */
  backup: at(12, 9, 41),
  // script gap: when Act 6's challenge happened on staging-01 is not given; mid-morning.
  caroOrders: at(12, 10, 20),
  stagingDump: at(12, 10, 22),
  nicoWipe: at(12, 10, 23),
  stagingRestore: at(12, 10, 24, 30),
  // script gap: when each commit reached the remote is not given; a minute after its date.
  pushRecos: at(12, 15, 53, 10),
  pushV21: at(12, 16, 19, 44),
  pull: at(12, 16, 30),
  // script gap: the two untagged builds are "before the real build"; their times are not given.
  untagged: [at(12, 16, 30, 20), at(12, 16, 30, 40)],
  buildApi: at(12, 16, 31),
  buildRecos: at(12, 16, 32),
  recosUp: at(12, 16, 40),
  luciaEdit: at(12, 17, 10),
};

/** Monday morning before the act (section 10). */
export const MONDAY = {
  envEdit: at(15, 9, 30, 12),
  deploy: at(15, 9, 36, 5),
};

/** Redis's queue when everything went down: 4 order emails still waiting (Act 7's close). */
export const QUEUED_AT_DOWN = 4;

const STAGING_DUMP =
  'docker exec lumen-db sh -c \'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen\' > /srv/backups/staging.sql';
const STAGING_RESTORE =
  'docker exec -i lumen-db sh -c \'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"\' < /srv/backups/staging.sql';
const PROD_DUMP =
  'docker exec lumen-db sh -c \'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen\' > /srv/backups/lumen-2025-12-12.sql';

const to = (m: Machine, t: number): Machine =>
  t > m.world.now ? advance(m, t - m.world.now).machine : m;

/** A line run in the server's shell without a terminal. */
const sh = (m: Machine, line: string): Machine => run(m, line, {}, { tty: false }).machine;

/** A file of the server edited at `mtime`. */
function editFile(m: Machine, path: string, edit: (c: string) => string, mtime: number): Machine {
  const content = readFile(m.host.fs, path);
  if (content === undefined) throw new Error(`no ${path} to edit`);
  const fs = putNode(m.host.fs, path, { kind: 'file', content: edit(content), mtime });
  // putNode keeps the node's owner and mode when it exists.
  return { ...m, host: { ...m.host, fs } };
}

/**
 * The labels Compose stamps on an image it builds for a service (D208; Compose's
 * `getImageBuildLabels`): project, service and version. Nothing about the folder: those labels
 * are the container's. The simulator's `docker build` takes no `--label`, so the world sets them.
 */
function withComposeBuildLabels(
  m: Machine,
  ref: string,
  project: string,
  service: string,
): Machine {
  const labels = {
    'com.docker.compose.project': project,
    'com.docker.compose.service': service,
    'com.docker.compose.version': COMPOSE_VERSION,
  };
  const images = m.world.images.map((i) =>
    i.tags.includes(ref)
      ? { ...i, config: { ...i.config, labels: { ...i.config.labels, ...labels } } }
      : i,
  );
  if (!images.some((i) => i.tags.includes(ref))) throw new Error(`no ${ref} to label`);
  return { ...m, world: { ...m.world, images } };
}

const setVar = (content: string, key: string, value: string) =>
  content.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${value}`);

/** Lucía's Friday line in `api`'s `environment:`, copied from Nico's `.env.example`. */
export const LOCALHOST_RECOS = '      RECOS_URL: http://localhost:4000\n';
export const addLocalhostRecos = (compose: string): string =>
  compose.replace('      PAYMENT_API_KEY: ${PAYMENT_API_KEY}\n', (m) => `${m}${LOCALHOST_RECOS}`);

const fresh = (shell: ShellState): ShellState => ({
  ...shell,
  cwd: shell.home,
  history: [],
  umask: '002',
  env: { ...shell.env, PWD: shell.home },
});

// --- The networks (C7-08: IDs are world data) ---------------------------------------------------

/** A 64-hex ID that starts with the 12 the script gives. */
const networkId = (short: string, seed: string) => short + hexId(seed).slice(12);

// script gap: the predefined networks' `Created` (the daemon's start) is not given: the morning
// prod-01 was set up, before the project's network.
const DAEMON_START = Date.UTC(2025, 2, 4, 13, 58, 41, 206);

const PREDEFINED: Network[] = [
  {
    id: networkId('3c1f0e8a9b2d', 'network/bridge'),
    name: 'bridge',
    driver: 'bridge',
    created: DAEMON_START,
    subnet: '172.17.0.0/16',
    gateway: '172.17.0.1',
    labels: {},
  },
  {
    id: networkId('9e7d41c0a5f3', 'network/host'),
    name: 'host',
    driver: 'host',
    created: DAEMON_START,
    subnet: '',
    gateway: '',
    labels: {},
  },
  {
    id: networkId('0f4e6a9c2b81', 'network/none'),
    name: 'none',
    driver: 'null',
    created: DAEMON_START,
    subnet: '',
    gateway: '',
    labels: {},
  },
];

/** `lumen_default`'s ID and its `Created`, `2025-03-04T14:22:08…Z` (section 10). */
const LUMEN_NETWORK = {
  id: networkId('5b2a8c3e1d70', 'network/lumen_default'),
  created: Date.UTC(2025, 2, 4, 14, 22, 8, 537),
};

// script gap: prod-01's resolver (the `Server:` of `nslookup` on the default bridge) is not given.
// A cloud provider's private resolver, as systemd-resolved hands it to Docker.
export const PROD01_NAMESERVERS = ['10.0.0.2'];

function withNetworks(world: DockerWorld): DockerWorld {
  const networks = world.networks.map((n) =>
    n.name === 'lumen_default' ? { ...n, ...LUMEN_NETWORK } : n,
  );
  if (!networks.some((n) => n.name === 'lumen_default')) {
    throw new Error('lumen_default is missing from the world');
  }
  return {
    ...world,
    networks: [
      ...PREDEFINED,
      ...networks.filter((n) => !PREDEFINED.some((p) => p.name === n.name)),
    ],
    ...(world.host ? { host: { ...world.host, nameservers: PROD01_NAMESERVERS } } : {}),
  };
}

// --- prod-01 -------------------------------------------------------------------------------------

/** Redis's queue holds exactly `n` order emails (the store's latest ones). */
function queueOf(world: DockerWorld, n: number): DockerWorld {
  return withRedis(world, 'lumen-redis', (c) => {
    const have = c.llen(EMAIL_QUEUE);
    if (have > n) c.lpop(EMAIL_QUEUE, have - n);
    for (let i = have; i < n; i++) c.rpush(EMAIL_QUEUE, emailItem(orderNumber(world.now) - n + i));
  });
}

function prodMachine(): Machine {
  // Act 6's canonical end: the 09:41 backup.
  let m = to(act6Prod(), FRIDAY.backup);
  m = sh(m, PROD_DUMP);

  // Friday afternoon: Nico's commits reach the remote; he pulls, builds and tries recos.
  const git = m.world.git;
  if (!git) throw new Error('no git world');
  m = {
    ...m,
    world: {
      ...m.world,
      git: {
        ...git,
        commits: { ...git.commits, ...Object.fromEntries(RECOS_COMMITS.map((c) => [c.sha, c])) },
      },
    },
  };
  const push = (machine: Machine, short: string): Machine => {
    const g = machine.world.git;
    return g
      ? { ...machine, world: { ...machine.world, git: pushCommit(g, REMOTE, fullSha(short)) } }
      : machine;
  };
  m = push(to(m, FRIDAY.pushRecos), RECOS_SHORT.recos);
  m = push(to(m, FRIDAY.pushV21), RECOS_SHORT.v21);
  m = sh(to(m, FRIDAY.pull), `cd ${CLONE}`);
  m = sh(m, 'git pull');
  // script gap: the two tries were `docker build -f api/Dockerfile .` from the root, but with the
  // root as context the Dockerfile's `COPY package.json …` finds nothing. Built here from `api/`
  // without `-t`: what matters, two untagged `lumen-api` images, is the same.
  m = sh(m, `cd ${API_DIR}`);
  for (const t of FRIDAY.untagged) m = sh(to(m, t), 'docker build .');
  m = sh(to(m, FRIDAY.buildApi), 'docker build -t lumen-api:7b3e5a0 .');
  m = sh(to(m, FRIDAY.buildRecos), `cd ${CLONE}/recos`);
  m = sh(m, 'docker build -t lumen-recos:7b3e5a0 .');
  // `docker compose up -d --build recos` from the root (the simulator builds the image first,
  // with the labels Compose gives it, then the same `up`).
  m = sh(to(m, FRIDAY.recosUp), 'docker build -t lumen-recos:dev .');
  m = withComposeBuildLabels(m, 'lumen-recos:dev', 'lumen', 'recos');
  m = sh(m, `cd ${CLONE}`);
  m = sh(m, 'docker compose up -d recos');

  // 17:10: Lucía's line, not applied.
  m = editFile(m, '/srv/lumen/compose.yaml', addLocalhostRecos, FRIDAY.luciaEdit);

  // Monday: the tag, then Nico's deploy.
  m = to(m, MONDAY.envEdit);
  m = editFile(m, '/srv/lumen/.env', (c) => setVar(c, 'API_TAG', RECOS_SHORT.v21), MONDAY.envEdit);
  m = to(m, MONDAY.deploy - 1_000);
  m = { ...m, world: queueOf(m.world, QUEUED_AT_DOWN) };
  m = sh(to(m, MONDAY.deploy), 'cd /srv/lumen');
  m = sh(m, 'docker compose down && docker compose up -d --wait api worker');
  m = to(m, ACT7_START);
  return { ...m, world: withNetworks(m.world), host: fresh(m.host) };
}

let prodCache: Machine | undefined;
/** Built once: it runs Friday and Monday morning on the simulator. */
export const act7Prod = (): Machine => (prodCache ??= prodMachine());

/** Act 7's snapshot of prod-01. */
export const act7World = (): DockerWorld => act7Prod().world;

registerServerFiles('act7', () => flatten(act7Prod().host.fs));

// --- staging-01 ----------------------------------------------------------------------------------

/** Act 6's challenge, canonically: Caro's orders, the backup, Nico's wipe and the restore. */
function stagingMachine(): Machine {
  let m = to(act6Staging(), FRIDAY.caroOrders);
  m = applyStagingEffect(m, 'staging.caro-orders');
  m = sh(to(m, FRIDAY.stagingDump), 'cd /srv/lumen');
  m = sh(m, STAGING_DUMP);
  m = applyStagingEffect(to(m, FRIDAY.nicoWipe), 'staging.nico-wipe');
  m = sh(to(m, FRIDAY.stagingRestore), STAGING_RESTORE);
  m = to(m, ACT7_START);
  if (m.world.mysql?.lumen_dbdata?.databases.lumen?.orders?.rows !== 12) {
    // The restore ran before MySQL was ready: the canonical end has Caro's 12 orders.
    m = {
      ...m,
      world: withMysql(m.world, 'lumen-db', (c) => void c.insert('lumen', 'orders', 12)),
    };
  }
  return { ...m, host: fresh(m.host) };
}

let stagingCache: Machine | undefined;
export const act7Staging = (): Machine => (stagingCache ??= stagingMachine());

// script gap: the last login on staging-01 before the user's is not given: Nico's, for Friday's
// wipe (after the user's own session of Act 6's challenge), from his address on the VPN.
export const STAGING7_LAST_LOGIN = { time: at(12, 10, 22, 48), from: '10.8.0.31' };

/** staging-01 as the notebook reaches it in Act 7 (Act 6's conventions: two hosts). */
export const staging7Host = (): RemoteHost => ({
  server: STAGING_01,
  machine: act7Staging(),
  lastLogin: STAGING7_LAST_LOGIN,
});

registerStaging('act7', staging7Host);
