/**
 * Initial state of Act 6: prod-01 and staging-01 on Friday 12 December at 09:30. Source of truth:
 * chapters/docker/script.md, section 9, "The Act 6 snapshot".
 *
 * prod-01 goes on from Act 5's canonical end (section 6, "End-of-act state"): the push and the
 * pull of `d2f6b18`, its build at 15:06:31 and the deploy of `api worker`; then Thursday night's
 * rotation (Lucía's `ALTER USER`, told, applied to MySQL's data; the new `DB_PASSWORD` in `.env`
 * at 22:41; a plain `up -d` at 22:41:30 that recreates the four services that use it).
 *
 * staging-01 is a second machine with the same images: Nico's `up -d` on Thursday at 16:20 (MySQL
 * initializes the new volume and runs the seed), Caro's 30 test orders in the afternoon, and this
 * morning's `down -v` at 08:50:40 and `up -d` at 08:51:02. Both are built by running the
 * simulator, so every value the script lists comes from its own rules.
 */
import {
  DEFAULT_HOST,
  advance,
  createMachine,
  run,
  withMysql,
  type DockerWorld,
  type Host,
  type Machine,
} from '../../../simulators/docker';
import {
  createFS,
  createShell,
  nodeAt,
  putNode,
  walk,
  type NodeMeta,
  type ShellState,
  type VirtualFS,
} from '../../../simulators/shell';
import type { RemoteHost, SshServer } from '../../../simulators/ssh';
import { lumenBuildHooks } from '../apps/build';
import { stagingBehaviors } from '../apps/lumen';
import { at } from './base';
import { API_DIR } from './clone';
import { ACT6_START, ORDERS_AT_ACT6, setOrders } from './database';
import { applyEffect, applyWorldEffect, readFile } from './effects';
import { apiTagCompose, composeYaml, raiseWorkerMemory, registerServerFiles } from './files';
import { act5Built } from './act4';

export { ACT6_START };

/** The new password of MySQL's `lumen` user since Thursday night (section 9, D128). */
export const ROTATED_DB_PASSWORD = 'demo-db-lumen-7c1f';

/** Act 5's canonical end (section 6): times of the challenge's pull, build and deploy. */
const ACT5_END = {
  // script gap: the pull is not timed; a minute before the build.
  pull: at(11, 15, 5, 30),
  build: at(11, 15, 6, 31),
  // script gap: Lucía's `API_TAG` edit is not timed; just before the deploy.
  envEdit: at(11, 15, 8, 40),
  // `Up 21 minutes` at 15:30.
  deploy: at(11, 15, 9, 0),
};

/** Thursday night (section 9, "Thursday night on prod-01"). */
const NIGHT = {
  alterUser: at(11, 22, 40),
  envEdit: at(11, 22, 41),
  up: at(11, 22, 41, 30),
};

/** staging-01's story (section 9, "What happened on staging-01"). */
export const STAGING = {
  // script gap: when Nico wrote `compose.yaml` and `.env` on staging-01 is not given; a few
  // minutes before his `up -d`.
  files: at(11, 16, 18),
  seed: at(11, 16, 12),
  up: at(11, 16, 20),
  ordersFrom: at(11, 16, 40),
  ordersTo: at(11, 18, 10),
  orders: 30,
  down: at(12, 8, 50, 40),
  upAgain: at(12, 8, 51, 2),
};

/** `/srv/backups`: Lucía made it the day prod went up (section 9), on both servers. */
export const BACKUPS_DIR = '/srv/backups';
const BACKUPS_MTIME = Date.UTC(2025, 2, 4, 14, 30);

const to = (m: Machine, t: number): Machine =>
  t > m.world.now ? advance(m, t - m.world.now).machine : m;

/** A line run in the server's shell without a terminal. */
const sh = (m: Machine, line: string): Machine => run(m, line, {}, { tty: false }).machine;

/** A file of the server edited at the machine's time (or at `mtime`). */
function editFile(m: Machine, path: string, edit: (c: string) => string, mtime?: number): Machine {
  const content = readFile(m.host.fs, path);
  if (content === undefined) throw new Error(`no ${path} to edit`);
  const node = walkNode(m.host.fs, path);
  const fs = putNode(m.host.fs, path, {
    ...(node ?? {}),
    kind: 'file',
    content: edit(content),
    mtime: mtime ?? m.world.now,
  });
  return { ...m, host: { ...m.host, fs } };
}

function walkNode(fs: VirtualFS, path: string) {
  const node = nodeAt(fs, path);
  return node?.kind === 'file' ? node : undefined;
}

const setVar = (content: string, key: string, value: string) =>
  content.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${value}`);

/** Ubuntu's default for a user with its own group: new files are `-rw-rw-r--` (section 9). */
const ubuntu = (shell: ShellState): ShellState => ({ ...shell, umask: '002' });

// --- prod-01 -------------------------------------------------------------------------------------

/** MySQL's `lumen` user gets the new password inside the database (told, D128). */
function alterUser(world: DockerWorld, password: string): DockerWorld {
  const data = world.mysql?.lumen_dbdata;
  if (!data) throw new Error('no MySQL data in lumen_dbdata');
  const lumen = data.users.lumen;
  if (!lumen) throw new Error('no lumen user');
  return {
    ...world,
    mysql: {
      ...world.mysql,
      lumen_dbdata: { ...data, users: { ...data.users, lumen: { ...lumen, password } } },
    },
  };
}

/** Act 5's canonical end: Nico's push of the lockfile fix, the pull, the build and the deploy. */
function act5EndMachine(): Machine {
  let m = act5Built();
  m = { ...m, world: applyWorldEffect(m.world, 'git.push-d2f6b18') };
  m = to(m, ACT5_END.pull);
  m = sh(m, `cd ${API_DIR}`);
  m = sh(m, 'git pull');
  m = sh(to(m, ACT5_END.build), 'docker build -t lumen-api:d2f6b18 .');
  m = to(m, ACT5_END.envEdit);
  m = { ...m, host: { ...m.host, fs: applyEffect(m.host.fs, 'env.api-tag-d2f6b18', m.world.now) } };
  m = sh(to(m, ACT5_END.deploy), 'cd /srv/lumen');
  return sh(m, 'docker compose up -d api worker');
}

let act5EndCache: Machine | undefined;
const act5End = (): Machine => (act5EndCache ??= act5EndMachine());

/** The Playground after Act 5 (section 6, D126): Thursday 15:30, before the night. */
export const PLAYGROUND5_START = at(11, 15, 30);
export const PLAYGROUND5_ID = 'playground-act5';

function playground5Machine(): Machine {
  const m = to(act5End(), PLAYGROUND5_START);
  const host = ubuntu({ ...m.host, cwd: m.host.home, history: [] });
  return { ...m, host: { ...host, env: { ...host.env, PWD: host.home } } };
}

let playground5Cache: Machine | undefined;
const playground5 = (): Machine => (playground5Cache ??= playground5Machine());
export const playground5World = (): DockerWorld => playground5().world;
registerServerFiles(PLAYGROUND5_ID, () => flatten(playground5().host.fs));

function prodMachine(): Machine {
  let m = act5End();
  // Thursday night: the rotation.
  m = to(m, NIGHT.alterUser);
  m = { ...m, world: alterUser(m.world, ROTATED_DB_PASSWORD) };
  m = editFile(
    to(m, NIGHT.envEdit),
    '/srv/lumen/.env',
    (c) => setVar(c, 'DB_PASSWORD', ROTATED_DB_PASSWORD),
    NIGHT.envEdit,
  );
  m = sh(to(m, NIGHT.up), 'docker compose up -d');
  m = to(m, ACT6_START);
  // The store's deterministic orders since Lumen went up give another count: the snapshot sets
  // the script's (only counts are ever shown).
  m = { ...m, world: setOrders(m.world, 'lumen_dbdata', ORDERS_AT_ACT6) };
  // The day's login shell: home, no history of the night's commands, Ubuntu's umask.
  const fs = putNode(m.host.fs, BACKUPS_DIR, {
    kind: 'dir',
    children: {},
    owner: 'dev',
    group: 'dev',
    mode: '755',
    mtime: BACKUPS_MTIME,
  });
  const host = ubuntu({ ...m.host, fs, cwd: m.host.home, history: [] });
  return { ...m, host: { ...host, env: { ...host.env, PWD: host.home } } };
}

let prodCache: Machine | undefined;
/** Built once: it runs Thursday afternoon and night on the simulator. */
export const act6Prod = (): Machine => (prodCache ??= prodMachine());

/** Act 6's snapshot of prod-01. */
export const act6World = (): DockerWorld => act6Prod().world;

// --- staging-01 ----------------------------------------------------------------------------------

export const STAGING_HOSTNAME = 'staging-01.lumen.example';

/** staging-01: another Ubuntu server like prod-01 (section 9, D129). */
export const STAGING01_HOST: Host = {
  ...DEFAULT_HOST,
  names: ['staging-01', STAGING_HOSTNAME],
};

export const STAGING_01: SshServer = {
  hostname: STAGING_HOSTNAME,
  users: ['dev'],
  welcome: 'Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-49-generic x86_64)\n\n',
};

// script gap: the last login on staging-01 before the user's is not given: Nico's, this morning,
// a few seconds before his `down -v`, from his address on the VPN (also a gap).
export const STAGING_LAST_LOGIN = { time: at(12, 8, 50, 22), from: '10.8.0.31' };

/** prod's `compose.yaml` (Act 5's end) with Nico's line under `db` (section 9, D130). */
export const stagingCompose = apiTagCompose(raiseWorkerMemory(composeYaml)).replace(
  '      - dbdata:/var/lib/mysql\n',
  '      - dbdata:/var/lib/mysql\n      - ./seed:/docker-entrypoint-initdb.d:ro\n',
);

export const stagingEnv = `# Configuración de STAGING de Lumen.
DB_PASSWORD=demo-db-staging
DB_ROOT_PASSWORD=demo-root-staging
PAYMENT_API_KEY=demo-pay-sandbox-5d2e
SMTP_PASSWORD=demo-smtp-staging
API_TAG=d2f6b18
`;

export const SEED_PATH = '/srv/lumen/seed/01-catalogo.sql';
/** `ls -l seed`: 41237 bytes (section 9). The content below is a shorter stand-in. */
export const SEED_SIZE = 41237;
export const SEED_PRODUCTS = 48;

// script gap: the seed's schema is "the migrations' current version", not given. Plausible
// columns for an online store; the test products are numbered, with no invented brands.
const SCHEMA = `CREATE TABLE IF NOT EXISTS \`customers\` (
  \`id\` int NOT NULL AUTO_INCREMENT,
  \`email\` varchar(255) NOT NULL,
  \`name\` varchar(120) NOT NULL,
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`email\` (\`email\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS \`orders\` (
  \`id\` int NOT NULL AUTO_INCREMENT,
  \`customer_id\` int NOT NULL,
  \`total\` decimal(10,2) NOT NULL,
  \`coupon\` varchar(40) DEFAULT NULL,
  \`status\` varchar(20) NOT NULL DEFAULT 'paid',
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`customer_id\` (\`customer_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS \`products\` (
  \`id\` int NOT NULL AUTO_INCREMENT,
  \`sku\` varchar(32) NOT NULL,
  \`name\` varchar(160) NOT NULL,
  \`price\` decimal(10,2) NOT NULL,
  \`stock\` int NOT NULL DEFAULT '0',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`sku\` (\`sku\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
`;

const product = (n: number) => {
  const nn = String(n).padStart(2, '0');
  const price = (1500 + ((n * 737) % 4200)).toFixed(2);
  return `(${n},'TEST-${nn}','Producto de prueba ${nn}',${price},${20 + ((n * 13) % 80)})`;
};

export const seedSql = `-- Catálogo de prueba para staging (Nico)

${SCHEMA}
INSERT INTO \`products\` VALUES ${Array.from({ length: SEED_PRODUCTS }, (_, i) => product(i + 1)).join(',')};
`;

const dev = (mode: string, mtime: number): NodeMeta => ({
  owner: 'dev',
  group: 'dev',
  mode,
  mtime,
});

function stagingDisk(): VirtualFS {
  const fs = createFS(
    {
      '/srv/lumen/compose.yaml': stagingCompose,
      '/srv/lumen/.env': stagingEnv,
      [SEED_PATH]: seedSql,
      '/home/dev/.bashrc': '# ~/.bashrc\nexport EDITOR=nano\n',
      '/etc/hostname': 'staging-01\n',
    },
    ['/tmp', '/var/log', BACKUPS_DIR],
    {
      '/home/dev': { owner: 'dev', group: 'dev', mode: '755' },
      '/home/dev/.bashrc': { owner: 'dev', group: 'dev', mode: '644' },
      '/srv/lumen': dev('755', STAGING.files),
      '/srv/lumen/compose.yaml': dev('644', STAGING.files),
      '/srv/lumen/.env': dev('600', STAGING.files),
      '/srv/lumen/seed': dev('755', STAGING.seed),
      [SEED_PATH]: dev('644', STAGING.seed),
      [BACKUPS_DIR]: dev('755', BACKUPS_MTIME),
      '/tmp': { mode: '1777' },
    },
  );
  const seed = walkNode(fs, SEED_PATH);
  if (!seed) throw new Error('no seed');
  return putNode(fs, SEED_PATH, { ...seed, size: SEED_SIZE });
}

/** The app images Nico moved with `docker save | ssh … docker load`, and the two public ones. */
const STAGING_IMAGES = ['lumen-api:d2f6b18', 'lumen-web:4f2a91c', 'mysql:8.0', 'redis:7.2'];

function stagingMachine(): Machine {
  const prod = act6Prod().world;
  const world: DockerWorld = {
    now: STAGING.up,
    images: prod.images
      .filter((i) => i.tags.some((t) => STAGING_IMAGES.includes(t)))
      .map((i) => ({ ...i, tags: i.tags.filter((t) => STAGING_IMAGES.includes(t)) })),
    containers: [],
    networks: [],
    volumes: [],
    host: STAGING01_HOST,
  };
  const host = ubuntu(
    createShell({ user: 'dev', host: 'staging-01', home: '/home/dev', fs: stagingDisk() }),
  );
  let m = createMachine(host, world, stagingBehaviors, lumenBuildHooks);
  // Thursday: Nico's set-up, then Caro's team's test orders.
  m = sh(m, 'cd /srv/lumen');
  m = sh(m, 'docker compose up -d');
  const every = (STAGING.ordersTo - STAGING.ordersFrom) / (STAGING.orders - 1);
  for (let i = 0; i < STAGING.orders; i++) {
    m = to(m, STAGING.ordersFrom + Math.round(i * every));
    m = { ...m, world: withMysql(m.world, 'lumen-db', (c) => void c.insert('lumen', 'orders')) };
  }
  // Friday morning: Nico's wipe.
  m = sh(to(m, STAGING.down), 'docker compose down -v');
  m = sh(to(m, STAGING.upAgain), 'docker compose up -d');
  m = to(m, ACT6_START);
  const fresh = ubuntu({ ...m.host, cwd: m.host.home, history: [] });
  return { ...m, host: { ...fresh, env: { ...fresh.env, PWD: fresh.home } } };
}

let stagingCache: Machine | undefined;
export const act6Staging = (): Machine => (stagingCache ??= stagingMachine());

/** staging-01 as the notebook reaches it in Act 6. */
export const stagingHost = (): RemoteHost => ({
  server: STAGING_01,
  machine: act6Staging(),
  lastLogin: STAGING_LAST_LOGIN,
});

// --- staging-01's world effects (the challenge) --------------------------------------------------

/** Caro's reload: 12 test orders (challenge's start). */
export const CARO_RELOAD = 12;

export const STAGING_EFFECTS = ['staging.caro-orders', 'staging.nico-wipe'];

export const isStagingEffect = (effect: string): boolean => STAGING_EFFECTS.includes(effect);

/**
 * A story effect on staging-01's machine: Caro's team's orders, or Nico's wipe (the same
 * `down -v` and `up -d` as this morning, from his own session: the user's shell is not touched).
 */
export function applyStagingEffect(m: Machine, effect: string): Machine {
  if (effect === 'staging.caro-orders') {
    const db = m.world.containers.find((c) => c.name === 'lumen-db');
    if (!db) return m;
    return {
      ...m,
      world: withMysql(m.world, 'lumen-db', (c) => void c.insert('lumen', 'orders', CARO_RELOAD)),
    };
  }
  if (effect === 'staging.nico-wipe') {
    let nico: Machine = { ...m, host: { ...m.host, cwd: '/srv/lumen' }, sessions: [] };
    delete nico.stream;
    delete nico.pending;
    nico = sh(nico, 'docker compose down -v');
    nico = sh(nico, 'docker compose up -d');
    // His commands take their own seconds: staging's clock ends a few seconds ahead, and the
    // caller keeps the servers' clocks together.
    return { ...m, world: nico.world, host: { ...m.host, fs: nico.host.fs } };
  }
  return m;
}

/** A server's files as `serverFiles` gives them (the desktop builds its disk from them). */
export function flatten(fs: VirtualFS): {
  files: Record<string, string>;
  dirs: string[];
  meta: Record<string, NodeMeta>;
} {
  const files: Record<string, string> = {};
  const dirs: string[] = [];
  const meta: Record<string, NodeMeta> = {};
  for (const { path, node } of walk(fs, '/')) {
    const abs = `/${path}`;
    if (node.kind === 'dir') dirs.push(abs);
    else files[abs] = node.content;
    // A stand-in's declared `size` (a backup, a dump) travels too: `createFS` applies the meta
    // as given, so the disk built from these files counts the same bytes (Act 8's `df`).
    const m: NodeMeta & { size?: number } = {};
    if (node.kind === 'file' && node.size !== undefined) m.size = node.size;
    if (node.mode !== undefined) m.mode = node.mode;
    if (node.owner !== undefined) m.owner = node.owner;
    if (node.group !== undefined) m.group = node.group;
    if (node.mtime !== undefined) m.mtime = node.mtime;
    if (node.nlink !== undefined) m.nlink = node.nlink;
    if (Object.keys(m).length) meta[abs] = m;
  }
  return { files, dirs, meta };
}

// prod-01's files at Act 6's start, for whoever builds its disk from files (the desktop).
registerServerFiles('act6', () => flatten(act6Prod().host.fs));

/** Acts with staging-01, each with its snapshot of it (later acts register theirs). */
const STAGING_BY_ACT: Record<string, () => RemoteHost> = { act6: stagingHost };

export function registerStaging(actId: string, host: () => RemoteHost): void {
  STAGING_BY_ACT[actId] = host;
}

/** staging-01 in an act, as the notebook first reaches it (none before Act 6). */
export function stagingFor(actId: string): RemoteHost | undefined {
  return STAGING_BY_ACT[actId]?.();
}
