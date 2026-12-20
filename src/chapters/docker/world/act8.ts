/**
 * Initial state of Act 8: prod-01 and staging-01 on Wednesday 17 December at 09:30. Source of
 * truth: chapters/docker/script.md, section 11, "The Act 8 snapshot" (D144, D159).
 *
 * prod-01 goes on from Act 7's snapshot through Act 7's canonical path (section 10, "End-of-act
 * state": the missing web created, the rollback, `name: lumen`, prod moved to the network
 * `lumen` by `up -d --force-recreate`, every container recreated at 10:05 (D223), recos as a prod
 * service and v2.1 deployed), then Tuesday
 * (Lucía's `LOG_LEVEL: debug` and her plain `up -d` at 10:05:12, which recreates the API and
 * `migrations`) and
 * Wednesday morning (Nico's `3d8f0a6`, his pull and the build that runs out of space at 09:12).
 * The disk is one byte count (D159): calibrated so that 327,155,712 bytes are free at 09:30, with
 * the API's log at 9,018,816,000 bytes.
 *
 * staging-01 is Act 7's (Act 6's end), its clock moved to Wednesday.
 */
import {
  advance,
  calibrateDisk,
  freeBytes,
  run,
  type CachedLayer,
  type Container,
  type DockerWorld,
  type Machine,
} from '../../../simulators/docker';
import { nodeAt, putNode, type ShellState, type VirtualFS } from '../../../simulators/shell';
import type { RemoteHost } from '../../../simulators/ssh';
import { pushCommit } from '../../../simulators/git';
import { DEBUG_LOG_RATE } from '../apps/lumen';
import { at } from './base';
import { API_DIR, CLONE, REMOTE, V22_COMMIT, V22_SHORT } from './clone';
import { COMPOSE_PATH, applyEffect, applyWorldEffect, readFile } from './effects';
import { registerServerFiles } from './files';
import { STAGING_01, flatten, registerStaging } from './act6';
import { STAGING7_LAST_LOGIN, act7Prod, act7Staging } from './act7';

/** Wednesday 17 December, 09:30:00. */
export const ACT8_START = at(17, 9, 30);

/** prod-01's root filesystem (D159): 20,894,705,664 bytes, 327,155,712 free at 09:30. */
export const DISK_SIZE = 20_894_705_664;
export const FREE_AT_START = 327_155_712;
/** The API's log at 09:30: 84,288 s at 107,000 B/s since Tuesday 10:05:12 (D159). */
export const API_LOG_AT_START = 9_018_816_000;
/** The other app containers' logs together (worker, web and recos). */
const APP_LOGS = 60_000_000;

/** Act 7's canonical path, on Monday (section 10). */
export const MONDAY7 = {
  // script gap: Act 7's canonical times are given only for some steps (the web about 09:45, M7.4's
  // recreation about 10:05, the challenge's deploy about 10:15); the rest are placed between them.
  webBack: at(15, 9, 42),
  rollback: at(15, 9, 45),
  push: at(15, 10, 2, 30),
  pull: at(15, 10, 3),
  nameLumen: at(15, 10, 3, 30),
  networkEdit: at(15, 10, 4, 30),
  strayGone: at(15, 10, 4, 45),
  move: at(15, 10, 5),
  challengeEdit: at(15, 10, 12),
  deploy: at(15, 10, 15),
};

/** Tuesday (section 11, "Tuesday 10:05: the debug level"). */
export const TUESDAY8 = {
  edit: at(16, 10, 4),
  up: at(16, 10, 5, 12),
};

/** Wednesday morning (section 11, "Wednesday 09:12: the failed build"). */
export const WEDNESDAY8 = {
  // script gap: when Nico pushed `3d8f0a6` and pulled it are not given; between its date
  // (09:05:51) and the build.
  push: at(17, 9, 6, 40),
  pull: at(17, 9, 11),
  build: at(17, 9, 12),
};

/** The API's debug level in `compose.yaml` (Lucía, Tuesday 10:04). */
export const LOG_LEVEL_LINE = '      LOG_LEVEL: debug\n';
export const addDebugLevel = (compose: string): string =>
  compose.replace(/^( {6}RECOS_URL: http:\/\/recos:4000\n)/m, (m) => `${m}${LOG_LEVEL_LINE}`);

const to = (m: Machine, t: number): Machine =>
  t > m.world.now ? advance(m, t - m.world.now).machine : m;

/** A line run in the server's shell without a terminal. */
const sh = (m: Machine, line: string): Machine => run(m, line, {}, { tty: false }).machine;

/** A world effect of the chapter applied to the machine (Lucía's edits, Nico's pushes). */
function effect(m: Machine, id: string): Machine {
  return {
    ...m,
    world: applyWorldEffect(m.world, id),
    host: { ...m.host, fs: applyEffect(m.host.fs, id, m.world.now) },
  };
}

function editFile(m: Machine, path: string, edit: (c: string) => string, mtime: number): Machine {
  const content = readFile(m.host.fs, path);
  if (content === undefined) throw new Error(`no ${path} to edit`);
  return {
    ...m,
    host: {
      ...m.host,
      fs: putNode(m.host.fs, path, { kind: 'file', content: edit(content), mtime }),
    },
  };
}

const fresh = (shell: ShellState, sudoer: boolean): ShellState => ({
  ...shell,
  cwd: shell.home,
  history: [],
  umask: '002',
  env: { ...shell.env, PWD: shell.home },
  sudoer,
});

// --- Act 7's canonical end -------------------------------------------------------------------------

function act7End(): Machine {
  let m = sh(to(act7Prod(), MONDAY7.webBack), 'cd /srv/lumen');
  // M7.1: the web back, then the rollback to `d2f6b18` and Lucía's `.env`.
  m = sh(m, 'docker compose up -d');
  m = sh(to(m, MONDAY7.rollback), 'API_TAG=d2f6b18 docker compose up -d --wait api worker');
  m = effect(m, 'env.api-tag-d2f6b18');
  // M7.3: Lucía's `name: lumen`, Nico's rename pulled into the clone.
  m = effect(to(m, MONDAY7.push), 'git.push-5f0d9e3');
  m = sh(to(m, MONDAY7.pull), `cd ${CLONE}`);
  m = sh(m, 'git pull');
  m = effect(to(m, MONDAY7.nameLumen), 'compose.name-lumen');
  // M7.4's canonical path (D214, D223): the network's name, Nico's stray out, then
  // `up -d --force-recreate`, which recreates every container of prod on `lumen` (db, redis and
  // the web at 10:05; `migrations` on `d2f6b18`) and removes `lumen_default` itself.
  m = effect(to(m, MONDAY7.networkEdit), 'compose.network-lumen');
  m = sh(to(m, MONDAY7.strayGone), 'docker rm -f lumen-recos-1');
  m = sh(to(m, MONDAY7.move), 'cd /srv/lumen');
  m = sh(m, 'docker compose up -d --force-recreate');
  if (m.world.networks.some((n) => n.name === 'lumen_default')) {
    throw new Error('lumen_default should be gone at the end of M7.4');
  }
  // The challenge (D215): Lucía's recos service and tag, then the runbook's deploy, which creates
  // `lumen-recos` and recreates the API and the worker on `7b3e5a0`.
  m = to(m, MONDAY7.challengeEdit);
  m = effect(effect(m, 'compose.recos-service'), 'env.api-tag-7b3e5a0');
  m = sh(to(m, MONDAY7.deploy), 'docker compose up -d --wait api worker');
  return m;
}

// --- prod-01 -------------------------------------------------------------------------------------

/** Each container's log as bytes on the disk at 09:30 (D159's breakdown). */
function seedLogs(world: DockerWorld, apiLog = API_LOG_AT_START): DockerWorld {
  // script gap: the split of the other logs is given only as totals (worker, web and recos 60 MB
  // together; db, redis and migrations the rest of about 62 MB).
  const sizes: Record<string, number> = {
    'lumen-worker': 6_000_000,
    'lumen-web': 47_000_000,
    'lumen-recos': APP_LOGS - 6_000_000 - 47_000_000,
    'lumen-db': 1_400_000,
    'lumen-redis': 380_000,
    'lumen-migrations': 2_600,
  };
  const containers = world.containers.map((c): Container => {
    if (c.name === 'lumen-api') {
      return {
        ...c,
        logFile: {
          current: { size: apiLog, since: c.state.startedAt, written: world.now },
        },
      };
    }
    const size = sizes[c.name];
    if (size === undefined) return c;
    const last = c.logs.at(-1)?.time ?? c.created;
    return { ...c, logFile: { current: { size, since: c.created, written: last } } };
  });
  return { ...world, containers };
}

/**
 * Bytes in the containers' writable layers (`docker system df`'s Containers row, 1.43 MB).
 * script gap: the script gives the total only; nginx's proxy buffers on disk (the API's bigger
 * answers) and the PID files are what an operator would find there.
 */
function seedLayers(world: DockerWorld): DockerWorld {
  const files: Record<string, Record<string, { content: string; size?: number }>> = {
    'lumen-web': {
      '/var/cache/nginx/proxy_temp/7/00/0000000007': { content: '', size: 1_412_096 },
      '/run/nginx.pid': { content: '1\n' },
    },
    'lumen-db': { '/var/run/mysqld/mysqld.pid': { content: '1\n' } },
    'lumen-redis': { '/tmp/redis.pid': { content: '1\n' } },
  };
  const containers = world.containers.map((c): Container => {
    const add = files[c.name];
    if (!add) return c;
    const now = world.now;
    const layer = c.layer ?? { files: {}, dirs: {}, removed: [] };
    return {
      ...c,
      layer: {
        ...layer,
        files: {
          ...layer.files,
          ...Object.fromEntries(
            Object.entries(add).map(([path, f]) => [path, { ...f, mtime: now }]),
          ),
        },
      },
    };
  });
  return { ...world, containers };
}

/** BuildKit's records `docker system df` counts at 09:30 (section 11: 61 records, 2.1 GB). */
export const CACHE_RECORDS = 61;
export const CACHE_BYTES = 2_100_000_000;

/**
 * The build cache of every build since November (section 11, "Build cache"): the simulated days
 * made only the records of Acts 4 to 8's builds; the older ones (the v1's, the front's, the
 * test builds) are added as records no image shares, so the cache has the script's count and
 * size. script gap: their split is not given; installs of the front and the API, their builds
 * and the context transfers, from 18 November to 10 December.
 */
function withCacheHistory(world: DockerWorld): DockerWorld {
  const cache = world.buildCache ?? { layers: [], transfers: {} };
  const have = cache.layers.reduce((n, l) => n + l.size, 0);
  const missing = CACHE_RECORDS - cache.layers.length;
  if (missing <= 0) return world;
  const kinds: { what: string; type: NonNullable<CachedLayer['type']>; weight: number }[] = [
    { what: 'web npm install', type: 'regular', weight: 18 },
    { what: 'api npm install', type: 'regular', weight: 5 },
    { what: 'web vite build', type: 'regular', weight: 0.4 },
    { what: 'api tsc build', type: 'regular', weight: 0.3 },
    { what: 'context', type: 'source.local', weight: 0.6 },
  ];
  const picks = Array.from({ length: missing }, (_, i) => kinds[i % kinds.length]).filter(
    (k) => k !== undefined,
  );
  const weights = picks.reduce((n, k) => n + k.weight, 0);
  const budget = CACHE_BYTES - have;
  let left = budget;
  const start = Date.UTC(2025, 10, 18, 11, 40);
  const end = Date.UTC(2025, 11, 10, 19, 30);
  const layers: CachedLayer[] = picks.map((k, i) => {
    const size =
      i === picks.length - 1 ? left : Math.round((budget * k.weight) / weights / 4096) * 4096;
    left -= size;
    const created = start + Math.round(((end - start) * i) / picks.length);
    return {
      key: `history/${i}/${k.what}`,
      created,
      lastUsed: created,
      size,
      files: {},
      dirs: [],
      meta: {},
      binaries: [],
      output: [],
      duration: 0,
      ...(k.type === 'regular' ? {} : { type: k.type }),
    };
  });
  return { ...world, buildCache: { ...cache, layers: [...layers, ...cache.layers] } };
}

function prodMachine(): Machine {
  let m = act7End();

  // Tuesday: the debug level, and a plain `up -d`: the API recreated, and `migrations` too (its
  // image moved from `d2f6b18` to `7b3e5a0`, D221).
  m = editFile(to(m, TUESDAY8.edit), COMPOSE_PATH, addDebugLevel, TUESDAY8.edit);
  m = sh(to(m, TUESDAY8.up), 'cd /srv/lumen');
  m = sh(m, 'docker compose up -d');

  // Wednesday: Nico's v2.2 reaches the remote and the clone.
  m = to(m, WEDNESDAY8.push);
  const git = m.world.git;
  if (!git) throw new Error('no git world');
  m = {
    ...m,
    world: {
      ...m.world,
      git: pushCommit(
        { ...git, commits: { ...git.commits, [V22_COMMIT.sha]: V22_COMMIT } },
        REMOTE,
        V22_COMMIT.sha,
      ),
    },
  };
  m = sh(to(m, WEDNESDAY8.pull), `cd ${CLONE}`);
  m = sh(m, 'git pull');

  // The disk at 09:12, as it was then: what fills it now minus what the API wrote since.
  m = to(m, WEDNESDAY8.build);
  const sinceBuild = Math.floor(((ACT8_START - WEDNESDAY8.build) * DEBUG_LOG_RATE) / 1000);
  m = {
    ...m,
    world: calibrateDisk(seedLayers(seedLogs(m.world, API_LOG_AT_START - sinceBuild)), m.host.fs, {
      size: DISK_SIZE,
      free: FREE_AT_START + sinceBuild,
    }),
  };
  m = sh(m, `cd ${API_DIR}`);
  // script gap: the script gives `docker build -t lumen-api:3d8f0a6 .`, which fails in `npm ci`;
  // but `3d8f0a6` touches `api/src/` only, so with the cache `npm ci` would be CACHED and the
  // build would fit in the 440 MB there were. Nico built without the cache (his "que arranque
  // limpio" habit, Act 7), so `npm ci` ran and hit ENOSPC.
  m = sh(m, `docker build --no-cache -t lumen-api:${V22_SHORT} .`);
  if (m.world.images.some((i) => i.tags.includes(`lumen-api:${V22_SHORT}`))) {
    throw new Error('the v2.2 build should run out of space');
  }
  // The cache's older records were on the disk all along: they take no room from what was free.
  const freeAfterBuild = freeBytes(m.world);
  m = {
    ...m,
    world: calibrateDisk(withCacheHistory(m.world), m.host.fs, {
      size: DISK_SIZE,
      free: freeAfterBuild,
    }),
  };

  // 09:30: the log as D159 has it, and exactly the free bytes the script gives.
  m = to(m, ACT8_START);
  const atStart = seedLogs(m.world);
  m = {
    ...m,
    world: calibrateDisk(atStart, m.host.fs, { size: DISK_SIZE, free: FREE_AT_START }),
  };
  return { ...m, host: fresh({ ...m.host, fs: devOwnsCompose(m.host.fs) }, true) };
}

/**
 * `compose.yaml` is `dev`'s, `-rw-r--r--` (script, section 3's world files; D247: M8.2 and M9.4
 * save it with the editor). script gap: the earlier acts' prod snapshot carries it without an
 * owner (root's), so the snapshot sets it here.
 */
function devOwnsCompose(fs: VirtualFS): VirtualFS {
  const node = nodeAt(fs, COMPOSE_PATH);
  if (node?.kind !== 'file') return fs;
  return putNode(fs, COMPOSE_PATH, { ...node, owner: 'dev', group: 'dev', mode: '644' });
}

let prodCache: Machine | undefined;
/** Built once: it runs Monday, Tuesday and Wednesday morning on the simulator. */
export const act8Prod = (): Machine => (prodCache ??= prodMachine());

/** Act 8's snapshot of prod-01. */
export const act8World = (): DockerWorld => act8Prod().world;

registerServerFiles('act8', () => flatten(act8Prod().host.fs));

// --- staging-01 ----------------------------------------------------------------------------------

let stagingCache: Machine | undefined;
/** staging-01 as Act 6 left it (Act 7's snapshot), on Wednesday; `dev` is not a sudoer there. */
export const act8Staging = (): Machine =>
  (stagingCache ??= (() => {
    const m = to(act7Staging(), ACT8_START);
    return { ...m, host: fresh(m.host, false) };
  })());

// script gap: the last login on staging-01 before Act 8 is not given: Act 7's (nobody went there).
export const STAGING8_LAST_LOGIN = STAGING7_LAST_LOGIN;

export const staging8Host = (): RemoteHost => ({
  server: STAGING_01,
  machine: act8Staging(),
  lastLogin: STAGING8_LAST_LOGIN,
});

registerStaging('act8', staging8Host);

// --- sudo (D146) -----------------------------------------------------------------------------------

/**
 * `dev` may use `sudo` on prod-01 from Act 8 on (and in the Playground after it); on staging-01
 * and the notebook it is not in the sudoers file. The desktop builds the shells from files: it
 * sets `ShellState.sudoer` with this.
 */
export const PROD_SUDOER: Record<string, boolean> = {
  act8: true,
  [`playground-act8`]: true,
  act9: true,
  [`playground-act9`]: true,
};
export const prodSudoer = (actId: string): boolean | undefined => PROD_SUDOER[actId];

// --- The Playground after Act 8 (section 11, "The Playground after Act 8"; D126) -----------------

/** Wednesday 17 December, 10:00:00. */
export const PLAYGROUND8_START = at(17, 10, 0);
export const PLAYGROUND8_ID = 'playground-act8';

/** Act 8's canonical path (section 11): the times of its steps. */
export const ACT8_END = {
  // script gap: only "those four recreated Wednesday ~09:44" is given; the rest follows the
  // estimated length of each mission.
  logging: at(17, 9, 38),
  up: at(17, 9, 44),
  imagePrune: at(17, 9, 48),
  rmi: at(17, 9, 49),
  builderPrune: at(17, 9, 50),
  build: at(17, 9, 52),
  volumePrune: at(17, 9, 55),
};

function playground8Machine(): Machine {
  let m = effect(to(act8Prod(), ACT8_END.logging), 'compose.logging');
  m = sh(to(m, ACT8_END.up), 'cd /srv/lumen');
  m = sh(m, 'docker compose up -d');
  m = sh(to(m, ACT8_END.imagePrune), 'docker image prune -f');
  m = sh(to(m, ACT8_END.rmi), 'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev');
  m = sh(to(m, ACT8_END.builderPrune), 'docker builder prune -a -f');
  m = sh(to(m, ACT8_END.build), `cd ${API_DIR}`);
  m = sh(m, `docker build -t lumen-api:${V22_SHORT} .`);
  m = sh(to(m, ACT8_END.volumePrune), 'docker volume prune -f');
  m = to(m, PLAYGROUND8_START);
  return { ...m, host: fresh(m.host, true) };
}

let playground8Cache: Machine | undefined;
export const playground8Prod = (): Machine => (playground8Cache ??= playground8Machine());
export const playground8World = (): DockerWorld => playground8Prod().world;
registerServerFiles(PLAYGROUND8_ID, () => flatten(playground8Prod().host.fs));

let playground8StagingCache: Machine | undefined;
/** staging-01 for the Playground: as Act 6 left it, at 10:00 (it resets with prod-01). */
export const playground8Staging = (): Machine =>
  (playground8StagingCache ??= (() => {
    const m = to(act8Staging(), PLAYGROUND8_START);
    return { ...m, host: fresh(m.host, false) };
  })());

export const playground8StagingHost = (): RemoteHost => ({
  server: STAGING_01,
  machine: playground8Staging(),
  lastLogin: STAGING8_LAST_LOGIN,
});

registerStaging(PLAYGROUND8_ID, playground8StagingHost);
