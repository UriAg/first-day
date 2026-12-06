/**
 * Initial states of Acts 4 and 5: prod-01 on Thursday 11 December at 09:30 and at 14:00. Source
 * of truth: chapters/docker/script.md, section 5, "World details for Act 4", and section 6, "The
 * Act 5 snapshot".
 *
 * Act 4 starts from the Playground's snapshot (Act 3's canonical end) a day later, plus what the
 * story tells: Lucía's Wednesday change (`API_TAG` in `compose.yaml` and `.env`, which recreates
 * nothing), the clone at `/srv/build/lumen` pulled at 08:52 (HEAD b81e4d7), `node:20-alpine` in
 * the registry, and BuildKit's cache with the layers of the v1 builds. The cache and the v1
 * images' layers are made by the simulator's own build at the pinned past times: the steps that
 * last changed on 18 November come from that build, as the script says.
 *
 * Act 5 is Act 4's canonical end: Nico's push of c5a09f3, the pull and B's build (10:04), Lucía's
 * `.env` deleted from the clone, and the clock at 14:00.
 */
import {
  advance,
  buildImage,
  createMachine,
  run,
  type BuildCache,
  type DockerWorld,
  type Image,
  type Machine,
} from '../../../simulators/docker';
import { createFS, createShell } from '../../../simulators/shell';
import type { GitWorld } from '../../../simulators/git';
import { lumenBuildHooks } from '../apps/build';
import { lumenBehaviors } from '../apps/lumen';
import { at } from './base';
import { API_DIR, CLONE, REMOTE, apiFilesAt, cloneGit, fullSha } from './clone';
import { applyEffect, applyWorldEffect } from './effects';
import { ACT5_PULL, act4Dirs, act4Files, act4Meta } from './files';
import { playgroundWorld } from './act3';
import { NODE_20_ALPINE, PROD01_HOST } from './registry';

/** Thursday 11 December, 09:30 (Act 4) and 14:00 (Act 5, "después del almuerzo"). */
export const ACT4_START = at(11, 9, 30);
export const ACT5_START = at(11, 14, 0);

/** The past builds whose layers BuildKit keeps (script: "The build cache on prod-01"). */
export const PAST_BUILDS = {
  /** The build after `package.json` last changed: every later build reused its first steps. */
  november: Date.UTC(2025, 10, 18, 11, 31),
  /** `lumen-api:9c1d2e0` (its image's creation time in Act 1's world). */
  v9c: Date.UTC(2025, 10, 21, 16, 30, 40),
  /** `lumen-api:4f2a91c`, Friday's deploy. */
  v1: Date.UTC(2025, 11, 5, 17, 54, 8),
};

/** B's build in Act 4's canonical challenge (`lumen-api:c5a09f3`, "built at 10:04"). */
export const B_BUILD = at(11, 10, 3, 40);

/** A clone whose HEAD is at `sha` (the commit a past build recorded). */
const cloneAt = (sha: string): GitWorld => ({
  commits: {},
  remotes: [],
  repos: [
    { path: CLONE, branch: 'main', remoteUrl: REMOTE, head: sha, fetched: sha, owner: 'dev' },
  ],
});

interface Seeded {
  cache: BuildCache;
  v9c: Image;
  v1: Image;
}

/**
 * The v1 builds, on a scratch machine with only the registry: 18 November (an image nobody keeps),
 * `9c1d2e0` and `4f2a91c`. What stays is the cache and the two images' layers and files.
 */
function seedBuilds(): Seeded {
  const fsAt = (commit: Parameters<typeof apiFilesAt>[0]) => {
    const tree = apiFilesAt(commit);
    return createFS(tree.files, [], tree.meta);
  };
  const build = (
    world: DockerWorld,
    commit: Parameters<typeof apiFilesAt>[0],
    sha: string,
    tags: string[],
  ) => {
    const outcome = buildImage({ ...world, git: cloneAt(sha) }, {}, fsAt(commit), lumenBuildHooks, {
      context: API_DIR,
      tags,
    });
    if (!outcome.ok) throw new Error(`seed build of ${commit} failed`);
    return outcome;
  };
  let world: DockerWorld = {
    now: PAST_BUILDS.november,
    images: [],
    containers: [],
    networks: [],
    volumes: [],
    registry: [NODE_20_ALPINE],
    host: PROD01_HOST,
  };
  // The commit of the November build is not one the clone's log shows (an earlier one).
  world = build(world, 'nov18', fullSha('5b0e7a1'), []).world;
  const v9c = build({ ...world, now: PAST_BUILDS.v9c }, '9c1d2e0', fullSha('9c1d2e0'), [
    'lumen-api:9c1d2e0',
  ]);
  const v1 = build({ ...v9c.world, now: PAST_BUILDS.v1 }, '4f2a91c', fullSha('4f2a91c'), [
    'lumen-api:4f2a91c',
  ]);
  return {
    cache: v1.world.buildCache ?? { layers: [], transfers: {} },
    v9c: v9c.image,
    v1: v1.image,
  };
}

/** An image of Act 1's world with the layers and files of its build (same ID, tags and config). */
const withBuild = (image: Image, built: Image): Image => ({
  ...image,
  rootfs: built.rootfs,
  ...(built.history ? { history: built.history } : {}),
  ...(built.origin ? { origin: built.origin } : {}),
});

const to = (m: Machine, t: number): Machine =>
  t > m.world.now ? advance(m, t - m.world.now).machine : m;

/** A line run in prod-01's shell without a terminal. */
const sh = (m: Machine, line: string): Machine => run(m, line, {}, { tty: false }).machine;

/** Thursday 09:30 as a machine (Act 5 goes on from it). */
function act4Machine(): Machine {
  const seeded = seedBuilds();
  const playground = playgroundWorld();
  const world: DockerWorld = {
    ...playground,
    images: playground.images.map((i) =>
      i.tags.includes('lumen-api:4f2a91c')
        ? withBuild(i, seeded.v1)
        : i.tags.includes('lumen-api:9c1d2e0')
          ? withBuild(i, seeded.v9c)
          : i,
    ),
    registry: [...(playground.registry ?? []), NODE_20_ALPINE],
    git: cloneGit(),
    buildCache: seeded.cache,
  };
  const host = createShell({
    user: 'dev',
    host: 'prod-01',
    home: '/home/dev',
    fs: createFS(act4Files, act4Dirs, act4Meta),
  });
  return to(createMachine(host, world, lumenBehaviors, lumenBuildHooks), ACT4_START);
}

let act4Cache: Machine | undefined;
const act4Built = (): Machine => (act4Cache ??= act4Machine());

/** Act 4's snapshot: Thursday 09:30. */
export const act4World = (): DockerWorld => act4Built().world;

/** Act 4's canonical end, as a machine at Thursday 14:00. */
function act5Machine(): Machine {
  let m = to(act4Built(), ACT5_PULL);
  // The challenge: Nico's push, the pull, and B built with its commit.
  m = { ...m, world: applyWorldEffect(m.world, 'git.push-c5a09f3') };
  m = sh(m, `cd ${API_DIR}`);
  m = sh(m, 'git pull');
  m = sh(to(m, B_BUILD), 'docker build -t lumen-api:c5a09f3 .');
  // The close: Lucía deletes her August `.env`.
  m = { ...m, host: { ...m.host, fs: applyEffect(m.host.fs, 'clone.remove-env', m.world.now) } };
  return to(m, ACT5_START);
}

let act5Cache: Machine | undefined;
/** Act 4's canonical end as a machine (Act 6 goes on from it). */
export const act5Built = (): Machine => (act5Cache ??= act5Machine());

/** Act 5's snapshot: Thursday 14:00. */
export const act5World = (): DockerWorld => act5Built().world;

/** The server's disk at Act 5's start, as the snapshot left it (for its consistency test). */
export const act5Disk = () => act5Built().host.fs;
