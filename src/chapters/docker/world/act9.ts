/**
 * Initial state of Act 9: prod-01 and staging-01 on Thursday 18 December at 15:20. Source of
 * truth: chapters/docker/script.md, section 12, "The Act 9 snapshot".
 *
 * prod-01 goes on from the Playground after Act 8 (Act 8's canonical end, Wednesday 10:00): Nico
 * pushes recos's cache (`8a4c1f9`, Wednesday 16:38); on Thursday he pulls it and builds
 * `lumen-recos:8a4c1f9` (09:41), Lucía takes the day's backup (09:50) and writes the v2.2 and the
 * new recos into `.env` and `compose.yaml` (09:58), and at 10:00:00 Nico deploys with
 * `docker compose up -d --wait api worker`. From 09:59 the host has its memory and kernel model
 * (P9-2, P9-3): recos's cache grows with the carts the v2.2 sends, the server thrashes from about
 * 14:20, and the global OOM killer kills recos at about 14:52:31; its policy brings it back. All of
 * it happens on the simulator, so the kernel log, the logs and `docker inspect` agree.
 *
 * staging-01 is Act 8's, its clock moved to Thursday.
 */
import {
  advance,
  MIB,
  run,
  seedKernel,
  containersMemory,
  type Behaviors,
  type DockerWorld,
  type HostRam,
  type Machine,
} from '../../../simulators/docker';
import type { ShellState } from '../../../simulators/shell';
import type { RemoteHost } from '../../../simulators/ssh';
import { pushCommit } from '../../../simulators/git';
import { at } from './base';
import { CLONE, RECOS_CACHE_COMMIT, RECOS_CACHE_SHORT, REMOTE } from './clone';
import { applyEffect, applyWorldEffect } from './effects';
import { registerServerFiles } from './files';
import { STAGING_01, flatten, registerStaging } from './act6';
import { STAGING8_LAST_LOGIN, act8Staging, playground8Prod } from './act8';

/** Thursday 18 December, 15:20:00. */
export const ACT9_START = at(18, 15, 20);

/** The day before and the morning of Act 9 (section 12, "Thursday morning"). */
export const THURSDAY9 = {
  // script gap: when Nico pushed `8a4c1f9` is not given; a few seconds after its date.
  push: at(17, 16, 38, 40),
  pull: at(18, 9, 41),
  build: at(18, 9, 41, 30),
  backup: at(18, 9, 50),
  edit: at(18, 9, 58),
  deploy: at(18, 10, 0),
  /** The host's memory and kernel model starts, with the deploy's starts already in its log. */
  model: at(18, 10, 1),
  /**
   * The server-wide OOM (section 12): the kernel's first line at 14:52:31.418233, so dockerd
   * sees the death at 14:52:31.419 and the policy starts recos again at 14:52:31.760.
   */
  oom: at(18, 14, 52, 31, 418) + 0.2335,
};

/** prod-01 booted on Monday 17 November 2025 at 08:50 (section 12, implementation datum). */
export const PROD_BOOT = Date.UTC(2025, 10, 17, 8, 50);

/** `MemTotal` 8,142,192 kB (section 12): `7.765GiB` as Docker prints it. */
export const PROD_MEMORY = 8_142_192 * 1024;

/**
 * prod-01's memory besides the containers (section 12, "The memory model"): 650 MiB outside them,
 * a 1.1 GiB page cache, `shared` 12 MiB, the thrash from 5,900 MiB in recos (the cache left below
 * `hotCache`). The unreclaimable part (about 120 MiB) is fitted by `withProdKernel` so that the
 * global OOM comes at section 12's instant, with recos at about 6,590 MiB.
 */
export const PROD_RAM: Omit<HostRam, 'unreclaimable'> = {
  system: 650 * MIB,
  pageCache: 1126.4 * MIB,
  hotCache: 745.6 * MIB,
  minFree: 66 * MIB,
  shared: 12 * MIB,
};

/**
 * The host's PIDs (implementation data): about 383,100 on Monday 15 December at about 10:05, when
 * Act 7's M7.4 stopped and started the database and redis to move them to the network `lumen`
 * (same containers, new processes; D211, D214, D219), growing with the server's own activity
 * (cron, ssh, the shims' helpers) to about 405,500 by Thursday 10:00.
 */
const PID_ANCHOR = { at: Date.UTC(2025, 11, 15, 10, 5), pid: 383_100 };
export const PID_RATE = (405_500 - 383_100) / ((at(18, 10, 0) - PID_ANCHOR.at) / 1000);
export const prodPidAt = (t: number): number =>
  Math.max(2_000, Math.round(PID_ANCHOR.pid + ((t - PID_ANCHOR.at) / 1000) * PID_RATE));

/** The processes' PIDs in section 12's OOM block (by container name). */
export const PROD_PIDS: Record<string, number> = {
  'lumen-db': 383127,
  'lumen-redis': 383214,
  'lumen-web': 398104,
  'lumen-api': 405511,
  'lumen-worker': 405590,
  'lumen-recos': 405642,
};
/** The MySQL connection thread that invokes the global OOM killer (section 12). */
export const OOM_THREAD = 405871;

/** The day's backup (section 12: 09:50, valid). */
export const BACKUP_18 = '/srv/backups/lumen-2025-12-18.sql';

const to = (m: Machine, t: number): Machine =>
  t > m.world.now ? advance(m, t - m.world.now).machine : m;

const sh = (m: Machine, line: string): Machine => run(m, line, {}, { tty: false }).machine;

function effect(m: Machine, id: string): Machine {
  return {
    ...m,
    world: applyWorldEffect(m.world, id),
    host: { ...m.host, fs: applyEffect(m.host.fs, id, m.world.now) },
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

/**
 * Turns on prod-01's memory and kernel model (P9-2, P9-3) in a world that ran without it: the
 * host's RAM as section 12 gives it and a kernel log since its boot, with the containers' past
 * starts (and stops) in it.
 */
export function withProdKernel(world: DockerWorld, behaviors: Behaviors): DockerWorld {
  const host = world.host;
  if (!host) throw new Error('prod-01 has no host description');
  const sized: DockerWorld = {
    ...world,
    host: { ...host, memory: PROD_MEMORY, ram: { ...PROD_RAM, unreclaimable: 0 } },
  };
  // What the containers will use at the OOM's instant (recos's line is linear, the rest steady).
  const atOom = containersMemory({ ...sized, now: THURSDAY9.oom }, behaviors);
  const unreclaimable = PROD_MEMORY - PROD_RAM.system - atOom;
  const described: DockerWorld = {
    ...sized,
    host: { ...host, memory: PROD_MEMORY, ram: { ...PROD_RAM, unreclaimable } },
  };
  const seeded = seedKernel(described, PROD_BOOT, prodPidAt, PID_RATE, PROD_PIDS);
  const kernel = seeded.kernel;
  if (!kernel) return seeded;
  // The counter as the OOM finds it: the connection thread that asks for memory is the newest.
  return {
    ...seeded,
    kernel: { ...kernel, pids: { at: THURSDAY9.oom, next: OOM_THREAD + 1, rate: PID_RATE } },
  };
}

function prodMachine(): Machine {
  let m = playground8Prod();

  // Wednesday 16:38: Nico's cache reaches the remote.
  m = to(m, THURSDAY9.push);
  const git = m.world.git;
  if (!git) throw new Error('no git world');
  m = {
    ...m,
    world: {
      ...m.world,
      git: pushCommit(
        { ...git, commits: { ...git.commits, [RECOS_CACHE_COMMIT.sha]: RECOS_CACHE_COMMIT } },
        REMOTE,
        RECOS_CACHE_COMMIT.sha,
      ),
    },
  };

  // Thursday 09:41: Nico pulls and builds recos.
  m = sh(to(m, THURSDAY9.pull), `cd ${CLONE}`);
  m = sh(m, 'git pull');
  m = sh(to(m, THURSDAY9.build), `cd ${CLONE}/recos`);
  m = sh(m, `docker build -t lumen-recos:${RECOS_CACHE_SHORT.cache} .`);
  if (!m.world.images.some((i) => i.tags.includes(`lumen-recos:${RECOS_CACHE_SHORT.cache}`))) {
    throw new Error('the recos build should succeed');
  }

  // 09:50: Lucía's backup.
  m = sh(to(m, THURSDAY9.backup), 'cd /srv/lumen');
  m = sh(
    m,
    `docker exec lumen-db sh -c 'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen' > ${BACKUP_18}`,
  );

  // 09:58: the v2.2 and recos's new image in the files.
  m = to(m, THURSDAY9.edit);
  m = effect(effect(m, 'env.api-tag-3d8f0a6'), 'compose.recos-8a4c1f9');

  // 10:00:00: Lumen's deploy command (recos is recreated as a dependency of api).
  m = sh(to(m, THURSDAY9.deploy), 'cd /srv/lumen');
  m = sh(m, 'docker compose up -d --wait api worker');

  // 10:01: the host's memory and kernel, from now on part of the world.
  m = to(m, THURSDAY9.model);
  m = { ...m, world: withProdKernel(m.world, m.behaviors) };

  m = to(m, ACT9_START);
  return { ...m, host: fresh(m.host, true) };
}

let prodCache: Machine | undefined;
/** Built once: it runs Wednesday afternoon and Thursday until 15:20 on the simulator. */
export const act9Prod = (): Machine => (prodCache ??= prodMachine());

/** Act 9's snapshot of prod-01. */
export const act9World = (): DockerWorld => act9Prod().world;

registerServerFiles('act9', () => flatten(act9Prod().host.fs));

// --- staging-01 ----------------------------------------------------------------------------------

let stagingCache: Machine | undefined;
/** staging-01 as Act 6 left it, on Thursday; `dev` is not a sudoer there. */
export const act9Staging = (): Machine =>
  (stagingCache ??= (() => {
    const m = to(act8Staging(), ACT9_START);
    return { ...m, host: fresh(m.host, false) };
  })());

// script gap: the last login on staging-01 before Act 9 is not given: Act 8's (nobody went there).
export const STAGING9_LAST_LOGIN = STAGING8_LAST_LOGIN;

export const staging9Host = (): RemoteHost => ({
  server: STAGING_01,
  machine: act9Staging(),
  lastLogin: STAGING9_LAST_LOGIN,
});

registerStaging('act9', staging9Host);
