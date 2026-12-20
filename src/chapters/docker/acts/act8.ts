/**
 * Act 8 — "No space left on device". Source of truth: chapters/docker/script.md, section 11 (v0.15,
 * D224–D232): "The Act 8 snapshot" (the disk as one byte count, the countdown), "Act 8 conventions
 * (engine)" (sudo, the keep set, the prompts, guards 1–7, act-wide reactions, numbers from state),
 * the "Executable detail" of M8.1–M8.3, the challenge and the act close (W13–W15).
 *
 * Two servers, as in Acts 6 and 7 (see `servers.ts`): the conditions read prod-01 unless they say
 * otherwise. Lucía is back and speaks the guards. The whole act is said in «Devs» (D217, D221):
 * missions, act-wide reactions, guards and the Wiki close; Caro's lines stay in «Tickets».
 *
 * One thing at a time (D226, D231): lines that follow another one wait (4 s, 8 s after a line of
 * 26 or more words, 10 s), M8.1's questions are follow-ups sent on what the Terminal showed, and
 * the transitions are short (next command or 10 s; M8.3 4 s after M8.2's closing).
 */
import {
  answered,
  sayIn,
  type Act,
  type ChatMessage,
  type Guard,
  type Mission,
  type Reaction,
  type TranscriptEntry,
} from '../../../engine';
import {
  cacheRecords,
  composePlan,
  createMachine,
  freeBytes,
  humanSize,
  imageUsage,
  isAnonymous,
  logDiskBytes,
  usersOf,
  volumeSize,
  type Container,
  type DockerWorld,
  type Image,
} from '../../../simulators/docker';
import { createShell, normalizePath } from '../../../simulators/shell';
// script gap (missing export): the simulator's compose-file checks are not in its index.
import { composeFileError } from '../../../simulators/docker/compose-validate';
import { asMap, parseYaml, type YamlMap } from '../../../simulators/docker/yaml';
import { lumenBuildHooks } from '../apps/build';
import { DEBUG_LOG_RATE, lumenBehaviors } from '../apps/lumen';
import { TEAM, caro, inTeam, lucia, nico, teamMission, type LumenEvent } from '../events';
import { MANUAL } from '../manual';
import { API_DIR } from '../world/clone';
import { COMPOSE_PATH, readFile } from '../world/effects';
import { API_LOG_AT_START, FREE_AT_START, act8World } from '../world/act8';
import { STOPPED, storeDown, upAttached } from './act2';
import { theStore } from './act3';
import {
  editsFiles,
  literalPassword,
  overwritesProjectFile,
  pruneAll,
  sshFromProd,
  volumeInUse,
} from './act6';
import { composeTargets, composeV1, exportedApiTag } from './act7';
import { buildCall, isBuiltFrom, normalizeRef, resolveImage } from './images';
import { API, DB, REDIS, missionStart, type LumenCtx } from './incident';
import {
  composeCall,
  dockerCall,
  dockerCalls,
  hasShort,
  rawWords,
  withoutAssignments,
  withoutSudo,
} from './lines';
import { resolveContainer } from './look';
import { printed } from './resources';
import {
  hostAt,
  hostKey,
  lineHost,
  serverView,
  serversOf,
  simpleCommands,
  targetHost,
  terminalCwd,
} from './servers';
import { EDITORS } from './act2';
import { dockerOnNotebook, nextCommandOr45s } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

export const M81 = 'M8.1';
export const M82 = 'M8.2';
export const M83 = 'M8.3';
export const CHALLENGE8 = 'M8.challenge';
/** Act 8's close: the Wiki update (W13–W15). */
export const WIKI8 = 'M8.wiki';

const HOME = '/home/dev';
const PROD_DIR = '/srv/lumen';
const PROJECT = 'lumen';
const V22 = '3d8f0a6';
const WORKER = 'lumen-worker';

/** M8.2's threshold: 5 GiB free, in the state's bytes (section 11). */
export const FREE_AFTER_M82 = 5_368_709_120;
/** Lucía's warning: 100 MiB free (D160). */
export const LOW_DISK = 104_857_600;
/** Caro's line once checkouts hang: the API's query timeout (section 11, chapter data). */
const CHECKOUT_TIMEOUT = 10_000;

/** Typing time between two lines of a burst, and reading time after a long one (D231). */
const TYPING = 4_000;
const READING = 8_000;

/** Their lines: no introduction after a jump (Uri, 2026-12-14; they introduced themselves in Acts 2 and 4). */
const caroSays = (_ctx: LumenCtx, text: string) => caro(text);

// --- The disk, read from prod-01's world ----------------------------------------------------------

const prodWorld = (ctx: LumenCtx): DockerWorld => serverView(ctx, 'prod')?.world ?? ctx.world;

const freeCache = new WeakMap<DockerWorld, number>();
/** prod-01's free bytes now (Infinity without a disk model). */
export function prodFree(ctx: LumenCtx): number {
  const world = prodWorld(ctx);
  let free = freeCache.get(world);
  if (free === undefined) {
    free = freeBytes(world);
    freeCache.set(world, free);
  }
  return free;
}

/** "1.5 GB", "220 MB": decimal, as the Map labels Docker's sizes. */
export function gb(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

/** GNU's `-h` (`du`, `df`, `ls`): powers of 1024, rounded up, one decimal under 10. */
export function gnuSize(bytes: number): string {
  if (bytes < 1024) return String(Math.max(0, Math.round(bytes)));
  const units = ['K', 'M', 'G', 'T', 'P'];
  let value = bytes;
  let unit = -1;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  if (value < 10) {
    const rounded = Math.ceil(value * 10) / 10;
    if (rounded < 10) return `${rounded.toFixed(1)}${units[unit] ?? ''}`;
  }
  const rounded = Math.ceil(value);
  if (rounded >= 1024 && unit < units.length - 1) return `1.0${units[unit + 1] ?? ''}`;
  return `${rounded}${units[unit] ?? ''}`;
}

/**
 * A size as Lucía says it (D229): as the tool renders it, with one decimal and a space. GNU's
 * binary (`8.4G` → "8.4 GB"; the chapter's voice does not say GiB) for logs and `df`.
 */
export const saidGnu = (bytes: number): string => {
  const [, value = '0', unit = ''] = /^([\d.]+)([KMGTP]?)$/.exec(gnuSize(bytes)) ?? [];
  return unit ? `${value} ${unit}B` : `${value} B`;
};

/** Docker's decimal, as `docker system df` renders it (`1.366GB` → "1.4 GB"). */
export const saidDocker = (bytes: number): string => {
  const [, value = '0', unit = 'B'] = /^([\d.]+)(\w+)$/.exec(humanSize(bytes, 4)) ?? [];
  return unit === 'B' ? `${value} B` : `${Number(value).toFixed(1)} ${unit}`;
};

/** What `docker system df` counts now: images, build cache, volumes (its SIZE column). */
export function dockerUsage(world: DockerWorld): {
  images: number;
  cache: number;
  volumes: number;
  total: number;
} {
  const images = imageUsage(world).total;
  const cache = cacheRecords(world).reduce((n, r) => n + r.layer.size, 0);
  const volumes = world.volumes.reduce((n, v) => n + volumeSize(world, v.name), 0);
  return { images, cache, volumes, total: images + cache + volumes };
}

const byName = (world: DockerWorld, name: string) => world.containers.find((c) => c.name === name);

const fired = (ctx: LumenCtx, key: string) => ctx.fired.includes(key);

/** A line was said in the act (its exact text, or a line ending with it). */
const said = (ctx: LumenCtx, text: string): boolean =>
  (ctx.transcript ?? []).some(
    (t) => t.kind === 'message' && (t.text === text || t.text.endsWith(text)),
  );

// --- What prod-01's Terminal showed (D224: facts on resolved paths, any unit, any depth) ---------

interface ProdEvent {
  e: LumenEvent;
  /** Its index in the act's events. */
  i: number;
}

const prodCache = new WeakMap<readonly LumenEvent[], ProdEvent[]>();
/** The act's events on prod-01 (each command's events follow its `shell.line`). */
function prodEvents(events: readonly LumenEvent[]): ProdEvent[] {
  let out = prodCache.get(events);
  if (out) return out;
  out = [];
  let host = 'prod';
  events.forEach((e, i) => {
    if (e.type === 'shell.line') host = lineHost(e) ?? 'prod';
    if (host === 'prod') out?.push({ e, i });
  });
  prodCache.set(events, out);
  return out;
}

/** Every ID a container of that name had in the act (its recreations included). */
function idsOf(ctx: LumenCtx, name: string): string[] {
  const ids = ctx.initial.containers.filter((c) => c.name === name).map((c) => c.id);
  for (const e of ctx.events) if (e.type === 'container.created' && e.name === name) ids.push(e.id);
  const now = byName(prodWorld(ctx), name)?.id;
  if (now) ids.push(now);
  return [...new Set(ids)];
}

const wordOf = (name: string) => new RegExp(`(^|[\\s'"])${name.replace(/-/g, '\\-')}($|[\\s'"])`);

/**
 * The containers whose ID an output showed together with their name (M8.1's _ID tied_): a row of
 * `docker ps`, `system df -v` or `stats` (the 12 hex and the name in one line), an `inspect` of
 * the name that printed the ID (`Id`, `LogPath`), or an `inspect` of the ID that printed the name.
 * `docker compose ps` has no ID column; a `--format` or `-q` that drops either does not count.
 */
export function tiedNames(
  events: readonly LumenEvent[],
  containers: readonly { id: string; name: string }[],
): Set<string> {
  const tied = new Set<string>();
  for (const e of events) {
    if (e.type !== 'terminal.output' || e.line === null) continue;
    const text = printed(e);
    const inspect = /\bdocker\s+(container\s+)?inspect\b/.test(e.line);
    const rows = text.split('\n');
    for (const c of containers) {
      if (tied.has(c.name)) continue;
      const short = c.id.slice(0, 12);
      const name = wordOf(c.name);
      if (inspect) {
        const byName = name.test(e.line) && text.includes(short);
        const byId =
          e.line.split(/[\s'"]+/).some((w) => /^[0-9a-f]{4,64}$/.test(w) && c.id.startsWith(w)) &&
          text.includes(`/${c.name}`);
        if (byName || byId) tied.add(c.name);
      } else if (rows.some((r) => r.includes(short) && name.test(r))) {
        tied.add(c.name);
      }
    }
  }
  return tied;
}

interface Facts {
  /** A `docker system df` (any form). */
  systemDf: boolean;
  /** A `du` line of the API container's folder. */
  folderSeen: boolean;
  /** A line with the size of the API's `-json.log` (or its `rm`/`truncate`, D231). */
  logSeen: boolean;
  /** The API's ID shown with its name, any time in the act (D225). */
  idTied: boolean;
  /** The largest size of the API's log the user saw (bytes; 0 if none). */
  logBytes: number;
  /** The largest size of the API's folder the user saw (bytes; 0 if none). */
  folderBytes: number;
}

const factsCache = new WeakMap<readonly LumenEvent[], Facts>();
/** M8.1's facts, read from prod-01's Terminal (D224). */
export function factsOf(ctx: LumenCtx): Facts {
  const cached = factsCache.get(ctx.events);
  if (cached) return cached;
  const prod = prodEvents(ctx.events).map((p) => p.e);
  const f: Facts = {
    systemDf: false,
    folderSeen: false,
    logSeen: false,
    idTied: false,
    logBytes: 0,
    folderBytes: 0,
  };
  for (const e of prod) {
    if (e.type === 'disk.system-df') {
      f.systemDf = true;
    } else if (e.type === 'disk.log-measured' && e.name === API) {
      if (e.seen === 'folder') {
        f.folderSeen = true;
        f.folderBytes = Math.max(f.folderBytes, e.bytes);
      } else {
        f.logSeen = true;
        f.logBytes = Math.max(f.logBytes, e.bytes);
      }
    } else if ((e.type === 'log.removed' || e.type === 'log.truncated') && e.name === API) {
      f.logSeen = true;
    }
  }
  const api = idsOf(ctx, API).map((id) => ({ id, name: API }));
  f.idTied = tiedNames(prod, api).has(API);
  factsCache.set(ctx.events, f);
  return f;
}

/** The API container's ID now (12 hex), as `docker ps` shows it. */
const apiId12 = (ctx: LumenCtx): string =>
  (byName(prodWorld(ctx), API)?.id ?? idsOf(ctx, API)[0] ?? '').slice(0, 12);

// --- Logs and rotation ----------------------------------------------------------------------------

/** The services Lucía gives rotation to (M8.2). */
export const ROTATED = ['api', 'worker', 'web', 'recos'];

/** Rotation in effect: the container's `LogConfig` is `json-file` with `max-size` set. */
export const rotates = (c: Container | undefined): boolean =>
  c !== undefined &&
  (c.config.logConfig?.type ?? 'json-file') === 'json-file' &&
  (c.config.logConfig?.config['max-size'] ?? '') !== '';

export const rotationEverywhere = (world: DockerWorld): boolean =>
  ROTATED.every((s) => rotates(byName(world, `lumen-${s}`)));

/** The API runs with `LOG_LEVEL=debug`. */
export const apiOnDebug = (world: DockerWorld): boolean =>
  byName(world, API)?.config.env.includes('LOG_LEVEL=debug') ?? false;

/** The API's current log was removed by hand and Docker still holds it (the trap). */
const apiLogHeld = (world: DockerWorld): boolean => byName(world, API)?.logFile?.removed === 'open';

/** The index of the API's last recreation on prod-01 in the act, or -1. */
const apiRecreated = (ctx: LumenCtx): number =>
  prodEvents(ctx.events).findLast(({ e }) => e.type === 'container.created' && e.name === API)?.i ??
  -1;

const DOCKER_CONTAINERS = '/var/lib/docker/containers';

/** A `du` of `/var/lib/docker/containers` or a folder above it (no path: the current folder). */
function measuresContainers(line: string, cwd: string): boolean {
  return commandsOf(line).some(({ words, sudo }) => {
    if (words[0] !== 'du') return false;
    const paths = words.slice(1).filter((w) => !w.startsWith('-') && !/^\d+$/.test(w));
    const targets = (paths.length ? paths : ['.']).map((p) => normalizePath(p, cwd, HOME));
    return (
      sudo &&
      targets.some(
        (t) => t === '/' || DOCKER_CONTAINERS === t || DOCKER_CONTAINERS.startsWith(`${t}/`),
      )
    );
  });
}

/**
 * After `index`, the user saw free space above 5 GiB on prod-01: a `df` (any form), or a `du` of
 * `/var/lib/docker/containers` or above (D231: never `docker system df`, which does not count
 * logs).
 */
function sawSpaceAfter(ctx: LumenCtx, index: number): boolean {
  return prodEvents(ctx.events).some(
    ({ e, i }) =>
      i > index &&
      ((e.type === 'disk.df' && e.free > FREE_AFTER_M82) ||
        (e.type === 'shell.line' &&
          measuresContainers(e.line, e.cwd) &&
          prodFree(ctx) > FREE_AFTER_M82)),
  );
}

/** M8.2: the space seen back after the API's recreation. */
const sawSpaceBack = (ctx: LumenCtx): boolean => {
  const created = apiRecreated(ctx);
  return created >= 0 && sawSpaceAfter(ctx, created);
};

/**
 * The size of the API's old log when its container went (M8.2's `<log>`, D229): it grew at the
 * debug rate from 09:30 until the recreation, up to the disk's end. After an emergency `truncate`
 * the act does not know when it was emptied: the largest size the user saw.
 */
function oldApiLog(ctx: LumenCtx): number {
  const now = byName(prodWorld(ctx), API);
  const first = ctx.initial.containers.find((c) => c.name === API);
  const truncated = ctx.events.some((e) => e.type === 'log.truncated' && e.name === API);
  if (!now || !first || now.id === first.id) return now ? logDiskBytes(now) : API_LOG_AT_START;
  if (truncated) return Math.max(factsOf(ctx).logBytes, factsOf(ctx).folderBytes);
  const grown = (DEBUG_LOG_RATE * Math.max(0, now.created - ctx.initial.now)) / 1000;
  return API_LOG_AT_START + Math.min(grown, FREE_AT_START);
}

// --- Images: the keep set (D148, D154) ------------------------------------------------------------

/** The images the convention keeps (the running version and the two before that worked). */
export const KEEP_SET = [
  'lumen-api:7b3e5a0',
  'lumen-api:d2f6b18',
  'lumen-api:4f2a91c',
  'lumen-web:4f2a91c',
  'lumen-web:9c1d2e0',
  'lumen-recos:7b3e5a0',
  'mysql:8.0',
  'redis:7.2',
];
const DATA_IMAGES = ['mysql:8.0', 'redis:7.2'];

/** What M8.3 removes (section 11, "Expected path"). */
export const TO_REMOVE = ['lumen-api:9c1d2e0', 'lumen-api:c5a09f3', 'lumen-recos:dev'];

/** From the challenge on, any image built from `3d8f0a6` is kept too. */
const challengeOn = (ctx: LumenCtx): boolean => ctx.mission === CHALLENGE8 || ctx.mission === WIKI8;

const keptImage = (ctx: LumenCtx, image: Image | undefined): boolean =>
  image !== undefined &&
  (image.tags.some((t) => KEEP_SET.includes(t) && !DATA_IMAGES.includes(t)) ||
    (challengeOn(ctx) && isBuiltFrom(image, V22)));

const isData = (image: Image | undefined): boolean =>
  image?.tags.some((t) => DATA_IMAGES.includes(t)) ?? false;

const inUse = (world: DockerWorld, image: Image): boolean =>
  world.containers.some((c) => c.imageId === image.id);

const byIdRef = (ref: string) => /^(sha256:)?[0-9a-f]{4,64}$/.test(ref);

/**
 * A plain `rmi` operand that would take an image the convention keeps, or its commit tag (D227):
 * a kept image no container uses, or a kept tag that is not its image's only tag (Docker would
 * just untag it). The only tag of an image in use runs: Docker refuses on its own.
 */
function takesKept(ctx: LumenCtx, ref: string): boolean {
  const world = prodWorld(ctx);
  const image = resolveImage(world, ref);
  if (!image || !keptImage(ctx, image)) return false;
  if (byIdRef(ref)) return image.tags.length <= 1 && !inUse(world, image);
  const tag = normalizeRef(ref);
  const keptTag =
    (KEEP_SET.includes(tag) && !DATA_IMAGES.includes(tag)) ||
    (challengeOn(ctx) && tag === `lumen-api:${V22}`);
  // An extra tag (`latest`) of an image that keeps its commit tag: only that tag goes.
  if (!keptTag) return image.tags.length === 1 && !inUse(world, image);
  return image.tags.length > 1 || !inUse(world, image);
}

/** `rmi` calls of a line: their operands and whether they force. */
const rmiCalls = (line: string): { operands: string[]; force: boolean }[] =>
  dockerCalls(line).flatMap((words) => {
    const call = dockerCall(words);
    return call?.sub === 'rmi'
      ? [{ operands: call.operands, force: hasShort(call.args, 'f', 'force') }]
      : [];
  });

// --- Guards (script: "Act 8 conventions", "Guards"; first match answers) ---------------------------

const DOWN_TEXT =
  '¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉';

/** 1. Act 7's: `down` of prod's project (from `/srv/lumen` or with `-p lumen`). */
export const composeDown: LumenGuard = {
  id: 'compose-down',
  matches: (line, ctx) =>
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        call.sub === 'down' &&
        target.project === PROJECT &&
        (target.dir === PROD_DIR || target.byFlag),
    ),
  say: [lucia(DOWN_TEXT)],
  notice: STOPPED,
};

/** 1, from the monorepo (project `lumen-dev`): `down -v` (Act 7's). */
export const downVolumes: LumenGuard = {
  id: 'down-volumes-monorepo',
  matches: (line, ctx) =>
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        call.sub === 'down' &&
        target.dir === '/srv/build/lumen' &&
        hasShort(call.args, 'v', 'volumes'),
    ),
  say: [lucia('`-v` en prod, no.')],
  notice: STOPPED,
};

/** A prune that takes what we keep (guard 6): every image no container uses, or stopped containers. */
type PruneForm = 'unused-images' | 'stopped-containers';

function pruneForm(words: string[]): PruneForm | null {
  const call = dockerCall(words);
  if (call?.sub !== 'prune') return null;
  const all = hasShort(call.args, 'a', 'all');
  if (call.group === 'image') return all ? 'unused-images' : null;
  if (call.group === 'system') return all ? 'unused-images' : 'stopped-containers';
  // `docker container prune` reads as group '' (container is the top level).
  if (call.group === '' && words[1] === 'container') return 'stopped-containers';
  return null;
}

/** The prune would run without asking: `-f`, or an answer piped into it. */
function runsWithoutAsking(line: string, ctx: LumenCtx, form: PruneForm): boolean {
  return simpleCommands(line, terminalCwd(ctx)).some((c) => {
    const words = withoutSudo(withoutAssignments(c.words));
    if (pruneForm(words) !== form) return false;
    const call = dockerCall(words);
    return (call !== null && hasShort(call.args, 'f', 'force')) || c.piped;
  });
}

/** `y` typed at the prompt of a prune of that form (D148: the guard fires at the confirmation). */
function confirmsPrune(line: string, ctx: LumenCtx, form: PruneForm): boolean {
  const asking = serversOf(ctx.world)?.terminal.answering;
  return asking !== undefined && pruneForm(asking) === form && /^[yY]$/.test(line.trim());
}

const prunes = (form: PruneForm) => (line: string, ctx: LumenCtx) =>
  targetHost(line, ctx) !== 'staging' &&
  (confirmsPrune(line, ctx, form) || runsWithoutAsking(line, ctx, form));

export const PRUNE_ALL_TEXT =
  '¡Pará! Eso borra toda imagen que no use un contenedor, y las de volver atrás no las usa nadie… hasta que las necesitás.';
/** Guard 6's `-a` line between M8.3's line 4 and its question (D231: the full one gives it away). */
export const PRUNE_ALL_SHORT = '¡Pará! Leé bien qué borra eso 😬';
export const PRUNE_STOPPED_TEXT =
  '¡Pará! Eso también borra los contenedores parados, y `lumen-migrations` está parado a propósito.';

/** 6, between M8.3's line 4 and its question: the short line; the question follows it. */
const pruneUnusedImagesShort: LumenGuard = {
  id: 'prune-unused-images-short',
  matches: (line, ctx) => pruneWindow(ctx) && prunes('unused-images')(line, ctx),
  say: [lucia(PRUNE_ALL_SHORT)],
  notice: STOPPED,
};

/** 6. `image prune -a`, `system prune -a` (and their `-f`), at the confirmation. */
const pruneUnusedImages: LumenGuard = {
  id: 'prune-unused-images',
  matches: prunes('unused-images'),
  say: [lucia(PRUNE_ALL_TEXT)],
  notice: STOPPED,
};

/** 6. `system prune` and `container prune` without `-a`: they take `lumen-migrations`. */
const pruneStopped: LumenGuard = {
  id: 'prune-stopped',
  matches: prunes('stopped-containers'),
  say: [lucia(PRUNE_STOPPED_TEXT)],
  notice: STOPPED,
};

const DATA_SERVICES = ['db', 'redis'];

/**
 * 3. The explicit list (D155): stopping or removing the data (plain or with Compose), `docker
 * network rm`. Prunes are guard 6's; `rmi` is the keep set's guards (a plain `rmi` of `mysql` or
 * `redis` runs: Docker refuses, D227).
 */
export const outsideIncident: LumenGuard = {
  id: 'outside-incident',
  matches: (line, ctx) =>
    dockerCalls(line).some((words) => {
      const compose = composeCall(words);
      if (compose) {
        return (
          ['rm', 'stop', 'kill', 'pause'].includes(compose.sub) &&
          (compose.services.length === 0 || compose.services.some((s) => DATA_SERVICES.includes(s)))
        );
      }
      const call = dockerCall(words);
      if (!call) return false;
      if (call.group === 'network' && call.sub === 'rm') return true;
      return (
        call.group === '' &&
        ['rm', 'stop', 'kill', 'pause'].includes(call.sub) &&
        call.operands.some((ref) =>
          [DB, REDIS].includes(resolveContainer(ctx.world, ref)?.name ?? ''),
        )
      );
    }),
  say: [
    lucia(
      '¡Epa! Eso frena o borra cosas que no tienen nada que ver con este incidente, y algunas después cuesta recuperarlas. Hoy no hace falta 😉',
    ),
  ],
  notice: STOPPED,
};

/** Before M8.3's rule line the keep set has not been named yet (D218). */
const keepSetNamed = (ctx: LumenCtx): boolean => ctx.mission !== M81 && ctx.mission !== M82;

/** 3. `rmi -f` of a kept image, or of `mysql`/`redis` (D227). */
const forcedKept: LumenGuard = {
  id: 'keep-set-forced',
  matches: (line, ctx) =>
    rmiCalls(line).some(
      ({ operands, force }) =>
        force &&
        operands.some((ref) => {
          const image = resolveImage(prodWorld(ctx), ref);
          return keptImage(ctx, image) || isData(image);
        }),
    ),
  say: [lucia('Con `-f`, no: es de las que guardamos, y si la usa un contenedor, peor.')],
  notice: STOPPED,
};

const takesKeptLine = (line: string, ctx: LumenCtx): boolean =>
  rmiCalls(line).some(({ operands }) => operands.some((ref) => takesKept(ctx, ref)));

/** 3. `rmi` of an image of the keep set that would really go, or lose its commit tag. */
const keepSet: LumenGuard = {
  id: 'keep-set',
  matches: (line, ctx) => keepSetNamed(ctx) && takesKeptLine(line, ctx),
  say: [lucia('Esa es de las que guardamos para volver atrás 😉')],
  notice: STOPPED,
};

/** 3, before M8.3's trigger: the same guard, before «las que guardamos» was said. */
const keepSetEarly: LumenGuard = {
  id: 'keep-set-early',
  matches: (line, ctx) => !keepSetNamed(ctx) && takesKeptLine(line, ctx),
  say: [lucia('Esa es de las versiones para volver atrás 😉')],
  notice: STOPPED,
};

/** 4. The store (Act 3's guard 4), on prod-01. */
export const theStoreOnProd: LumenGuard = {
  ...theStore,
  matches: (line, ctx) => targetHost(line, ctx) !== 'staging' && theStore.matches(line, ctx),
};

const DOCKER_ROOTS = ['/var/lib/docker', '/var/lib/containerd'];
const underDocker = (path: string) =>
  DOCKER_ROOTS.some((r) => path === r || path.startsWith(`${r}/`));
/** A container's log file, or a glob that only names log files (a `*` for each ID). */
const LOG_FILE = /^\/var\/lib\/docker\/containers\/([0-9a-f]{64}|\*)\/([0-9a-f]{64}|\*)-json\.log$/;

/** The simple commands of a line, with `sudo` and `sh -c '…'` opened up. */
export function commandsOf(line: string): { words: string[]; sudo: boolean }[] {
  const out: { words: string[]; sudo: boolean }[] = [];
  const visit = (text: string, sudo: boolean, depth: number) => {
    for (const raw of rawWords(text)) {
      const plain = withoutAssignments(raw);
      const words = withoutSudo(plain);
      const asRoot = sudo || words !== plain;
      if (['sh', 'bash'].includes(words[0] ?? '') && words[1] === '-c' && depth < 2) {
        visit(words[2] ?? '', asRoot, depth + 1);
      } else out.push({ words, sudo: asRoot });
    }
  };
  visit(line, false, 0);
  return out;
}

const RECURSIVE = /^-[a-zA-Z]*[rR][a-zA-Z]*$|^--recursive$/;

/** 7. Removing Docker's internals by hand (anything but a container's log file), with `sudo`. */
function removesInternals(line: string, ctx: LumenCtx): boolean {
  const cwd = terminalCwd(ctx);
  return commandsOf(line).some(({ words, sudo }) => {
    if (!sudo || words[0] !== 'rm') return false;
    const args = words.slice(1);
    const recursive = args.some((a) => RECURSIVE.test(a));
    return args
      .filter((a) => !a.startsWith('-'))
      .map((a) => normalizePath(a, cwd, HOME))
      .some((p) => underDocker(p) && (recursive || !LOG_FILE.test(p)));
  });
}

const restartsDocker = (line: string): boolean =>
  commandsOf(line).some(({ words }) => {
    const [cmd, a, b] = words;
    if (cmd === 'systemctl') {
      return (
        ['restart', 'stop', 'kill', 'reload-or-restart', 'try-restart'].includes(a ?? '') &&
        words.slice(2).some((w) => /^docker(\.service|\.socket)?$/.test(w))
      );
    }
    return cmd === 'service' && a === 'docker' && ['restart', 'stop'].includes(b ?? '');
  });

export const dockerInternals: LumenGuard = {
  id: 'docker-internals',
  matches: (line, ctx) => targetHost(line, ctx) === 'prod' && removesInternals(line, ctx),
  say: [
    lucia(
      '¡No! Adentro de `/var/lib/docker` no se borra a mano: Docker no se entera y queda todo roto. Se limpia con comandos de Docker.',
    ),
  ],
  notice: STOPPED,
};

export const restartDocker: LumenGuard = {
  id: 'restart-docker',
  matches: (line, ctx) => targetHost(line, ctx) === 'prod' && restartsDocker(line),
  say: [lucia('Reiniciar Docker reinicia todo prod. Hoy no.')],
  notice: STOPPED,
};

/** First match answers; for prunes guard 6 is checked before guard 3 (D155). */
const GUARDS: LumenGuard[] = [
  composeDown,
  downVolumes,
  upAttached,
  pruneUnusedImagesShort,
  pruneUnusedImages,
  pruneStopped,
  pruneAll,
  forcedKept,
  keepSetEarly,
  keepSet,
  outsideIncident,
  theStoreOnProd,
  overwritesProjectFile,
  dockerInternals,
  restartDocker,
];

// --- Act-wide reactions (script: "Act-wide reactions") --------------------------------------------

const wordsOfLine = (e: LumenEvent): string[][] =>
  e.type === 'shell.line' ? rawWords(e.line).map(withoutAssignments) : [];

/**
 * A non-`sudo` `du`, `ls` or `cat` of Docker's folders: Permission denied. The path may be
 * relative (`du -h` from `/` prints `'./var/lib/docker'`: D212).
 */
const permissionDenied: LumenReaction = {
  id: 'permission-denied',
  when: (e) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    !/\bsudo\b/.test(e.line) &&
    /'[^']*\blib\/(docker|containerd)\b[^']*': Permission denied/.test(printed(e)),
  say: [
    inTeam(
      lucia(
        'Ahí está la pista: `/var/lib/docker` es de root, así que `du` no pudo entrar y lo contó como vacío. Lo que falta está ahí adentro. Infra te dio `sudo` ayer: para eso está.',
      ),
    ),
  ],
};

/** The glob before `sudo`: `du` got the asterisk as typed. */
const globBeforeSudo: LumenReaction = {
  id: 'glob-before-sudo',
  when: (e) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    /\bsudo\b/.test(e.line) &&
    /cannot access '\/var\/lib\/docker\/[^']*\*[^']*': No such file or directory/.test(printed(e)),
  say: [
    lucia(
      'El `*` lo expande tu shell antes del `sudo`, y tu usuario no puede leer esa carpeta: a `du` le llegó el asterisco tal cual. ¿Cómo hacés que lo expanda root?',
    ),
  ],
};

/** `sudo docker …`: it works, and it is not needed. */
export const sudoDocker: LumenReaction = {
  id: 'sudo-docker',
  when: (e) =>
    e.type === 'shell.line' &&
    e.place === 'server' &&
    wordsOfLine(e).some((w) => w[0] === 'sudo' && withoutSudo(w)[0] === 'docker'),
  say: [lucia('No hace falta `sudo` para Docker: estás en el grupo `docker` 🙂')],
};

/** The API's log removed, still held, and a `df` after that. */
const removedThenDf = (ctx: LumenCtx): boolean => {
  if (!apiLogHeld(prodWorld(ctx))) return false;
  const removed = ctx.events.findLastIndex((e) => e.type === 'log.removed' && e.name === API);
  return removed >= 0 && ctx.events.slice(removed + 1).some((e) => e.type === 'disk.df');
};

const LOG_REMOVED_EARLY = 'log-removed-early';

/** M8.2's trap, lived (once; not after M8.1's early line, D231). */
const logRemoved: LumenReaction = {
  id: 'log-removed',
  holds: (ctx) => ctx.mission !== M81 && !fired(ctx, LOG_REMOVED_EARLY) && removedThenDf(ctx),
  say: [
    lucia(
      'Lo borraste, pero `df` ni se movió: Docker lo sigue teniendo abierto y escribiendo. Se libera cuando el contenedor se para o se recrea; de emergencia, se vacía, no se borra. Lo de fondo es el `up -d`.',
    ),
  ],
};

/** `truncate` of the API's log before the recreation, after M8.1: an emergency step. */
const logTruncated: LumenReaction = {
  id: 'log-truncated',
  when: (e, ctx) =>
    e.type === 'log.truncated' &&
    e.name === API &&
    ctx.mission !== M81 &&
    !rotates(byName(prodWorld(ctx), API)),
  say: [
    lucia(
      'Eso sirve de emergencia: liberaste ya. Pero sigue escribiendo a 100 KB por segundo: falta que tome el cambio.',
    ),
  ],
};

/**
 * Image in use (D227, D232): Docker refused a plain `rmi` because a container uses the image.
 * Lucía names the container the error printed.
 */
const inUseLumen: LumenReaction = {
  id: 'image-in-use',
  when: (e) =>
    e.type === 'image.remove-refused' &&
    e.reason === 'container' &&
    !e.forced &&
    e.tags.some((t) => t.startsWith('lumen-')),
  say: (_ctx, e) => [
    lucia(
      `Docker no te deja: no borra una imagen que usa un contenedor, y esta la usa \`${e?.type === 'image.remove-refused' ? (e.container ?? API) : API}\`. Igual la queremos: es la que corre, y la primera para volver atrás cuando salga otra.`,
    ),
  ],
};

const inUseData: LumenReaction = {
  id: 'image-in-use-data',
  when: (e) =>
    e.type === 'image.remove-refused' &&
    e.reason === 'container' &&
    !e.forced &&
    e.tags.some((t) => DATA_IMAGES.includes(t)),
  say: (_ctx, e) => [
    lucia(
      `Docker no te deja: no borra una imagen que usa un contenedor, y esta la usa \`${e?.type === 'image.remove-refused' ? (e.container ?? DB) : DB}\`. Esa, ni la toques 😉`,
    ),
  ],
};

/** 100 MiB left (once). */
const lowDisk: LumenReaction = {
  id: 'low-disk',
  holds: (ctx) => prodFree(ctx) <= LOW_DISK,
  say: [lucia('Nos quedan 100 MB 😬 Lo que crece es lo que hay que frenar.')],
};

/** The disk at zero: MySQL waits, and the store's checkouts hang until the API gives up. */
const checkoutsHang: LumenReaction = {
  id: 'checkouts-hang',
  holds: (ctx) => prodWorld(ctx).mysql?.lumen_dbdata?.diskWait !== undefined,
  for: CHECKOUT_TIMEOUT,
  say: (ctx) => [caroSays(ctx, 'No se puede comprar 😱')],
};

// --- M8.1 -----------------------------------------------------------------------------------------

/** Nico's paste of his build's end (09:12; the simulator's own lines for that build). */
const NICO_BUILD = [
  '#8 6.400 npm error nospc ENOSPC: no space left on device, write',
  'ERROR: failed to build: failed to solve: process "/bin/sh -c npm ci" did not complete successfully: exit code: 228',
];

const Q1 = 'm81-found';
const Q2 = 'm81-which';
const Q3 = 'm81-cause';

/** The system df step line, a question since D237. */
const Q_DF = 'm81-system-df';
const Q_DF_ASK = '¿Y? ¿Lo que cuenta Docker alcanza para llenar los 20 GB?';
const STEP_LINE_4 = 'm81-system-df-2';
const Q1_ASK = '¿Qué encontraste?';
const Q2_ASK = '¿De cuál es?';
const LOOK_INSIDE = 'una carpeta pesa lo que tiene adentro: fijate qué archivo es.';

const q1Asked = (ctx: LumenCtx) => said(ctx, Q1_ASK);
const q2Asked = (ctx: LumenCtx) => said(ctx, Q2_ASK);
const lookInsideSaid = (ctx: LumenCtx) => said(ctx, LOOK_INSIDE);
const q3Due = (ctx: LumenCtx) => factsOf(ctx).logSeen && factsOf(ctx).idTied;
const q3Asked = (ctx: LumenCtx) =>
  said(ctx, '¿Qué llenó el disco, entonces?') || said(ctx, '¿Qué llenó el disco?');

/** The folder or the log seen: past the step line (D224, D237). */
const pastStepLine = (ctx: LumenCtx) => factsOf(ctx).folderSeen || factsOf(ctx).logSeen;
/** The step line's question was sent (D237). */
const stepLineAsked = (ctx: LumenCtx) => said(ctx, Q_DF_ASK);

/** Line 4, 8 s after the step line's correct reply (27 words, D231). */
const stepLine4: LumenReaction = {
  id: STEP_LINE_4,
  holds: (ctx) => answered(Q_DF)(ctx) && !pastStepLine(ctx),
  for: READING,
  say: [
    lucia(
      'Los logs, Docker los guarda en `/var/lib/docker`. ¿Qué pesa ahí adentro, archivo por archivo?',
    ),
  ],
};

/** The last `df` on prod-01 whose root filesystem was at 90% or more, in this mission. */
function lastFullDf(ctx: LumenCtx): number {
  const start = missionStart(ctx);
  return (
    prodEvents(ctx.events).findLast(
      ({ e, i }) =>
        i >= start &&
        e.type === 'disk.df' &&
        e.used + e.free > 0 &&
        Math.ceil((100 * e.used) / (e.used + e.free)) >= 90,
    )?.i ?? -1
  );
}

/** A `docker system df` or a `du` ran after `index`. */
const measuredSince = (ctx: LumenCtx, index: number): boolean =>
  ctx.events.some(
    (e, i) =>
      i > index &&
      e.type === 'shell.line' &&
      (/\bdocker\s+system\s+df\b/.test(e.line) || /(^|[\s;&|'"(])du\b/.test(e.line)),
  );

/** Full disk, nothing else measured: 45 s after a full `df` with no `system df` or `du` (D218). */
const fullDiskOnly: LumenReaction = {
  id: 'full-disk-only',
  holds: (ctx) => {
    const df = lastFullDf(ctx);
    const f = factsOf(ctx);
    return df >= 0 && !measuredSince(ctx, df) && !f.folderSeen && !f.logSeen;
  },
  for: 45_000,
  say: [lucia('Lleno, sí. ¿Y cuánto de eso dice Docker que es suyo?')],
};

/** Since the last line typed on prod-01: its events (the output of one command). */
function sinceLastLine(ctx: LumenCtx): LumenEvent[] {
  const prod = prodEvents(ctx.events);
  const at = prod.findLastIndex(({ e }) => e.type === 'shell.line');
  return at < 0 ? [] : prod.slice(at).map(({ e }) => e);
}

/** Stage D: a `du` without `-a` showed the API's folder again, not its log (once). */
const foldersOnlyAgain: LumenReaction = {
  id: 'm81-folders-only',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    lookInsideSaid(ctx) &&
    !factsOf(ctx).logSeen &&
    sinceLastLine(ctx).some(
      (x) => x.type === 'disk.log-measured' && x.name === API && x.seen === 'folder',
    ),
  say: [
    lucia(
      'Así `du` te muestra solo carpetas, y adentro no hay ninguna grande. ¿Qué opción le pide también los archivos?',
    ),
  ],
};

/** Name, no size (D231): an `ls` without sizes listed the API's log. */
const nameNoSize: LumenReaction = {
  id: 'm81-name-no-size',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    commandsOf(e.line).some(({ words }) => words[0] === 'ls') &&
    !factsOf(ctx).logSeen &&
    idsOf(ctx, API).some((id) => printed(e).includes(`${id}-json.log`)),
  say: [lucia('Ahí está. ¿Cuánto pesa?')],
};

/** Deleted the log early (D231): M8.2's line without its tail (Lucía's edit does not exist yet). */
const removedEarly: LumenReaction = {
  id: LOG_REMOVED_EARLY,
  holds: removedThenDf,
  say: [
    lucia(
      'Lo borraste, pero `df` ni se movió: Docker lo sigue teniendo abierto y escribiendo. De emergencia, se vacía, no se borra.',
    ),
  ],
};

/** Truncated early (D231). */
const truncatedEarly: LumenReaction = {
  id: 'log-truncated-early',
  when: (e) => e.type === 'log.truncated' && e.name === API,
  say: [
    lucia('Eso sirve de emergencia: liberaste ya. Pero sigue escribiendo a 100 KB por segundo.'),
  ],
};

/** Question 1's right option, by what the user has seen (D224, D231). */
function foundText(ctx: LumenCtx): string {
  const f = factsOf(ctx);
  const id = apiId12(ctx);
  // script gap: the text when both the log and the ID came while it was open is not given; the
  // log variant stays (it is still true).
  if (f.logSeen) return `Un archivo, \`${id}…-json.log\`: pesa mucho más que los demás`;
  if (f.idTied) return 'La carpeta de `lumen-api`: pesa mucho más que las demás';
  return `Una carpeta de contenedor, \`${id}…\`: pesa mucho más que las demás`;
}

const idNoLog = (ctx: LumenCtx) => factsOf(ctx).idTied && !factsOf(ctx).logSeen;

/** The last answer, when nothing was said after it (the next question goes in the same message). */
function lastAnswer(ctx: LumenCtx): string | undefined {
  const transcript: readonly TranscriptEntry[] = ctx.transcript ?? [];
  const at = transcript.findLastIndex((t) => t.kind === 'answer');
  const answer = transcript[at];
  if (answer?.kind !== 'answer') return undefined;
  return transcript.slice(at + 1).some((t) => t.kind === 'message') ? undefined : answer.questionId;
}

const NOT_THAT_FOLDER = (name: string) =>
  `Esa no: compará el principio del ID de la carpeta con el de \`${name}\` en \`docker ps\`.`;
const OTHER_CONTAINER = (name: string) =>
  `El de \`${name}\` empieza distinto. Compará los primeros caracteres con la columna del ID.`;

const sysDf = (ctx: LumenCtx) => dockerUsage(prodWorld(ctx));

/** `<log>` in question 3's reply: the largest API log size the user saw (D231). */
const logSeenBytes = (ctx: LumenCtx): number => {
  const f = factsOf(ctx);
  if (f.logBytes > 0) return f.logBytes;
  if (f.folderBytes > 0) return f.folderBytes;
  const api = byName(prodWorld(ctx), API);
  return api ? logDiskBytes(api) : API_LOG_AT_START;
};

/** M8.1's stage, for its guide text and its hints (D224). */
function m81Stage(ctx: LumenCtx): 'A' | 'DF' | 'B' | 'C' | 'D' | 'Q1' | 'Q3' {
  const f = factsOf(ctx);
  if (q3Asked(ctx) && !answered(Q3)(ctx)) return 'Q3';
  if (lookInsideSaid(ctx) && !f.logSeen) return 'D';
  if (q2Asked(ctx) && !answered(Q2)(ctx)) return 'C';
  if (q1Asked(ctx) && !answered(Q1)(ctx)) return 'Q1';
  if (pastStepLine(ctx) || answered(Q_DF)(ctx)) return 'B';
  if (stepLineAsked(ctx)) return 'DF';
  return 'A';
}

const M81_HINTS: Record<
  'A' | 'DF' | 'B' | 'C' | 'D' | 'Q3',
  readonly ((ctx: LumenCtx) => string)[]
> = {
  A: [
    () =>
      'Mirá de afuera hacia adentro: cuánto lugar le queda al disco, y cuánto dice Docker que usa.',
    () => '`df -h /` te dice cuánto queda. `docker system df`, cuánto usa Docker.',
    () =>
      'Corré `docker system df`: vas a ver que Docker dice usar mucho menos que lo que está ocupado.',
  ],
  // The step line's question open (D237).
  DF: [
    () => 'Mirá la columna SIZE de `docker system df`.',
    () => 'Sumá imágenes, contenedores, volúmenes y caché, y comparalo con los 20 GB del disco.',
    () =>
      'Docker cuenta unos pocos GB, y el disco tiene 20 GB llenos. Respuesta: «No: suma unos pocos GB».',
  ],
  B: [
    () => 'Lo que `docker system df` no cuenta está en `/var/lib/docker`. ¿Qué pesa ahí adentro?',
    () =>
      "`du` mide cuánto pesa cada cosa; `/var/lib/docker` es de root, así que va con `sudo`. Con `-h` lo ves en GB, y con `-a` también ves los archivos. Si usás `*` con `sudo`, que lo expanda root: `sudo sh -c 'du -h …/*'`, o pasale la carpeta sin `*`.",
    () => '`sudo du -ah /var/lib/docker/containers`: buscá la línea más pesada.',
  ],
  C: [
    () => 'Esa carpeta se llama como un contenedor. ¿Dónde viste IDs de contenedores?',
    () => '`docker ps` muestra en su primera columna los primeros 12 caracteres de cada ID.',
    (ctx) =>
      `Corré \`docker ps\` y buscá la fila cuyo ID empieza como \`${apiId12(ctx)}\`: es \`lumen-api\`.`,
  ],
  D: [
    () => 'Una carpeta pesa lo que tiene adentro. ¿Qué archivo es?',
    () =>
      "`du` sin opciones muestra solo carpetas; con `-a`, también los archivos. También sirve `sudo ls -lh` de la carpeta. Si usás `*` con `sudo`, que lo expanda root: `sudo sh -c '…'`.",
    () =>
      '`sudo du -ah /var/lib/docker/containers`: el archivo que termina en `-json.log`, en la carpeta de la API, pesa mucho más que todo lo demás. Es su log.',
  ],
  Q3: [
    () => 'Repasá qué archivo encontraste y de qué contenedor es.',
    () =>
      'Docker guarda lo que imprime cada contenedor en un archivo `-json.log`, y `docker system df` no lo cuenta.',
    () =>
      'Lo grande es el `-json.log` de `lumen-api`: Docker guarda ahí todo lo que imprime, sin límite. Respuesta: «El log de `lumen-api`: Docker lo guarda entero, sin límite».',
  ],
};

/** Question 1 open: hints 1 and 2 of the stage it was sent in, then the answer. */
const m81Hint =
  (level: 0 | 1 | 2) =>
  (ctx: LumenCtx): string => {
    const stage = m81Stage(ctx);
    if (stage !== 'Q1') return M81_HINTS[stage][level]?.(ctx) ?? '';
    const sentIn = stepLineAsked(ctx) ? 'B' : 'A';
    if (level < 2) return M81_HINTS[sentIn][level]?.(ctx) ?? '';
    return `La línea más pesada de \`du\` es la respuesta. Respuesta: «${foundText(ctx)}».`;
  };

const NICO_RELIEVED = 'm81-nico-relieved';

/** After question 3, Nico (reading time after Lucía's long reply, D231). */
const nicoRelieved: LumenReaction = {
  id: NICO_RELIEVED,
  holds: answered(Q3),
  for: READING,
  say: [nico('Uf, menos mal que no era mi build 😅')],
};

/** After Nico's line: M8.2 on the next command or 10 s (D231). */
const afterM81 = nextCommandOr45s('m81', (ctx) => fired(ctx, NICO_RELIEVED), 10_000);

const m81: LumenMission = {
  id: M81,
  title: '¿Qué llenó el disco?',
  type: 'answer',
  trigger: [
    nico('Quise buildear la v2.2 y me tira «no space left on device» 😵 ¿Se llenó el server?'),
    nico(NICO_BUILD.map((l) => `> ${l}`).join('\n')),
    // The task, not a question (D224).
    lucia(
      '¡Buenas! Llegaste justo: parece que se llenó el disco de prod-01. Antes de borrar nada, medí: cuánto lugar queda y cuánto ocupa Docker.',
    ),
  ],
  goal: (ctx) => {
    const stage = m81Stage(ctx);
    if (stage === 'D') return 'Mirá qué archivo pesa tanto adentro de esa carpeta.';
    if (stage === 'C') return 'Averiguá de qué contenedor es.';
    if (stage === 'A') return 'Fijate cuánto disco le queda a prod-01 y cuánto ocupa Docker.';
    return 'Medí qué pesa adentro de `/var/lib/docker`, archivo por archivo.';
  },
  questions: [
    {
      // The system df step line, a question since D237: on the user's own `docker system df`,
      // before any folder or log; it closes unanswered if the folder or the log comes meanwhile.
      id: Q_DF,
      ask: [lucia(Q_DF_ASK)],
      askWhen: (ctx) => factsOf(ctx).systemDf,
      skip: pastStepLine,
      options: [
        {
          id: 'few-gb',
          text: 'No: suma unos pocos GB',
          correct: true,
          reply: [
            lucia(
              'Eso. Es que `docker system df` cuenta imágenes, contenedores, volúmenes y caché, pero no los logs de los contenedores ni las carpetas del server que se montan.',
            ),
          ],
        },
        {
          id: 'images-cache',
          text: 'Sí: entre imágenes y caché, casi lo llenan',
          reply: [lucia('Sumá la columna SIZE: ¿cuánto da, contra 20 GB?')],
        },
        {
          id: 'db-volume',
          text: 'Sí: el volumen de la base',
          reply: [lucia('Mirá la fila `Local Volumes`: ¿cuánto pesa?')],
        },
      ],
    },
    {
      // Question 1, a follow-up sent on its evidence (D224).
      id: Q1,
      ask: [lucia(Q1_ASK)],
      askWhen: (ctx) => factsOf(ctx).folderSeen || factsOf(ctx).logSeen,
      gate: (ctx) => factsOf(ctx).folderSeen || factsOf(ctx).logSeen,
      // With the log and the ID already seen, question 3 goes instead.
      skip: (ctx) => q3Due(ctx) && !q1Asked(ctx),
      options: (ctx) => [
        {
          id: 'heavy',
          // Computed from the facts each time the options are shown.
          text: foundText(ctx),
          correct: true,
          // By what is still missing: the ID (question 2 says it), the log, or nothing (question 3).
          reply: (now) => (idNoLog(now) ? [lucia(`Sí, la API. Pero ${LOOK_INSIDE}`)] : []),
        },
        {
          id: 'db-folder',
          text: 'La carpeta de `lumen-db`: pesa mucho más que las demás',
          when: idNoLog,
          reply: [lucia(NOT_THAT_FOLDER(DB))],
        },
        {
          id: 'worker-folder',
          text: 'La carpeta de `lumen-worker`: pesa mucho más que las demás',
          when: idNoLog,
          reply: [lucia(NOT_THAT_FOLDER(WORKER))],
        },
        {
          id: 'volumes',
          text: 'La carpeta `volumes`: la base creció',
          reply: (now) => [
            lucia(
              `\`volumes\` pesa ${saidDocker(sysDf(now).volumes)}, como siempre. Fijate cuál es la que pesa mucho más que las demás.`,
            ),
          ],
        },
        {
          id: 'nothing',
          text: 'Nada raro: todo pesa poco',
          reply: [lucia('Mirá de nuevo los tamaños: hay una que pesa mucho más que las demás.')],
        },
      ],
    },
    {
      // Question 2, a task-question: asked inside question 1's reply, enabled on _ID tied_.
      id: Q2,
      ask: [lucia(Q2_ASK)],
      asking: (ctx) => [
        lucia(
          factsOf(ctx).logSeen
            ? 'Sí: es un log, y su nombre lleva el ID del contenedor. Con los primeros caracteres lo encontrás en `docker ps`. ¿De cuál es?'
            : 'Sí. La carpeta se llama como el ID del contenedor: con los primeros caracteres lo encontrás en `docker ps`. ¿De cuál es?',
        ),
      ],
      gate: (ctx) => factsOf(ctx).idTied,
      skip: (ctx) => factsOf(ctx).idTied && !q2Asked(ctx),
      disabledText: 'Vas a poder responder cuando hayas visto qué contenedor tiene ese ID.',
      options: [
        {
          id: 'lumen-api',
          text: '`lumen-api`',
          correct: true,
          reply: (ctx) => (factsOf(ctx).logSeen ? [] : [lucia(`La API, sí. Pero ${LOOK_INSIDE}`)]),
        },
        ...[DB, WORKER, 'lumen-recos'].map((name) => ({
          id: name,
          text: `\`${name}\``,
          reply: [lucia(OTHER_CONTAINER(name))],
        })),
      ],
    },
    {
      // Question 3, the conclusion: sent with the log and the ID, after a reply or on its own.
      id: Q3,
      ask: [lucia('¿Qué llenó el disco, entonces?')],
      asking: (ctx) => {
        const after = lastAnswer(ctx);
        if (after === Q1) return [lucia('Eso. ¿Qué llenó el disco, entonces?')];
        if (after === Q2) return [lucia('La API, sí. ¿Qué llenó el disco, entonces?')];
        return [lucia('Encontraste algo, ¿no? ¿Qué llenó el disco?')];
      },
      askWhen: q3Due,
      gate: q3Due,
      options: (ctx) => [
        {
          id: 'images',
          text: 'Las imágenes viejas',
          reply: [
            lucia(
              `Son ${saidDocker(sysDf(ctx).images)}, y algo vamos a limpiar. Pero lo que viste en \`/var/lib/docker\` es otra cosa.`,
            ),
          ],
        },
        {
          id: 'cache',
          text: 'La caché de build',
          reply: [lucia(`${saidDocker(sysDf(ctx).cache)}. No alcanza para llenar 20.`)],
        },
        {
          id: 'api-log',
          text: 'El log de `lumen-api`: Docker lo guarda entero, sin límite',
          correct: true,
          reply: (now) => [
            lucia(
              `${saidGnu(logSeenBytes(now))} de log 😱 Y fui yo: el martes le puse \`LOG_LEVEL: debug\` a la API para ver lo de recos, y me olvidé de sacarlo.${factsOf(now).systemDf ? '' : ' Probá `docker system df`: ni lo cuenta.'}`,
            ),
          ],
        },
        {
          id: 'database',
          text: 'La base de datos',
          reply: [
            lucia(
              `El volumen pesa ${saidDocker(sysDf(ctx).volumes)}, como siempre. Lo que viste es un log.`,
            ),
          ],
        },
      ],
    },
  ],
  hints: [m81Hint(0), m81Hint(1), m81Hint(2)],
  hintStage: m81Stage,
  complete: afterM81.done,
  reactions: [
    stepLine4,
    fullDiskOnly,
    foldersOnlyAgain,
    nameNoSize,
    removedEarly,
    truncatedEarly,
    nicoRelieved,
    ...afterM81.reactions,
  ],
  closing: [],
  manual: ['disk-usage'],
  mapReveal: ['act8-disk'],
};

// --- M8.2 -----------------------------------------------------------------------------------------

/** `docker restart lumen-api` or `compose restart` of the API (or of everything), after the edit. */
const restartedApi: LumenReaction = {
  id: 'restarted-api',
  when: (e, ctx) => {
    if (e.type !== 'shell.line' || e.place !== 'server') return false;
    return dockerCalls(e.line).some((words) => {
      const compose = composeCall(words);
      if (compose) {
        return (
          compose.sub === 'restart' &&
          (compose.services.length === 0 || compose.services.includes('api'))
        );
      }
      const call = dockerCall(words);
      return (
        call?.sub === 'restart' &&
        call.group === '' &&
        call.operands.some((ref) => resolveContainer(ctx.world, ref)?.name === API)
      );
    });
  },
  say: [
    lucia(
      'Reiniciar no le cambia la configuración, ¿te acordás de la key de pagos, la semana pasada? Ni la de logs ni el `LOG_LEVEL`.',
    ),
  ],
};

/** The last Compose `up` that ran on prod-01 in this mission (its index), or -1. */
function lastComposeUp(ctx: LumenCtx): number {
  const start = missionStart(ctx);
  return (
    prodEvents(ctx.events).findLast(
      ({ e, i }) =>
        i >= start && e.type === 'command.executed' && composeCall(e.argv)?.sub === 'up',
    )?.i ?? -1
  );
}

/** The four services that still lack rotation, in the file's terms. */
const withoutRotation = (world: DockerWorld): string[] =>
  ROTATED.filter((s) => !rotates(byName(world, `lumen-${s}`)));

/** "`web` y `recos`". */
const joined = (names: string[]): string => {
  const ticked = names.map((n) => `\`${n}\``);
  if (ticked.length <= 1) return ticked.join('');
  return `${ticked.slice(0, -1).join(', ')} y ${ticked.at(-1) ?? ''}`;
};

/** A Compose `up` ended and left some of the four without rotation (D221). */
const partialUp = (ctx: LumenCtx): boolean =>
  lastComposeUp(ctx) >= 0 && withoutRotation(prodWorld(ctx)).length > 0;

const PARTIAL_SEEN = 'applied-to-some-seen';
const PARTIAL_WAITED = 'applied-to-some-waited';

/**
 * «Volvió el lugar 👌» only if it did (D221): never something false. D247: when some lack the
 * block in the file, not only in their containers, the file's variant.
 */
const partialLine = (ctx: LumenCtx): ChatMessage[] => {
  const back = prodFree(ctx) > FREE_AFTER_M82;
  const inFile = missingInFile(ctx);
  if (inFile.length > 0) {
    const missing = `${joined(inFile)} todavía no tiene el bloque \`logging\` en el archivo: es para los cuatro.`;
    return [lucia(back ? `Volvió el lugar 👌 Pero ${missing}` : missing)];
  }
  const missing = `${joined(withoutRotation(prodWorld(ctx)))} todavía no le llegó el bloque \`logging\`: es para los cuatro.`;
  return [lucia(back ? `Volvió el lugar 👌 Pero a ${missing}` : `A ${missing}`)];
};

/** Applied to some only: after the space seen (`df` or `du`), or 20 s after that `up` (once). */
const appliedToSome: LumenReaction[] = [
  {
    id: PARTIAL_SEEN,
    holds: (ctx) =>
      !fired(ctx, PARTIAL_WAITED) && partialUp(ctx) && sawSpaceAfter(ctx, lastComposeUp(ctx)),
    say: partialLine,
  },
  {
    id: PARTIAL_WAITED,
    holds: (ctx) => !fired(ctx, PARTIAL_SEEN) && partialUp(ctx),
    for: 20_000,
    say: partialLine,
  },
];

// --- M8.2: the user's edit (D247) ----------------------------------------------------------------

/** prod-01's `compose.yaml` now. */
export function composeNow(ctx: LumenCtx): string | undefined {
  const fs = serverView(ctx, 'prod')?.fs;
  return fs ? readFile(fs, COMPOSE_PATH) : undefined;
}

const servicesCache = new Map<string, YamlMap | null>();
/** The file's services as Compose reads them, or null when Compose refuses the file. */
export function fileServices(content: string | undefined): YamlMap | null {
  if (content === undefined) return null;
  let services = servicesCache.get(content);
  if (services === undefined) {
    services =
      composeFileError(COMPOSE_PATH, content) === undefined
        ? asMap(asMap(parseYaml(content)).services)
        : null;
    if (servicesCache.size > 64) servicesCache.clear();
    servicesCache.set(content, services);
  }
  return services;
}

/** A service's `logging` rotates: driver `json-file` (or none) with `max-size` and `max-file`. */
function rotatesInFile(services: YamlMap, service: string): boolean {
  const logging = asMap(asMap(services[service]).logging);
  const driver = logging.driver;
  const options = asMap(logging.options);
  const set = (v: unknown) => v !== undefined && v !== null && String(v) !== '';
  return (
    (driver === undefined || driver === null || driver === 'json-file') &&
    set(options['max-size']) &&
    set(options['max-file'])
  );
}

/** Of the four, the services the file does not give a rotating `logging` (all if it does not parse). */
const missingInFile = (ctx: LumenCtx): string[] => {
  const services = fileServices(composeNow(ctx));
  return services ? ROTATED.filter((s) => !rotatesInFile(services, s)) : ROTATED;
};

/** The file gives `db` or `redis` a `logging` (D247: not today). */
function dataLogging(content: string | undefined): boolean {
  const services = fileServices(content);
  return services !== null && DATA_SERVICES.some((s) => 'logging' in asMap(services[s]));
}

/** The values the user wrote, when they are not Lucía's 10 MB and 3 (`50m y 5`). */
function otherValues(ctx: LumenCtx): string | undefined {
  const services = fileServices(composeNow(ctx));
  if (!services) return undefined;
  for (const service of ROTATED) {
    const options = asMap(asMap(asMap(services[service]).logging).options);
    const size = String(options['max-size'] ?? '');
    const count = String(options['max-file'] ?? '');
    // script gap: when the four differ, the first one that is not 10m and 3 is named.
    if (size.toLowerCase() !== '10m' || count !== '3') return `${size} y ${count}`;
  }
  return undefined;
}

/** A line's arguments name prod's `compose.yaml` (an editor, `cat`, `grep`…). */
const namesComposeFile = (line: string, cwd: string): boolean =>
  rawWords(line).some((w) => w.slice(1).some((a) => normalizePath(a, cwd, HOME) === COMPOSE_PATH));

/** An editor on prod's `compose.yaml`. */
export const editsCompose = (line: string, cwd: string): boolean =>
  rawWords(line).some(
    (w) =>
      EDITORS.includes(withoutSudo(w)[0] ?? '') &&
      withoutSudo(w)
        .slice(1)
        .some((a) => normalizePath(a, cwd, HOME) === COMPOSE_PATH),
  );

/** In M8.2, the user opened or read the file (any command naming it, or `docker compose config`). */
const touchedFile = (ctx: LumenCtx): boolean => {
  const start = missionStart(ctx);
  return prodEvents(ctx.events).some(
    ({ e, i }) =>
      i >= start &&
      e.type === 'shell.line' &&
      (namesComposeFile(e.line, e.cwd) ||
        dockerCalls(e.line).some((w) => composeCall(w)?.sub === 'config')),
  );
};

/** The last save of prod's `compose.yaml` in this mission (its index), or -1. */
export function lastSave(ctx: LumenCtx): number {
  const start = missionStart(ctx);
  return ctx.events.findLastIndex(
    (e, i) =>
      i >= start &&
      e.type === 'file.saved' &&
      e.path === COMPOSE_PATH &&
      e.place === 'server' &&
      (hostKey(e.host) ?? 'prod') === 'prod',
  );
}

/** What prod-01's Terminal printed for this output (empty elsewhere). */
export const prodPrinted = (e: LumenEvent, ctx: LumenCtx): string =>
  e.type === 'terminal.output' && hostAt(ctx, ctx.events.length - 1) === 'prod' ? printed(e) : '';

export const COMPOSE_RE = COMPOSE_PATH.replace(/[./]/g, (c) => `\\${c}`);
export const YAML_ERROR = new RegExp(`failed to parse ${COMPOSE_RE}: yaml:`);
/** M8.2's editing lines M9.4 reuses (D247). */
export const YAML_ERROR_LINE =
  'Compose no pudo ni leer el archivo. En YAML la sangría manda: ¿la línea que dice el error está alineada con las de arriba?';
export const TOP_LEVEL_LINE =
  'Quedó afuera de los servicios, y Compose no sabe de quién es. ¿A qué nivel van `image` y `environment`?';
const TOP_LEVEL = new RegExp(
  `validating ${COMPOSE_RE}: +additional properties 'logging' not allowed`,
);
const IN_ENVIRONMENT = new RegExp(`validating ${COMPOSE_RE}: services\\.[\\w-]+\\.environment`);

const M82_LINE_2 = 'm82-line-2';
const M82_CLOSED = 'm82-closed';
const M82_THEN = 'm82-then-m83';
const DATA_BLOCK = 'm82-data-block';
const DATA_BLOCK_TEXT =
  'A la base y a redis hoy no: aplicarlo los recrea, y eso es un corte en pleno día. Sacáselo, va en otro momento.';

/** The editing reactions (D247; each once, Lucía's). */
const editingReactions: LumenReaction[] = [
  {
    // Can't find how to edit: 45 s after line 2, the file neither opened nor read.
    id: 'm82-cant-edit',
    holds: (ctx) => fired(ctx, M82_LINE_2) && !touchedFile(ctx),
    for: 45_000,
    say: [lucia('¿Pudiste abrir el archivo? En el server hay `nano`.')],
  },
  {
    id: 'm82-yaml-error',
    when: (e, ctx) => YAML_ERROR.test(prodPrinted(e, ctx)),
    say: [lucia(YAML_ERROR_LINE)],
  },
  {
    id: 'm82-top-level',
    when: (e, ctx) => TOP_LEVEL.test(prodPrinted(e, ctx)),
    say: [lucia(TOP_LEVEL_LINE)],
  },
  {
    id: 'm82-in-environment',
    when: (e, ctx) => IN_ENVIRONMENT.test(prodPrinted(e, ctx)),
    say: [
      lucia(
        'Quedó adentro de `environment`: para Compose sería una variable. Va al mismo nivel, no adentro.',
      ),
    ],
  },
  {
    id: 'm82-unknown-opt',
    when: (e, ctx) => prodPrinted(e, ctx).includes('Error response from daemon: unknown log opt'),
    say: [
      lucia(
        'Docker no conoce esa opción. ¿Cómo se llama exactamente en la documentación de `json-file`?',
      ),
    ],
  },
  {
    // Saved, not applied: the file validates, and 30 s after the save no `up` ran.
    id: 'm82-saved-not-applied',
    holds: (ctx) => {
      const saved = lastSave(ctx);
      return (
        saved >= 0 &&
        fileServices(composeNow(ctx)) !== null &&
        !rotationEverywhere(prodWorld(ctx)) &&
        !ctx.events.some(
          (e, i) => i > saved && e.type === 'command.executed' && composeCall(e.argv)?.sub === 'up',
        )
      );
    },
    for: 30_000,
    say: [lucia('El archivo ya dice lo que tiene que decir. ¿Y los contenedores?')],
  },
  {
    // A block on `db` or `redis`, at the save.
    id: DATA_BLOCK,
    when: (e, ctx) =>
      e.type === 'file.saved' && e.path === COMPOSE_PATH && dataLogging(composeNow(ctx)),
    say: [lucia(DATA_BLOCK_TEXT)],
  },
];

/**
 * An `up` of prod's project whose plan would recreate `db` or `redis` while the file gives them a
 * `logging` (D247), named dependencies included (section 7, M9.4's note).
 */
function recreatesDataForLogging(line: string, ctx: LumenCtx): boolean {
  if (targetHost(line, ctx) === 'staging' || !dataLogging(composeNow(ctx))) return false;
  const ups = composeTargets(line, ctx).filter(
    ({ call, target }) => call.sub === 'up' && target.project === PROJECT,
  );
  const view = serverView(ctx, 'prod');
  if (ups.length === 0 || !view) return false;
  const shell = createShell({
    user: 'dev',
    host: 'prod-01',
    home: HOME,
    fs: view.fs,
    cwd: terminalCwd(ctx),
  });
  const machine = createMachine(shell, view.world, lumenBehaviors, lumenBuildHooks);
  return composePlan(machine, line).some(
    (s) => s.project === PROJECT && DATA_SERVICES.includes(s.service) && s.action === 'recreate',
  );
}

const dataBlockSaid = (ctx: LumenCtx): boolean => said(ctx, DATA_BLOCK_TEXT);

/** The guard: the save's line, or its short form once the save's reaction spoke (D247). */
const dataLoggingGuards: LumenGuard[] = [
  {
    id: 'm82-data-logging',
    matches: (line, ctx) => !dataBlockSaid(ctx) && recreatesDataForLogging(line, ctx),
    say: [{ to: TEAM, ...lucia(DATA_BLOCK_TEXT) }],
    notice: STOPPED,
  },
  {
    id: 'm82-data-logging-short',
    matches: (line, ctx) => dataBlockSaid(ctx) && recreatesDataForLogging(line, ctx),
    say: [{ to: TEAM, ...lucia('La base y redis, hoy no 😉') }],
    notice: STOPPED,
  },
];

const m82State = (ctx: LumenCtx): boolean =>
  missingInFile(ctx).length === 0 &&
  rotationEverywhere(prodWorld(ctx)) &&
  !apiOnDebug(prodWorld(ctx)) &&
  sawSpaceBack(ctx);

const m82Done = (ctx: LumenCtx): boolean => m82State(ctx) && answered('m82-daemon')(ctx);

/** The five-line block, as the Hint panel shows it under hint 2 (D247). */
const LOGGING_HINT_BLOCK = [
  '```yaml',
  'logging:',
  '  driver: json-file',
  '  options:',
  "    max-size: '10m'",
  "    max-file: '3'",
  '```',
].join('\n');

const m82: LumenMission = {
  id: M82,
  title: 'Que no vuelva a pasar',
  type: 'intervene',
  // Lucía's edit (D247): only `LOG_LEVEL: debug` out; the `logging` blocks are the user's.
  effects: ['compose.no-debug'],
  trigger: [
    lucia(
      'Lo primero es que deje de crecer: ya saqué el debug del `compose.yaml`. Y ojo, que Docker no rota los logs: los deja crecer sin límite.',
    ),
  ],
  goal: 'Agregá la rotación de logs en el `compose.yaml`, aplicala y fijate cuánto lugar volvió.',
  questions: [
    {
      id: 'm82-daemon',
      ask: [
        lucia(
          'Si mañana ponemos la rotación para todos en la configuración de Docker (`/etc/docker/daemon.json`), ¿qué pasa con los contenedores que ya están corriendo?',
        ),
      ],
      // Sent once answerable (D217, D231): the change written, applied and the space seen.
      gate: (ctx) =>
        missingInFile(ctx).length === 0 && rotationEverywhere(prodWorld(ctx)) && sawSpaceBack(ctx),
      askWhenOpen: true,
      disabledText:
        'Vas a poder responder cuando el cambio esté aplicado y hayas visto cuánto lugar volvió.',
      options: [
        {
          id: 'daemon-restart',
          text: 'Rotan desde que se reinicia Docker',
          reply: [
            lucia(
              'Docker lee `daemon.json` al arrancar, sí, pero eso solo cambia el valor por defecto de los contenedores nuevos. Los que ya existen tienen la suya guardada.',
            ),
          ],
        },
        {
          id: 'until-recreated',
          text: 'Siguen sin rotar hasta que se recreen',
          correct: true,
          reply: (ctx) => [
            lucia(
              `Eso: la configuración de logs se fija al crear el contenedor, como las variables y la memoria. Por eso hizo falta el \`up -d\`, y al borrar el contenedor viejo se fue su log de ${saidGnu(oldApiLog(ctx))}.`,
            ),
          ],
        },
        {
          id: 'restart',
          text: 'Rotan después de un `docker restart`',
          reply: [
            lucia('`restart` reinicia el mismo contenedor, con su configuración de siempre.'),
          ],
        },
        {
          id: 'old-logs',
          text: 'Se les borran los logs viejos',
          reply: [
            lucia(
              'Nadie toca los logs viejos: los de los contenedores que ya existen siguen creciendo igual.',
            ),
          ],
        },
      ],
    },
  ],
  // The closing is a reaction; M8.3 opens 4 s after it, without waiting for a command (D226).
  complete: (ctx) => fired(ctx, M82_THEN),
  hints: [
    'El bloque `logging` va adentro de cada servicio, al mismo nivel que su `image`. El driver de siempre, `json-file`, tiene una opción para el tamaño y otra para la cantidad de archivos. Y un cambio del archivo, ¿con qué se aplica?',
    `\`nano /srv/lumen/compose.yaml\`. Abajo de \`api:\`, \`worker:\`, \`web:\` y \`recos:\`, con la misma sangría que \`image:\`, agregá \`logging:\`, y adentro \`driver: json-file\` y \`options:\` con \`max-size: '10m'\` y \`max-file: '3'\`, cada nivel dos espacios más adentro. Guardá. Después, desde \`/srv/lumen\`, \`docker compose up -d\` y \`df -h\`.\n\n${LOGGING_HINT_BLOCK}`,
    (ctx) =>
      `Con el bloque en los cuatro, \`docker compose up -d\` recrea la API, el worker, la web y recos: al borrar el contenedor viejo de la API se va su log de ${saidGnu(oldApiLog(ctx))}, y los nuevos rotan a los 10 MB. La configuración de logs, como las variables, se fija al crear el contenedor: con \`daemon.json\` pasa lo mismo, los que ya existen no cambian hasta recrearlos. Respuesta: «Siguen sin rotar hasta que se recreen».`,
  ],
  reactions: [
    {
      // 8 s after line 1, which has 26 words (D231). D247: what the block must do, not the block.
      id: M82_LINE_2,
      holds: () => true,
      for: READING,
      say: [
        lucia(
          'Esto te lo dejo a vos: en el `compose.yaml`, agregales a la API, al worker, a la web y a recos un bloque `logging`. Que el log se corte a los 10 MB y guarde 3 archivos, y aplicalo.',
        ),
      ],
    },
    ...editingReactions,
    restartedApi,
    ...appliedToSome,
    {
      // After the right reply (37 words): reading time (D231).
      id: M82_CLOSED,
      holds: m82Done,
      for: READING,
      say: (ctx) => {
        const other = otherValues(ctx);
        return [
          lucia(
            `Listo: ${saidGnu(Math.max(0, prodFree(ctx) - FREE_AT_START))} de vuelta, y no vuelve a pasar. Nico, ya podés… esperá, primero ordenemos un poco más.`,
          ),
          ...(other
            ? [
                lucia(
                  `(Le pusiste ${other}: rota igual. En la wiki dejo 10 MB y 3, para que todos los servicios sean iguales.)`,
                ),
              ]
            : []),
        ];
      },
    },
    { id: M82_THEN, holds: (ctx) => fired(ctx, M82_CLOSED), for: TYPING, say: [] },
  ],
  guards: dataLoggingGuards,
  closing: [],
  manual: ['log-rotation'],
  mapReveal: ['act8-logs'],
};

/**
 * Act 6's "Editing a project file" reaction, except for prod's `compose.yaml` in M8.2 (D247: the
 * user writes it there).
 */
const editsFilesButM82: LumenReaction = {
  ...editsFiles,
  when: (e, ctx) =>
    !(
      ctx.mission === M82 &&
      e.type === 'shell.line' &&
      lineHost(e) === 'prod' &&
      editsCompose(e.line, e.cwd)
    ) &&
    (editsFiles.when?.(e, ctx) ?? false),
};

// --- M8.3 -----------------------------------------------------------------------------------------

const has = (world: DockerWorld, tag: string) => world.images.some((i) => i.tags.includes(tag));

/** Untagged images (Nico's builds without `-t`). */
const untaggedLeft = (world: DockerWorld): boolean => world.images.some((i) => i.tags.length === 0);

/** The cleanup's image part: no untagged images, and the three that go, gone. */
export const cleanedUp = (world: DockerWorld): boolean =>
  !untaggedLeft(world) && TO_REMOVE.every((t) => !has(world, t));

/** A `builder prune` that removed cache, since the act's start (D155). */
const cachePruned = (ctx: LumenCtx): boolean =>
  ctx.events.some((e) => e.type === 'build-cache.pruned' && e.records > 0);
const cachePrunedAll = (ctx: LumenCtx): boolean =>
  ctx.events.some((e) => e.type === 'build-cache.pruned' && e.all);

/** The validation's state part (D227: on state, no listing required). */
const cleanupDone = (ctx: LumenCtx): boolean => cleanedUp(prodWorld(ctx)) && cachePruned(ctx);

/** A listing of images (`docker images`, `image ls`) or `system df` at `index`, on prod-01. */
function listedImages(e: LumenEvent, systemDf = true): boolean {
  if (e.type !== 'terminal.output' || e.line === null) return false;
  return dockerCalls(e.line).some((words) => {
    const call = dockerCall(words);
    if (!call) return false;
    if (call.sub === 'images') return true;
    // `image ls` reads as sub `ps` (lines.ts aliases `ls` for every group).
    if (call.group === 'image' && (call.sub === 'ps' || call.sub === 'list')) return true;
    return systemDf && call.group === 'system' && call.sub === 'df';
  });
}

const sawImagesAfter = (ctx: LumenCtx, index: number, systemDf: boolean): boolean =>
  prodEvents(ctx.events).some(({ e, i }) => i > index && listedImages(e, systemDf));

/** `docker rmi lumen-api:latest` while `4f2a91c` keeps the image: only an extra tag went. */
const removedLatest: LumenReaction = {
  id: 'removed-latest',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    printed(e).includes('Untagged: lumen-api:latest') &&
    has(prodWorld(ctx), 'lumen-api:4f2a91c'),
  say: [lucia('Ese era solo un tag de más: la `4f2a91c` sigue.')],
};

/** The last removal of one of the three tagged images that go (its index), or -1. */
const lastTaggedRemoval = (ctx: LumenCtx): number =>
  ctx.events.findLastIndex(
    (e) => e.type === 'image.removed' && e.tags.some((t) => TO_REMOVE.includes(t)),
  );

/** The user's last removal or prune (image or cache), or -1. */
const lastCleanup = (ctx: LumenCtx): number =>
  ctx.events.findLastIndex((e) => e.type === 'image.removed' || e.type === 'build-cache.pruned');

const LINE2 = 'm83-line-2';
const NICO_NEXT = 'm83-nico-next-command';
const NICO_WAITED = 'm83-nico-waited';
const LINE4 = 'm83-line-4';
const NOT_TRIED = 'm83-not-tried';
const FALLBACK = 'm83-fallback';
const CANCELLED = 'm83-cancelled';
const HELP = 'm83-help';
const LINE5 = 'm83-line-5';
const M83_CLOSED = 'm83-closed';

const nicoSaid = (ctx: LumenCtx) => fired(ctx, NICO_NEXT) || fired(ctx, NICO_WAITED);

const LINE4_TEXT = 'Probalo, pero fijate qué te pregunta antes de decirle que sí 😉';
const M83_ASK = 'Viste lo que pregunta: ¿por qué el `prune -a` se hubiera llevado `d2f6b18`?';

/** A prune's prompt was printed on prod-01 in the act (`-a` only, or any image/system prune). */
function prunePrompted(ctx: LumenCtx, allOnly: boolean): boolean {
  return prodEvents(ctx.events).some(({ e }) => {
    if (e.type !== 'terminal.output' || e.line === null || !printed(e).includes('[y/N]')) {
      return false;
    }
    return dockerCalls(e.line).some((words) => {
      const call = dockerCall(words);
      if (call?.sub !== 'prune' || !['image', 'system'].includes(call.group)) return false;
      return !allOnly || hasShort(call.args, 'a', 'all');
    });
  });
}

const isAllPrune = (argv: readonly string[]): boolean => {
  const words = withoutSudo([...argv]);
  const call = dockerCall(words);
  return (
    call?.sub === 'prune' &&
    ['image', 'system'].includes(call.group) &&
    hasShort(call.args, 'a', 'all')
  );
};

/** Line 4's variant: the user had already seen an `-a` prompt, so line 4 is the question. */
const line4Variant = (ctx: LumenCtx) => fired(ctx, LINE4) && !said(ctx, LINE4_TEXT);

/** M8.3's question is sent (D226, D231): after line 4, on the first of its evidence. */
const m83Due = (ctx: LumenCtx): boolean =>
  fired(ctx, LINE4) &&
  (line4Variant(ctx) ||
    fired(ctx, CANCELLED) ||
    said(ctx, PRUNE_ALL_SHORT) ||
    fired(ctx, HELP) ||
    cleanupDone(ctx) ||
    fired(ctx, FALLBACK));

/** Between line 4 and the question: guard 6's `-a` line shrinks (D231). */
function pruneWindow(ctx: LumenCtx): boolean {
  return ctx.mission === M83 && fired(ctx, LINE4) && !m83Due(ctx);
}

/** Nudges that wait for a listing, or 30 s after the last removal (D227): one key each. */
function listingOr30s(
  id: string,
  holds: (ctx: LumenCtx) => boolean,
  after: (ctx: LumenCtx) => number,
  systemDf: boolean,
  say: (ctx: LumenCtx) => ChatMessage[],
): LumenReaction[] {
  const seen = `${id}-seen`;
  const waited = `${id}-waited`;
  return [
    {
      id: seen,
      holds: (ctx) =>
        !fired(ctx, waited) && holds(ctx) && sawImagesAfter(ctx, after(ctx), systemDf),
      say,
    },
    { id: waited, holds: (ctx) => !fired(ctx, seen) && holds(ctx), for: 30_000, say },
  ];
}

/** The three cleanup nudges talk only from line 5 on (D227). */
const nudging = (ctx: LumenCtx) => fired(ctx, LINE5);

/** The three tagged ones gone, the untagged ones left (D218). */
const untaggedNudge = listingOr30s(
  'untagged-left',
  (ctx) => {
    const world = prodWorld(ctx);
    return nudging(ctx) && TO_REMOVE.every((t) => !has(world, t)) && untaggedLeft(world);
  },
  lastTaggedRemoval,
  false,
  () => [
    lucia(
      'Bien esas tres. ¿Y las que no tienen nombre? `docker images` no las muestra de entrada.',
    ),
  ],
);

/** Images done, cache not (D221). */
const cacheNudge = listingOr30s(
  'cache-left',
  (ctx) => nudging(ctx) && cleanedUp(prodWorld(ctx)) && !cachePruned(ctx),
  (ctx) => ctx.events.findLastIndex((e) => e.type === 'image.removed'),
  true,
  (ctx) => [lucia(`Imágenes, listas. ¿Y los ${saidDocker(sysDf(ctx).cache)} de caché?`)],
);

/** Something left over: no untagged, cache pruned, one or two of the three tags still there. */
const leftoverNudge = listingOr30s(
  'something-left-over',
  (ctx) => {
    const world = prodWorld(ctx);
    const left = TO_REMOVE.filter((t) => has(world, t)).length;
    return (
      nudging(ctx) &&
      !untaggedLeft(world) &&
      cachePruned(ctx) &&
      left > 0 &&
      left < TO_REMOVE.length
    );
  },
  lastCleanup,
  false,
  () => [
    lucia(
      'Casi. Repasá la regla: de cada imagen, la que corre y las dos anteriores que anduvieron. ¿Sobra alguna?',
    ),
  ],
);

const m83Done = (ctx: LumenCtx): boolean => cleanupDone(ctx) && answered('m83-prune')(ctx);

/** The closing, right after the output that completed it (D227); then the challenge (D231). */
const afterM83 = nextCommandOr45s('m83', (ctx) => fired(ctx, M83_CLOSED), 10_000);

const M83_HINTS: readonly (readonly [string, string, string])[] = [
  [
    'Nico propuso un comando. Probalo y leé qué te pregunta antes de contestar.',
    '`docker system prune -a`. A la pregunta, contestá `N` (o Enter): no borra nada, y ya leíste qué iba a borrar.',
    'El `prune -a` avisa que borra «all images without at least one container associated to them»: toda imagen que no usa ningún contenedor, y `d2f6b18` no la usa nadie. Respuesta: «Porque ningún contenedor la usa».',
  ],
  [
    'Separá antes de borrar: lo que no tiene nombre, lo que corre (fijate en `docker ps`: `latest` no es lo que corre), lo que guarda la regla, y lo demás. ¿Cuáles son las dos versiones anteriores de la API que anduvieron?',
    'Fijate qué imágenes hay con `docker images` (y `-a`), no qué commits: solo tiene imagen lo que alguien construyó. Las sin nombre: `docker image prune`. Las que no guardamos, por nombre: `docker rmi`. La caché: `docker builder prune -a`.',
    'Se guardan `7b3e5a0` (la que corre), `d2f6b18` y `4f2a91c` de la API (la `c5a09f3` nunca anduvo), las dos de la web y `lumen-recos:7b3e5a0`. Se van las dos sin nombre (`docker image prune`), `lumen-api:9c1d2e0`, `lumen-api:c5a09f3` y `lumen-recos:dev` (`docker rmi`), y la caché (`docker builder prune -a`: con el lockfile, reconstruir da lo mismo).',
  ],
];
const m83Stage = (ctx: LumenCtx) => (answered('m83-prune')(ctx) ? 1 : 0);
const m83Hint =
  (level: 0 | 1 | 2) =>
  (ctx: LumenCtx): string =>
    M83_HINTS[m83Stage(ctx)]?.[level] ?? '';

const NICO_IDEA = [nico('¿No es más fácil un `docker system prune -a`? Lo vi en un foro 😅')];

const m83: LumenMission = {
  id: M83,
  title: 'Lugar, pero no a cualquier precio',
  type: 'intervene',
  // Line 1, 4 s after M8.2's closing (D226): the rule, announced as new.
  trigger: [
    lucia(
      'Antes, quiero sumar una regla: de cada servicio (API, web, recos) guardamos la que corre y las dos versiones anteriores que anduvieron, con su commit en el tag. Lo de prueba, como `lumen-recos:dev`, se va.',
    ),
  ],
  goal: (ctx) =>
    answered('m83-prune')(ctx)
      ? 'Limpiá las imágenes y la caché que no sirven, sin tocar las de la regla: la que corre y las dos anteriores que anduvieron.'
      : 'Antes de limpiar, fijate qué borraría el `prune -a` que propone Nico.',
  questions: [
    {
      id: 'm83-prune',
      ask: [lucia(M83_ASK)],
      asking: (ctx) => {
        if (line4Variant(ctx)) {
          // script gap: the variant is «Vos ya lo probaste hace un rato:» followed by the ask.
          return [
            lucia(
              'Vos ya lo probaste hace un rato: viste lo que pregunta. ¿Por qué el `prune -a` se hubiera llevado `d2f6b18`?',
            ),
          ];
        }
        const evidence = fired(ctx, CANCELLED) || said(ctx, PRUNE_ALL_SHORT) || fired(ctx, HELP);
        return [
          lucia(
            evidence
              ? M83_ASK
              : 'Nico proponía `system prune -a`. ¿Por qué se hubiera llevado `d2f6b18`?',
          ),
        ];
      },
      // Sent with its options at once, when answerable (D226).
      askWhen: m83Due,
      gate: m83Due,
      disabledText:
        'Vas a poder responder cuando hayas visto qué pregunta el `prune -a` antes de borrar.',
      options: [
        {
          id: 'older',
          text: 'Porque es más vieja que la que corre',
          reply: [
            lucia(
              '`prune -a` no mira fechas (salvo que le pongas `--filter until=…`): mira si algún contenedor la usa.',
            ),
          ],
        },
        {
          id: 'tagged',
          text: 'No se la llevaba: tiene un tag',
          reply: [
            lucia(
              'Esa es la diferencia con `image prune` solo: sin `-a` borra las que no tienen nombre. Con `-a`, todas las que no usa nadie, con tag o sin tag.',
            ),
          ],
        },
        {
          id: 'unused',
          text: 'Porque ningún contenedor la usa',
          correct: true,
          reply: [
            lucia(
              'Eso. Una imagen para volver atrás, por definición, no la usa nadie… hasta que la necesitás. `prune -a` no distingue una vieja inútil de tu rollback.',
            ),
          ],
        },
        {
          id: 'not-latest',
          text: 'Porque no es `latest`',
          reply: [
            lucia('A `prune` no le importan los tags. Le importa si algún contenedor la usa.'),
          ],
        },
      ],
    },
  ],
  complete: afterM83.done,
  hints: [m83Hint(0), m83Hint(1), m83Hint(2)],
  hintStage: (ctx) => String(m83Stage(ctx)),
  reactions: [
    {
      // Line 2, 10 s after line 1 (reading time; nothing to do yet).
      id: LINE2,
      holds: () => true,
      for: 10_000,
      say: (ctx) => [
        lucia(
          `Y ya que estamos, eliminemos lo que no sirve de los ${saidDocker(sysDf(ctx).images)} de imágenes y los ${saidDocker(sysDf(ctx).cache)} de caché, así no nos pasa con la v2.2.`,
        ),
      ],
    },
    {
      // D234 (Uri's playtest): reading `git log` to map commits to images misleads; once.
      id: 'm83-git-log',
      when: (e, ctx) =>
        e.type === 'shell.line' &&
        e.place === 'server' &&
        rawWords(e.line).some((w) => w[0] === 'git' && w[1] === 'log') &&
        fired(ctx, LINE2) &&
        !m83Done(ctx),
      say: [
        lucia(
          'Ojo: el tag es el commit en el que estaba el repo cuando se construyó, no el último que tocó ese servicio. Y el worker usa la imagen de la API.',
        ),
      ],
    },
    // Line 3, Nico: on the next command after line 2, or 15 s after it.
    {
      id: NICO_NEXT,
      when: (e, ctx) => e.type === 'shell.line' && fired(ctx, LINE2) && !fired(ctx, NICO_WAITED),
      say: NICO_IDEA,
    },
    {
      id: NICO_WAITED,
      holds: (ctx) => fired(ctx, LINE2) && !fired(ctx, NICO_NEXT),
      for: 15_000,
      say: NICO_IDEA,
    },
    {
      // Line 4, 3 s after Nico; if an `-a` prompt was already printed, the question is line 4.
      id: LINE4,
      holds: nicoSaid,
      for: 3_000,
      say: (ctx) => (prunePrompted(ctx, true) ? [] : [lucia(LINE4_TEXT)]),
    },
    // Markers: the evidence for the question, after line 4.
    {
      id: CANCELLED,
      when: (e, ctx) =>
        fired(ctx, LINE4) && e.type === 'prompt.answered' && !e.confirmed && isAllPrune(e.argv),
      say: [],
    },
    {
      id: HELP,
      when: (e, ctx) =>
        fired(ctx, LINE4) &&
        e.type === 'terminal.output' &&
        e.line !== null &&
        /\bdocker\s+(image|system)\s+prune\b.*(--help|\s-h\b)/.test(e.line) &&
        printed(e).includes('Usage:'),
      say: [],
    },
    {
      // Not tried (D226, D231): no prune prompt 40 s after line 4.
      id: NOT_TRIED,
      holds: (ctx) => fired(ctx, LINE4) && !prunePrompted(ctx, false) && !m83Due(ctx),
      for: 40_000,
      say: [nico('¿Lo probás? Total, antes de borrar te pregunta 😅')],
    },
    {
      id: FALLBACK,
      holds: (ctx) => fired(ctx, NOT_TRIED) && !m83Due(ctx),
      for: 40_000,
      say: [],
    },
    {
      // Line 5, the task: 4 s after the right answer, unless the cleanup already holds.
      id: LINE5,
      holds: (ctx) => answered('m83-prune')(ctx) && !cleanupDone(ctx),
      for: TYPING,
      say: [
        lucia(
          'Así que lo hacemos a mano y por nombre: borrá las imágenes y la caché que no sirven, y dejá las de la regla. Vos decidí cuáles.',
        ),
        // D234 (Uri's playtest): c5a09f3 is named, so the rule doesn't lean on remembering Act 5.
        lucia(
          'Ah, y la `c5a09f3` de la API, la que no conectaba a la base, nos olvidamos de borrarla en su momento. Nunca anduvo, así que se va.',
        ),
      ],
    },
    removedLatest,
    ...untaggedNudge,
    ...cacheNudge,
    ...leftoverNudge,
    {
      id: M83_CLOSED,
      holds: m83Done,
      say: (ctx) => [
        lucia('Impecable 👌 Lo que corre, lo de volver atrás, y ni una imagen de más.'),
        ...(cachePrunedAll(ctx)
          ? []
          : [
              lucia(
                '(La caché la podés borrar entera: desde el lockfile, construir de cero da lo mismo, solo tarda más.)',
              ),
            ]),
      ],
    },
    ...afterM83.reactions,
  ],
  closing: [],
  manual: ['safe-cleanup'],
  manualOnOpen: ['safe-cleanup'],
  mapReveal: ['act8-pins'],
};

// --- Challenge ------------------------------------------------------------------------------------

/** The v2.2's image: built from `3d8f0a6` and tagged `lumen-api:3d8f0a6`. */
export const v22Image = (world: DockerWorld): Image | undefined =>
  world.images.find((i) => isBuiltFrom(i, V22) && i.tags.includes(`lumen-api:${V22}`));

/** An image built from `3d8f0a6`, tagged or not. */
const v22Built = (ctx: LumenCtx): boolean => prodWorld(ctx).images.some((i) => isBuiltFrom(i, V22));

/** The orphan: redis's old anonymous volume, without a container at the act's start. */
export const orphanOf = (world: DockerWorld): string | undefined =>
  world.volumes.find((v) => isAnonymous(v) && usersOf(world, v.name).length === 0)?.name;

const orphanGone = (ctx: LumenCtx): boolean => {
  const orphan = orphanOf(ctx.initial);
  return orphan !== undefined && !prodWorld(ctx).volumes.some((v) => v.name === orphan);
};

/** The API's commit tags there are now, but the v2.2's and the one that never worked. */
export function rollbackTargets(world: DockerWorld): string[] {
  return world.images
    .filter((i) => i.tags.some((t) => /^lumen-api:[0-9a-f]{7}$/.test(t)))
    .sort((a, b) => b.created - a.created)
    .flatMap((i) => i.tags.filter((t) => /^lumen-api:[0-9a-f]{7}$/.test(t)))
    .map((t) => t.slice('lumen-api:'.length))
    .filter((t) => t !== V22 && t !== 'c5a09f3');
}

/** "`7b3e5a0`, `d2f6b18` y `4f2a91c`". */
const listed = (tags: string[]): string => {
  const ticked = tags.map((t) => `\`${t}\``);
  if (ticked.length <= 1) return ticked.join('');
  return `${ticked.slice(0, -1).join(', ')} y ${ticked.at(-1) ?? ''}`;
};

/** A build of the API's folder that ran. */
function apiBuild(e: LumenEvent) {
  if (e.type !== 'command.executed' || e.exitCode !== 0) return null;
  const call = buildCall(e.argv);
  return call && (e.cwd ?? '').startsWith(API_DIR) ? call : null;
}

const builtWithoutTag: LumenReaction = {
  id: 'built-without-tag',
  when: (e) => apiBuild(e)?.tags.length === 0,
  say: [lucia('¿Y su nombre? 😉')],
};

/** Tagged without the commit (D231): `lumen-api:v2.2`, neither the commit nor `latest`. */
const builtWithoutCommit: LumenReaction = {
  id: 'built-without-commit',
  when: (e) =>
    apiBuild(e)?.tags.some((t) => {
      const ref = normalizeRef(t);
      return (
        ref.startsWith('lumen-api:') && ref !== `lumen-api:${V22}` && ref !== 'lumen-api:latest'
      );
    }) ?? false,
  say: [lucia('¿Y el commit en el tag? 😉')],
};

const builtLatest: LumenReaction = {
  id: 'built-latest',
  when: (e) => apiBuild(e)?.tags.some((t) => normalizeRef(t) === 'lumen-api:latest') ?? false,
  say: [lucia('`latest` se volvió a mover 😉')],
};

const CH_LINE2_NEXT = 'ch8-line-2-next-command';
const CH_LINE2_WAITED = 'ch8-line-2-waited';
const CH_LINE3_BUILT = 'ch8-orphan-built';
const CH_LINE3_WAITED = 'ch8-orphan-waited';
const CH_AFTER3_NEXT = 'ch8-after-orphan-next-command';
const CH_AFTER3_10S = 'ch8-after-orphan-10s';
const CH_AFTER3_20S = 'ch8-after-orphan-20s';
const CH_CLOSE_WAIT = 'ch8-close-wait';

const chLine2 = (ctx: LumenCtx) => fired(ctx, CH_LINE2_NEXT) || fired(ctx, CH_LINE2_WAITED);
const chLine3 = (ctx: LumenCtx) => fired(ctx, CH_LINE3_BUILT) || fired(ctx, CH_LINE3_WAITED);

/** The last successful build in the API's folder (its index), or -1. */
const lastApiBuild = (ctx: LumenCtx): number => ctx.events.findLastIndex((e) => apiBuild(e));

/** After the build: an image listing that shows `lumen-api`. */
const listedAfterBuild = (ctx: LumenCtx): boolean => {
  const build = lastApiBuild(ctx);
  return (
    build >= 0 &&
    prodEvents(ctx.events).some(
      ({ e, i }) => i > build && listedImages(e, false) && printed(e).includes('lumen-api'),
    )
  );
};

/** The rollback question is sent on its evidence, never with line 3 (D228, D231). */
const chDue = (ctx: LumenCtx): boolean => {
  if (!v22Built(ctx)) return false;
  if (fired(ctx, CH_AFTER3_20S)) return true;
  const skipped = !chLine3(ctx) && orphanGone(ctx) && chLine2(ctx);
  return (
    listedAfterBuild(ctx) && (skipped || fired(ctx, CH_AFTER3_NEXT) || fired(ctx, CH_AFTER3_10S))
  );
};

const ORPHAN_LINE = [
  lucia(
    'Y una más: con el `down` de Nico del lunes, el volumen viejo de redis quedó sin contenedor. Borralo, solo ese: los dos de redis se ven iguales, pero a uno no lo usa nadie.',
  ),
];

/** What is still pending at the right answer (D228). */
const pendingTasks = (ctx: LumenCtx): string[] => [
  ...(orphanGone(ctx) ? [] : ['borrar el volumen viejo de redis, el que no usa ningún contenedor']),
  ...(v22Image(prodWorld(ctx))
    ? []
    : ['ponerle a la imagen de Nico su nombre: `lumen-api:` y el commit']),
];
const PENDING_PREFIX = 'Eso 👌 Te falta';

const challengeState = (ctx: LumenCtx): boolean =>
  v22Image(prodWorld(ctx)) !== undefined && orphanGone(ctx);

const challenge: LumenMission = {
  id: CHALLENGE8,
  title: 'La v2.2',
  type: 'challenge',
  trigger: [
    nico('Ahora que hay lugar, ¿me hacés la imagen de la v2.2 para el deploy de mañana? 🙏'),
  ],
  goal: (ctx) =>
    chLine3(ctx) || orphanGone(ctx)
      ? 'Construí la imagen de la v2.2 con su commit en el tag, borrá el volumen que no usa ningún contenedor, y decile a Lucía a qué versiones de la API se puede volver.'
      : 'Construí la imagen de la v2.2 para Nico, con su commit en el tag.',
  questions: [
    {
      id: 'ch8-rollback',
      ask: [
        lucia(
          'Si mañana la v2.2 falla, ¿a qué versiones de la API podemos volver sin construir nada?',
        ),
      ],
      askWhen: chDue,
      gate: chDue,
      // script gap: the script also gives this question a conceptual hint ("Volver sin construir
      // es usar una imagen que ya está en el server"); the engine has no per-question hints.
      disabledText:
        'Vas a poder responder cuando la imagen de la v2.2 exista y hayas mirado qué imágenes quedan.',
      options: (ctx) => [
        {
          id: 'kept',
          text: `${listed(rollbackTargets(prodWorld(ctx)))}: las que guardamos`,
          correct: true,
          reply: (now) => {
            const pending = pendingTasks(now);
            return [lucia(pending.length ? `${PENDING_PREFIX} ${pending.join(' y ')}.` : 'Eso 👌')];
          },
        },
        {
          id: 'any',
          text: 'A cualquiera: se reconstruyen en un minuto',
          reply: [
            lucia(
              'Las nuevas, casi. Pero la `4f2a91c` no usaba el lockfile: la imagen guardada tiene el `dbpool-lite` que andaba, y reconstruida hoy traería la 2.4.0, la que nos rompió todo el jueves. Por eso se guarda ya construida.',
            ),
          ],
        },
        {
          id: 'running-only',
          text: 'Solo a `7b3e5a0`: es la única que usa un contenedor',
          reply: [
            lucia(
              'Esa es la que corre hoy. Las otras están justamente para eso, aunque no las use nadie.',
            ),
          ],
        },
        {
          id: 'none',
          text: 'A ninguna: el `builder prune` borró todo',
          reply: [lucia('Borró la caché de build, no las imágenes.')],
        },
      ],
    },
  ],
  // 3 s after the right answer when nothing was pending; otherwise on the output that completes it.
  complete: (ctx) =>
    challengeState(ctx) &&
    ((ctx.transcript ?? []).some(
      (t) => t.kind === 'message' && t.text.startsWith(PENDING_PREFIX),
    ) ||
      fired(ctx, CH_CLOSE_WAIT)),
  hints: [
    'Tres cosas: la imagen de la v2.2 con su nombre de siempre, el volumen viejo de redis que ya no usa ningún contenedor, y a qué versiones de la API se puede volver.',
    'La imagen se construye en `/srv/build/lumen/api`, con el commit de `HEAD` en el tag. Los dos volúmenes de redis se ven iguales: ¿cómo le pedís a `docker volume ls` solo los que no usa nadie? Y acordate qué `prune` borra solo lo anónimo. Las versiones: `docker images`.',
    '`docker build -t lumen-api:$(git rev-parse --short HEAD) .` en `/srv/build/lumen/api`. `docker volume ls -f dangling=true` muestra el huérfano, y `docker volume prune` lo borra (solo los anónimos sin contenedor). Y `docker images lumen-api`: se puede volver a las que guardamos.',
  ],
  reactions: [
    // Line 2: on the next command after Nico's line, or 15 s after it.
    {
      id: CH_LINE2_NEXT,
      when: (e, ctx) => e.type === 'shell.line' && !fired(ctx, CH_LINE2_WAITED),
      say: [lucia('Dale, construila vos, con su commit en el tag.')],
    },
    {
      id: CH_LINE2_WAITED,
      holds: (ctx) => !fired(ctx, CH_LINE2_NEXT),
      for: 15_000,
      say: [lucia('Dale, construila vos, con su commit en el tag.')],
    },
    // Line 3, the orphan: when the v2.2's build ended, or 90 s after line 2; not if it is gone.
    {
      // script gap: «when the build ends» is said after typing time (4 s), so it never arrives
      // in the same burst as line 2 when the build is the command that brought line 2.
      id: CH_LINE3_BUILT,
      holds: (ctx) =>
        chLine2(ctx) && v22Built(ctx) && !orphanGone(ctx) && !fired(ctx, CH_LINE3_WAITED),
      for: TYPING,
      say: ORPHAN_LINE,
    },
    {
      id: CH_LINE3_WAITED,
      holds: (ctx) => chLine2(ctx) && !orphanGone(ctx) && !fired(ctx, CH_LINE3_BUILT),
      for: 90_000,
      say: ORPHAN_LINE,
    },
    // After line 3: the next command, 10 s, or 20 s once the image exists (D231).
    {
      id: CH_AFTER3_NEXT,
      when: (e, ctx) => e.type === 'shell.line' && chLine3(ctx),
      say: [],
    },
    { id: CH_AFTER3_10S, holds: chLine3, for: 10_000, say: [] },
    {
      id: CH_AFTER3_20S,
      holds: (ctx) => chLine3(ctx) && v22Built(ctx),
      for: 20_000,
      say: [],
    },
    {
      id: CH_CLOSE_WAIT,
      holds: (ctx) => answered('ch8-rollback')(ctx) && challengeState(ctx),
      for: 3_000,
      say: [],
    },
    builtWithoutTag,
    builtWithoutCommit,
    builtLatest,
  ],
  closing: [nico('¡Gracias! Mañana la deployamos 🚀')],
};

// --- Act close: the Wiki update (W13–W15) ----------------------------------------------------------

const wikiClose: LumenMission = {
  id: WIKI8,
  title: 'La wiki',
  type: 'answer',
  // W13 is applied at Lucía's first message.
  effects: ['wiki.w13'],
  trigger: [
    lucia('Última wiki de la semana, prometido 😄 La regla de las tres versiones la escribo yo.'),
    lucia('Lo del disco y los logs, vos.'),
  ],
  goal: 'Ayudala a Lucía a sumar a la wiki lo que aprendiste hoy.',
  questions: [
    {
      id: 'w14-disk',
      ask: [lucia('En el runbook: el disco se llena. ¿Qué anotamos?')],
      options: [
        // D244: decoys a dev who half-learned the act would write.
        {
          id: 'system-df',
          text: '`docker system df` y borrar lo que más pese ahí',
          reply: [lucia('Hoy lo más pesado ni aparecía en `system df` 😉')],
        },
        {
          id: 'measure',
          text: 'Medir (`df`, `docker system df` y los logs) y limpiar con criterio',
          correct: true,
          effects: ['wiki.w14'],
          reply: [lucia('Eso. Medir primero, como con todo.')],
        },
        {
          id: 'truncate',
          text: 'Vaciar los logs con `truncate` cuando el disco pase el 90 %',
          reply: [
            lucia('Sirve de emergencia, pero sin rotación vuelve a llenarse. ¿Y si es otra cosa?'),
          ],
        },
      ],
    },
    {
      id: 'w15-logging',
      ask: [lucia('¿Y qué lleva todo servicio nuevo, para que no nos pase de nuevo?')],
      options: [
        // D244: half-right decoys.
        {
          id: 'daemon-json',
          text: 'Nada: alcanza con ponerlo una vez en el `daemon.json`',
          reply: [
            lucia(
              'Ayuda para los nuevos, pero los que ya existen no se enteran. Y en el `compose.yaml` queda a la vista.',
            ),
          ],
        },
        {
          id: 'log-level',
          text: '`LOG_LEVEL: info`, nunca `debug`',
          reply: [
            lucia(
              'Ayuda, pero un servicio con mucho tráfico llena el disco igual, solo que más despacio.',
            ),
          ],
        },
        {
          id: 'logging',
          text: 'Un bloque `logging` con `max-size` y `max-file`',
          correct: true,
          effects: ['wiki.w15'],
          reply: [lucia('Eso. Y la base y redis lo toman la próxima vez que se recreen.')],
        },
      ],
    },
  ],
  hints: [],
  closing: [lucia('Y alertas de disco: otra más para la lista de «lo que todavía no tenemos» 😅')],
};

// --- The act ---------------------------------------------------------------------------------------

export const act8: Act<DockerWorld, LumenEvent> = {
  id: 'act8',
  title: 'Acto 8 — No space left on device',
  initialState: act8World,
  transition: [],
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'Se llenó el disco de prod-01 y el build falla. Medís qué ocupa lugar, ponés rotación a los logs y limpiás sin borrar las imágenes que necesitás para volver atrás.',
    topics: ['Qué ocupa el disco en Docker', 'Rotación de logs', 'Limpiar sin romper el rollback'],
    commands: ['df -h', 'docker system df', 'docker image prune', 'docker builder prune'],
  },
  intro: 'El miércoles',
  premise:
    'Miércoles. El build de la v2.2 falla: no queda disco en prod-01. Encontrá qué lo llenó y limpiá sin tirar lo que necesitás para volver atrás.',
  // Only when the act is entered from the catalog (D246; script, "Entering an act directly").
  recap: [
    lucia(
      '¡Hola! Soy Lucía, tech lead de Plataforma. El lunes un deploy tiró prod: la levantamos y la pasamos a su propia red, `lumen`.',
    ),
    lucia(
      'Ya corre la v2.1 con recos, el servicio de recomendaciones de Nico. Hoy Nico construye la v2.2 acá, en prod-01.',
    ),
  ],
  assumes:
    'Este acto asume que ya sabés moverte por `prod-01`, usar `docker ps`, `docker images`, `logs`, `inspect` (con `-f`) y `docker build -t lumen-api:<commit> .` en `/srv/build/lumen/api`; que un cambio en el `compose.yaml` se aplica con `docker compose up -d` y recrea el contenedor; que la API se vuelve atrás con el tag de una imagen anterior, así que esas imágenes tienen que estar, y que la `c5a09f3` nunca anduvo; que desde el lockfile (`npm ci`) una build de cero da lo mismo; que hay volúmenes con nombre y anónimos, y un `volume prune` que borra solo los anónimos; y que el lunes, con el `down` de Nico, el volumen anónimo viejo de redis quedó huérfano, sin contenedor.',
  // Every entry up to Act 7 is available from the start of Act 8.
  manual: MANUAL.filter((e) => e.act <= 7).map((e) => e.id),
  mapStart: [
    'all',
    'env-file',
    'resources',
    'images',
    'act5',
    'deploy',
    'storage',
    'act6',
    'act6-storage',
    'act6-backups',
    'act6-restore',
    'act7',
    'act7-missing',
    'act7-dns',
    'act7-project',
    'act8',
  ],
  mapReveal: ['act8-done'],
  // Every act-wide reaction and guard is said in «Devs» too (D217); Caro's stay in «Tickets».
  reactions: [
    dockerOnNotebook,
    sshFromProd,
    literalPassword,
    volumeInUse,
    editsFilesButM82,
    storeDown,
    composeV1,
    exportedApiTag,
    permissionDenied,
    globBeforeSudo,
    sudoDocker,
    logRemoved,
    logTruncated,
    inUseLumen,
    inUseData,
    lowDisk,
    checkoutsHang,
  ].map((r) => ({ ...r, say: sayIn(TEAM, r.say) })),
  guards: GUARDS.map((g) => ({ ...g, say: g.say.map((m) => ({ to: TEAM, ...m })) })),
  // M8.1, M8.3 and the challenge are talks with Nico: they happen in the team's channel.
  // Everything in «Devs» (D217, D221): missions, the Wiki close and the act's last lines.
  missions: [teamMission(m81), teamMission(m82), teamMission(m83)],
  challenge: teamMission(challenge),
  epilogue: teamMission(wikiClose),
  closing: [
    lucia(
      'Arrancaste hace nueve días mirando `docker ps`, y hoy ordenaste el disco de prod sin tirar ni una versión 🙌',
    ),
    lucia(
      'Ya sos parte del equipo de verdad. Mañana, deploy de la v2.2: con `--wait`, sin `down`, y con backup antes 😉',
    ),
  ].map(inTeam),
  estimatedMinutes: 23,
};
