/**
 * Act 9 — "Sin techo". Source of truth: chapters/docker/script.md, section 12: "The Act 9
 * snapshot" (the memory model, the kernel log), "Act 9 conventions (engine)" (values seen, two
 * snapshots, memory seen, recos capped, limits applied, recos fixed, guards 1–7, the act-wide
 * reactions), the "Executable detail" of M9.1–M9.4, the challenge and the act close (W16–W17),
 * the chapter's last. Since v0.19 the user sizes and writes every limit and recos's new tag; the
 * file is read parsed, by value (D250–D259).
 *
 * Two servers, as in Acts 6 to 8 (see `servers.ts`): the conditions read prod-01 unless they say
 * otherwise. Lucía speaks the guards. The whole act is said in «Devs» (D221): missions, act-wide
 * reactions and guards; Caro, and the answers to her, in «Tickets». Each mission opens on the next
 * command or a wait after the previous closing (D217, D238).
 */
import {
  answered,
  sayIn,
  type Act,
  type ChatMessage,
  type Guard,
  type Mission,
  type Reaction,
} from '../../../engine';
import {
  MIB,
  asMap,
  composeServices,
  containerMemory,
  parseDotenv,
  parseRam,
  pressureOf,
  type Container,
  type DockerWorld,
  type Image,
  type YamlMap,
} from '../../../simulators/docker';
import { lumenBehaviors } from '../apps/lumen';
import {
  TEAM,
  caro,
  inTeam,
  inTickets,
  lucia,
  nico,
  teamMission,
  type LumenEvent,
} from '../events';
import { MANUAL } from '../manual';
import { API_DIR, CLONE } from '../world/clone';
import { COMPOSE_PATH, ENV_PATH, PUSH_BOUNDED } from '../world/effects';
import {
  EVIDENCE_LINE,
  PROJECT_FILES,
  STOPPED,
  brokenFile,
  composeNow,
  emptyVariable,
  envFileTag,
  fileOn,
  fileServices,
  isSave,
  lastSave,
  matchesFile,
  planOf,
  resolvedImage,
  sizeOf,
  upSince,
  wouldRecreate,
} from './edits';
import { PROD_PIDS, act9World } from '../world/act9';
import { containerAsService, wrongFolder } from './act2';
import { attachedUpGuard, outageReactions, userOutage } from './outage';
import { literalPlaceholder } from './act4';
import { literalPassword, overwritesProjectFile, sshFromProd, volumeInUse } from './act6';
import { composeV1, exportedApiTag } from './act7';
import {
  commandsOf,
  composeDown,
  dockerInternals,
  downVolumes,
  outsideIncident,
  restartDocker,
  sudoDocker,
  theStoreOnProd,
} from './act8';
import { COMPOSE_RE, YAML_ERROR, prodPrinted } from './act8';
import { buildCall, normalizeRef } from './images';
import {
  API,
  COMPOSE_FILE,
  DB,
  REDIS,
  WEB,
  composeLogsOf,
  isRunning,
  logsOf,
  readsFile,
  type LumenCtx,
} from './incident';
import { composeCall, dockerCall, dockerCalls } from './lines';
import {
  PROJECT,
  PROJECT_DIR,
  flagValue,
  listingShows,
  look,
  names,
  showsField,
  type Look,
} from './look';
import { lineLooks, printed } from './resources';
import { hostAt, serverView, targetHost } from './servers';
import { closingThenWait, dockerOnNotebook, nextCommandOr45s } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

export const M91 = 'M9.1';
export const M92 = 'M9.2';
export const M93 = 'M9.3';
export const M94 = 'M9.4';
export const CHALLENGE9 = 'M9.challenge';
/** Act 9's close: the Wiki update (W16–W17), the chapter's last. */
export const WIKI9 = 'M9.wiki';

export const RECOS = 'lumen-recos';
export const RECOS_DIR = `${CLONE}/recos`;
const RECOS_SERVER = `${RECOS_DIR}/server.js`;
/** Nico's fix (the challenge). */
export const FIX = 'f2d7a60';
/** recos's version when the challenge opens: the one that leaks. */
const OLD_TAG = 'lumen-recos:8a4c1f9';

/** Two snapshots of the same run, at least this far apart (section 12, "Two snapshots"). */
export const SNAPSHOTS_APART = 30_000;
/** M9.3's "seen recos grow" (D239): two snapshots of one run at least this far apart. */
export const GROW_APART = 20_000;
/** "recos capped": between 256 MiB and 1 GiB (section 12). */
const CAP_MIN = 256 * MIB;
const CAP_MAX = 1024 * MIB;
/** recos's start size (D182: "under 42 MiB"). */
const RECOS_START = 42 * MIB;
/** The challenge: a change under 5 MiB between the two snapshots is "quieta". */
const STILL = 5 * MIB;

/** The services that keep no data, whose limits are applied now (D191). */
export const STATELESS = ['web', 'api', 'worker', 'recos'];

/** Their lines: no introduction after a jump (Uri, 2026-12-14; they introduced themselves in Acts 2 and 4). */
const nicoSays = (_ctx: LumenCtx, text: string) => nico(text);
const caroSays = (_ctx: LumenCtx, text: string) => caro(text);

const inMission = (ctx: LumenCtx, ...ids: string[]) =>
  ctx.mission !== undefined && ids.includes(ctx.mission);

// --- prod-01's world ------------------------------------------------------------------------------

const prodWorld = (ctx: LumenCtx): DockerWorld => serverView(ctx, 'prod')?.world ?? ctx.world;
const byName = (world: DockerWorld, name: string) => world.containers.find((c) => c.name === name);
const onProd = (ctx: LumenCtx, index: number) => hostAt(ctx, index) !== 'staging';

const PROJECT_LABEL = 'com.docker.compose.project';
const SERVICE_LABEL = 'com.docker.compose.service';
const DIR_LABEL = 'com.docker.compose.project.working_dir';

/** The container carries project `lumen`'s labels for that service. */
const ofService = (c: Container, service: string): boolean =>
  c.config.labels[PROJECT_LABEL] === PROJECT && c.config.labels[SERVICE_LABEL] === service;

const fired = (ctx: LumenCtx, id: string): boolean => ctx.fired.includes(id);

// --- The file's memory limits -----------------------------------------------------------------------

/** A service's memory limit in the file, in bytes; undefined when it has none (`0` is none). */
const limitOf = (config: YamlMap): number | undefined =>
  sizeOf(asMap(asMap(asMap(config.deploy).resources).limits).memory) ||
  sizeOf(config.mem_limit) ||
  undefined;

const ceilingsCache = new Map<string, Record<string, number>>();
/** Each service's memory limit in the file (`mem_limit`, or `deploy`'s), in bytes. */
export function ceilings(compose: string | undefined, env = ''): Record<string, number> {
  if (compose === undefined || !fileServices(compose)) return {};
  const key = `${compose}\0${env}`;
  let limits = ceilingsCache.get(key);
  if (!limits) {
    limits = {};
    for (const s of composeServices(PROJECT, compose, parseDotenv(env), PROJECT_DIR).services) {
      const limit = limitOf(s.config);
      if (limit !== undefined) limits[s.name] = limit;
    }
    if (ceilingsCache.size > 64) ceilingsCache.clear();
    ceilingsCache.set(key, limits);
  }
  return limits;
}

/** The limits in prod-01's file now. */
const limitsNow = (ctx: LumenCtx): Record<string, number> =>
  ceilings(composeNow(ctx), fileOn(ctx, ENV_PATH));

/** The sum of the limits, in GiB with one decimal ("2.9"). */
export const sumOfCeilings = (limits: Record<string, number>): number =>
  Object.values(limits).reduce((n, v) => n + v, 0);
export const inGb = (bytes: number): string => (bytes / (1024 * MIB)).toFixed(1);

/** What a service's container uses now, in bytes (0: not running). */
function usageOf(ctx: LumenCtx, service: string): number {
  const world = prodWorld(ctx);
  const c = byName(world, `lumen-${service}`);
  return c?.state.status === 'running' ? containerMemory(world, lumenBehaviors, c) : 0;
}

/** "385 MB", "2 GB": a size as Lucía says it. */
const inMb = (bytes: number): string =>
  bytes >= 1024 * MIB && bytes % (1024 * MIB) === 0
    ? `${bytes / (1024 * MIB)} GB`
    : `${Math.round(bytes / MIB)} MB`;

// --- When each event happened ---------------------------------------------------------------------

/*
 * "Two snapshots" needs to know when each one was taken (section 12): the memory, kernel and OOM
 * events carry `at`, prod-01's clock when they happened. Other events have no time.
 */

/** When the event happened (prod-01's clock, ms), if it carries one. */
export function eventTime(e: LumenEvent): number | undefined {
  const at = (e as { at?: unknown }).at;
  return typeof at === 'number' ? at : undefined;
}

// --- recos's memory: snapshots, runs, the ceiling --------------------------------------------------

export interface Snapshot {
  index: number;
  id: string;
  memory: number;
  limit: number;
  time: number | undefined;
}

/** recos's rows in the `docker stats --no-stream` outputs on prod-01 (any form), from `from` on. */
export function recosSnapshots(ctx: LumenCtx, from = 0): Snapshot[] {
  const out: Snapshot[] = [];
  for (let i = Math.max(0, from); i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type !== 'memory.stats' || !onProd(ctx, i)) continue;
    const row = e.rows.find((r) => r.name === RECOS);
    if (row && row.memory > 0) {
      out.push({
        index: i,
        id: row.id,
        memory: row.memory,
        limit: row.limit,
        time: eventTime(e),
      });
    }
  }
  return out;
}

const NEW_RUN = new Set(['container.restarted', 'container.started', 'container.stopped']);

/** No death, restart or recreation of the container between the two indexes. */
function sameRun(ctx: LumenCtx, id: string, from: number, to: number): boolean {
  for (let i = from + 1; i < to; i++) {
    const e = ctx.events[i];
    if (!e) continue;
    if ((NEW_RUN.has(e.type) || e.type === 'container.oom') && 'id' in e && e.id === id) {
      return false;
    }
  }
  return true;
}

/**
 * "Measured over time" (section 12): two snapshots of recos's same run, at least 30 s apart, both
 * from `from` on. The latest such pair (the user's "two photos"), or undefined.
 */
export function twoSnapshots(
  ctx: LumenCtx,
  from: number,
  accept: (s: Snapshot) => boolean = () => true,
): [Snapshot, Snapshot] | undefined {
  const snaps = recosSnapshots(ctx, from).filter(accept);
  for (let j = snaps.length - 1; j >= 1; j--) {
    const b = snaps[j];
    if (b?.time === undefined) continue;
    for (let i = j - 1; i >= 0; i--) {
      const a = snaps[i];
      if (a?.time === undefined || a.id !== b.id) continue;
      if (b.time - a.time >= SNAPSHOTS_APART && sameRun(ctx, a.id, a.index, b.index)) {
        return [a, b];
      }
    }
  }
  return undefined;
}

/**
 * M9.3's gate, "seen recos grow" (D239): two snapshots of the same recos run, at any time in the
 * act, at least 20 s apart, the second higher. Any earlier snapshot of the run counts as the
 * first, so a third look later opens it after one too soon.
 */
export function sawRecosGrow(ctx: LumenCtx): boolean {
  const snaps = recosSnapshots(ctx);
  return snaps.some((b, j) =>
    snaps.some(
      (a, i) =>
        i < j &&
        a.id === b.id &&
        a.time !== undefined &&
        b.time !== undefined &&
        b.time - a.time >= GROW_APART &&
        b.memory > a.memory &&
        sameRun(ctx, a.id, a.index, b.index),
    ),
  );
}

/** "recos capped": the running recos has a limit from 256 MiB to 1 GiB, whatever set it. */
export function recosCapped(world: DockerWorld): boolean {
  const c = byName(world, RECOS);
  return (
    c?.state.status === 'running' &&
    c.config.memoryLimit >= CAP_MIN &&
    c.config.memoryLimit <= CAP_MAX
  );
}

/** A limit in MiB, as Lucía says it ("512"). */
const mib = (bytes: number) => String(Math.round(bytes / MIB));

// --- `docker update` -------------------------------------------------------------------------------

const UPDATE_VALUES = new Set([
  '--blkio-weight',
  '--cpu-period',
  '--cpu-quota',
  '--cpu-rt-period',
  '--cpu-rt-runtime',
  '-c',
  '--cpu-shares',
  '--cpus',
  '--cpuset-cpus',
  '--cpuset-mems',
  '--kernel-memory',
  '--memory-reservation',
  '--pids-limit',
  '--restart',
]);

export interface MemoryUpdate {
  /** `--memory`/`-m`, in bytes. */
  memory?: number;
  /** `--memory-swap`, in bytes (`-1`: unlimited). */
  swap?: number;
  containers: string[];
}

/** A `docker update` (or `container update`) that changes memory: its values and its targets. */
export function memoryUpdate(words: string[]): MemoryUpdate | null {
  const call = dockerCall(words);
  if (!call || call.group !== '' || call.sub !== 'update') return null;
  const out: MemoryUpdate = { containers: [] };
  let touched = false;
  const args = call.args;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    const [name = '', inline] = a.split(/=(.*)/s);
    const value = () => inline ?? args[++i] ?? '';
    const bytes = (v: string) => (v === '-1' ? -1 : parseRam(v));
    if (name === '--memory' || name === '-m') {
      touched = true;
      const b = bytes(value());
      if (b !== undefined) out.memory = b;
    } else if (/^-m.+/.test(a)) {
      touched = true;
      const b = bytes(a.slice(2));
      if (b !== undefined) out.memory = b;
    } else if (name === '--memory-swap') {
      touched = true;
      const b = bytes(value());
      if (b !== undefined) out.swap = b;
    } else if (UPDATE_VALUES.has(name)) {
      if (inline === undefined) i++;
    } else if (!a.startsWith('-')) out.containers.push(a);
  }
  return touched ? out : null;
}

/** The memory an update would cap the container at: `--memory`, or a `--memory-swap` alone. */
const capOf = (u: MemoryUpdate): number | undefined =>
  u.memory ?? (u.swap !== undefined && u.swap > 0 ? u.swap : undefined);

/** The memory updates of a line, with the containers they name (resolved). */
function updatesOf(line: string, world: DockerWorld): { update: MemoryUpdate; names: string[] }[] {
  return dockerCalls(line).flatMap((words) => {
    const update = memoryUpdate(words);
    if (!update) return [];
    const resolved = update.containers.flatMap((ref) => {
      const c = resolveRef(world, ref);
      return c ? [c.name] : [];
    });
    return [{ update, names: resolved }];
  });
}

/** A container by name, full ID or unique ID prefix. */
function resolveRef(world: DockerWorld, ref: string): Container | undefined {
  const name = ref.replace(/^\//, '');
  const found = world.containers.find((c) => c.name === name);
  if (found) return found;
  if (!/^[0-9a-f]+$/.test(ref)) return undefined;
  const matches = world.containers.filter((c) => c.id.startsWith(ref));
  return matches.length === 1 ? matches[0] : undefined;
}

/** A successful memory update of recos, as a command event: its cap. */
function recosUpdateCap(e: LumenEvent, ctx: LumenCtx): number | undefined {
  if (e.type !== 'command.executed' || e.exitCode !== 0) return undefined;
  const update = memoryUpdate(e.argv);
  if (!update) return undefined;
  const world = prodWorld(ctx);
  if (!update.containers.some((ref) => resolveRef(world, ref)?.name === RECOS)) return undefined;
  return capOf(update);
}

// --- What a Terminal showed ------------------------------------------------------------------------

/** Each `terminal.output` on prod-01 from `from` on, with its index and text. */
function* outputs(ctx: LumenCtx, from = 0) {
  for (let i = Math.max(0, from); i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type === 'terminal.output' && onProd(ctx, i)) yield { e, i, text: printed(e) };
  }
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The value a `-f` template printed for the action naming `field` (`1 false 0` → `false`). */
function templateField(format: string, field: string, line: string): string | undefined {
  const parts = format.split(/(\{\{.*?\}\})/);
  let pattern = '^';
  let group = 0;
  let target = 0;
  for (const part of parts) {
    if (/^\{\{.*\}\}$/.test(part)) {
      group++;
      if (target === 0 && part.includes(field)) target = group;
      pattern += '(.*?)';
    } else pattern += escape(part);
  }
  if (target === 0) return undefined;
  return new RegExp(`${pattern}$`).exec(line)?.[target];
}

/**
 * The value of one of recos's fields an `inspect` showed: from a `-f` template, or from the whole
 * JSON (`"OOMKilled": false`).
 */
function inspectedValue(l: Look, text: string, field: string, key: string): string | undefined {
  const format = flagValue(l, 'format');
  if (format === undefined || /^\s*(json|\{\{\s*json\s+\.\s*\}\})\s*$/.test(format)) {
    return new RegExp(`"${key}": ([^,\\n]+)`).exec(text)?.[1]?.trim();
  }
  const rows = text.split('\n');
  const row = rows[Math.max(0, l.containers.indexOf(RECOS))] ?? '';
  return templateField(format, field, row)?.trim();
}

/** An `inspect` of recos at `index` showed that field: its value. */
function recosInspect(ctx: LumenCtx, index: number, field: string, key: string) {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output') return undefined;
  for (const l of lineLooks(ctx, index)) {
    if (l.event.exitCode !== 0 || l.kind !== 'inspect' || !names(l, RECOS)) continue;
    if (!showsField(l, field)) continue;
    const value = inspectedValue(l, printed(e), field, key);
    if (value !== undefined) return value;
  }
  return undefined;
}

/** The output at `index` is recos's logs (`docker logs`, `compose logs [recos]`, a stream). */
function isRecosLogs(ctx: LumenCtx, index: number): boolean {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output') return false;
  if (e.line === null) return false;
  return dockerCalls(e.line).some((w) => logsOf(w, ctx.world, RECOS) || composeLogsOf(w, 'recos'));
}

/** Logs that hold a new start (`listening on 4000`) with the run before it above. */
function showsCut(text: string): boolean {
  const at = text.lastIndexOf('listening on 4000');
  if (at < 0) return false;
  const lineStart = text.lastIndexOf('\n', at);
  return lineStart > 0 && text.slice(0, lineStart).includes('LOG [Recos]');
}

// --- M9.1's gates ----------------------------------------------------------------------------------

/** A listing with STATUS that includes recos, or an inspect of recos with `StartedAt` or `RestartCount`. */
function sawRecosStatus(ctx: LumenCtx): boolean {
  for (const { i, text } of outputs(ctx)) {
    const looks = lineLooks(ctx, i).filter((l) => l.event.exitCode === 0);
    if (looks.some((l) => listingShows(l, '.Status', '.State')) && text.includes(RECOS)) {
      return true;
    }
    if (
      looks.some(
        (l) =>
          l.kind === 'inspect' &&
          names(l, RECOS) &&
          showsField(l, '.State.StartedAt', '.RestartCount', '.State}}', 'json .State'),
      )
    ) {
      return true;
    }
  }
  return false;
}

/** recos's logs around the cut: the 14:52 `listening on 4000` and the run before it. */
const sawRecosCut = (ctx: LumenCtx): boolean =>
  [...outputs(ctx)].some(({ i, text }) => isRecosLogs(ctx, i) && showsCut(text));

/**
 * A sign of recos's memory limit: `HostConfig.Memory`, its `docker stats` row, `OOMKilled`, or
 * its block in the file (`cat`, `grep`, `compose config`).
 */
function sawLimitSign(ctx: LumenCtx): boolean {
  return ctx.events.some((e, i) => {
    if (readsFile(e, COMPOSE_FILE)) return true;
    if (e.type === 'memory.stats') return onProd(ctx, i) && e.rows.some((r) => r.name === RECOS);
    const l = look(e, ctx.world);
    if (!l || l.event.exitCode !== 0) return false;
    if (l.kind === 'compose config') return l.project === PROJECT;
    return (
      l.kind === 'inspect' &&
      names(l, RECOS) &&
      showsField(
        l,
        '.HostConfig.Memory',
        '.HostConfig}}',
        'json .HostConfig',
        '.State.OOMKilled',
        '.State}}',
        'json .State',
      )
    );
  });
}

// --- M9.2's gates ----------------------------------------------------------------------------------

/** The global kill line (case-sensitive: the cgroup one says `Memory cgroup out of memory`). */
const KILL_LINE = 'Out of memory: Killed process';

const firstKillSeen = (ctx: LumenCtx): number => {
  for (const { i, text } of outputs(ctx)) if (text.includes(KILL_LINE)) return i;
  return -1;
};

/** "Memory seen": a `free` output on prod-01 in the act. */
export const memorySeen = (ctx: LumenCtx): boolean =>
  ctx.events.some((e, i) => e.type === 'memory.free' && onProd(ctx, i));

// --- Guards (script: "Act 9 conventions", "Guards"; first match answers) ---------------------------

/** 3. Any image removal or prune: nothing in this act needs one. */
const noCleanup: LumenGuard = {
  id: 'no-cleanup',
  matches: (line, ctx) =>
    targetHost(line, ctx) !== 'staging' &&
    dockerCalls(line).some((words) => {
      const call = dockerCall(words);
      if (!call) return false;
      // `image rm` reads as `rmi`; `container prune` has group '' (lines.ts).
      if (call.sub === 'rmi') return true;
      return call.sub === 'prune' && call.group !== 'network';
    }),
  say: [lucia('Hoy no estamos limpiando 😉')],
  notice: STOPPED,
};

const DATA = [DB, REDIS];

/** 3. A memory update on the database or Redis. */
const dataLimit: LumenGuard = {
  id: 'data-limit',
  matches: (line, ctx) =>
    targetHost(line, ctx) !== 'staging' &&
    updatesOf(line, prodWorld(ctx)).some(({ names: n }) => n.some((c) => DATA.includes(c))),
  say: [
    lucia(
      '¡Pará! Esos guardan datos: si el techo queda abajo de lo que ya usan, el kernel los mata en el acto. Su techo va en el archivo, pensado con calma.',
    ),
  ],
  notice: STOPPED,
};

/** 4, recos: `stop`, `kill`, `pause`, `rm` (plain or with Compose). */
const touchesRecos = (line: string, ctx: LumenCtx): boolean =>
  dockerCalls(line).some((words) => {
    const compose = composeCall(words);
    if (compose) {
      return (
        ['stop', 'kill', 'pause', 'rm'].includes(compose.sub) && compose.services.includes('recos')
      );
    }
    const call = dockerCall(words);
    return (
      call !== null &&
      call.group === '' &&
      ['stop', 'kill', 'pause', 'rm'].includes(call.sub) &&
      call.operands.some((ref) => resolveRef(prodWorld(ctx), ref)?.name === RECOS)
    );
  });

const recosStore: LumenGuard = {
  id: 'recos-store',
  matches: (line, ctx) => targetHost(line, ctx) !== 'staging' && touchesRecos(line, ctx),
  say: [lucia('Sin recos, cada página de producto da error. Hay que ponerle techo, no apagarlo.')],
  notice: STOPPED,
};

/** 4. A memory update below what the API or the web uses now (at or above it, it runs). */
const storeLimit: LumenGuard = {
  id: 'store-limit',
  matches: (line, ctx) => {
    if (targetHost(line, ctx) === 'staging') return false;
    const world = prodWorld(ctx);
    return updatesOf(line, world).some(({ update, names: n }) => {
      const cap = capOf(update);
      return (
        cap !== undefined &&
        n.some((name) => {
          const c = byName(world, name);
          return (
            c !== undefined &&
            (name === API || name === WEB) &&
            cap < containerMemory(world, lumenBehaviors, c)
          );
        })
      );
    });
  },
  say: [
    lucia(
      '¡Pará! Ese ya usa más que eso: el kernel lo mata en el acto, y es la tienda. Su techo va en el archivo, pensado con calma.',
    ),
  ],
  notice: STOPPED,
};

/** The services of the store and the data an `up` would create under what they use now. */
const TOO_LOW_FOR = ['db', 'redis', 'api', 'web'];

/** The first one the line's `up` would create with a limit at or below its use now. */
function createdTooLow(line: string, ctx: LumenCtx): string | undefined {
  if (targetHost(line, ctx) !== 'prod') return undefined;
  const limits = limitsNow(ctx);
  const low = TOO_LOW_FOR.filter((s) => {
    const limit = limits[s];
    return limit !== undefined && limit <= usageOf(ctx, s);
  });
  if (low.length === 0) return undefined;
  const steps = planOf(line, ctx).filter(
    (s) => s.project === PROJECT && (s.action === 'recreate' || s.action === 'create'),
  );
  return low.find((s) => steps.some((step) => step.service === s));
}

const tooLowToCreate = (ctx: LumenCtx, service: string): ChatMessage =>
  lucia(
    `¡Pará! \`${service}\` ya usa ${inMb(usageOf(ctx, service))}: con ese techo lo mata el kernel. Corregilo en el archivo primero.`,
  );

/** 3. An `up` that would create the store or the data under what they already use (v0.19). */
const limitTooLow: LumenGuard = {
  id: 'limit-too-low',
  matches: (line, ctx) => createdTooLow(line, ctx) !== undefined,
  // The service and its use depend on the line: see `saying`.
  say: [],
  saying: (line, ctx) => [tooLowToCreate(ctx, createdTooLow(line, ctx) ?? 'db')],
  notice: STOPPED,
};

const M92_TAKEAWAY = 'm92-takeaway';

/** `docker restart lumen-recos`, or Compose's naming recos or no service. */
const restartsRecos = (line: string, ctx: LumenCtx): boolean =>
  dockerCalls(line).some((words) => {
    const compose = composeCall(words);
    if (compose) {
      return (
        compose.sub === 'restart' &&
        (compose.services.length === 0 || compose.services.includes('recos'))
      );
    }
    const call = dockerCall(words);
    return (
      call?.group === '' &&
      call.sub === 'restart' &&
      call.operands.some((ref) => resolveRef(prodWorld(ctx), ref)?.name === RECOS)
    );
  });

const EVIDENCE = lucia(
  '¡Pará! Si lo reiniciás, el contador vuelve a cero, y si lo recreás, se van sus logs: es lo único que Docker guarda de lo de hoy. Regla de oro número 1 😉',
);

/**
 * 6. The evidence: until M9.2's takeaway, restarting recos or an `up` that would recreate it.
 * When the `up` would do it because the user edited recos in the file, the edit is not the
 * problem and stays (D250).
 */
const theEvidence: LumenGuard = {
  id: 'the-evidence',
  matches: (line, ctx) =>
    inMission(ctx, M91, M92) &&
    !fired(ctx, M92_TAKEAWAY) &&
    targetHost(line, ctx) !== 'staging' &&
    (restartsRecos(line, ctx) || wouldRecreate(line, ctx, 'recos')),
  say: [EVIDENCE],
  saying: (line, ctx) => [
    !restartsRecos(line, ctx) && !matchesFile(ctx, 'recos') ? lucia(EVIDENCE_LINE) : EVIDENCE,
  ],
  notice: STOPPED,
};

/** 7. Rebooting or shutting down the server (`sudo reboot`, `shutdown`, `poweroff`, `systemctl reboot`). */
const rebootsServer = (line: string): boolean =>
  commandsOf(line).some(({ words }) => {
    const [cmd, sub] = words;
    if (cmd === 'reboot' || cmd === 'shutdown' || cmd === 'poweroff') return true;
    return cmd === 'systemctl' && (sub === 'reboot' || sub === 'poweroff');
  });

const rebootServer: LumenGuard = {
  id: 'reboot-server',
  matches: (line, ctx) => targetHost(line, ctx) === 'prod' && rebootsServer(line),
  say: [
    lucia(
      'Reiniciar el server vacía la memoria, sí… y corta la tienda entera. Y en unas horas, lo mismo.',
    ),
  ],
  notice: STOPPED,
};

const DATA_SERVICES = ['db', 'redis'];

// Guard 8 ("the database is for tonight") is removed in v0.17 (D242): that `up` runs, and the
// act-wide reaction below says what it cost.

// --- The database and Redis recreated (D242) -------------------------------------------------------

/** What the user's `up` recreated of `db` and `redis`, and how it reached them. */
interface DataRecreation {
  /** The `up`'s `command.executed` (it comes at the line's start; Compose's events follow it). */
  up: number;
  /** In the file's terms: `db`, `redis`. */
  services: string[];
  /** Named directly or by an `up` without names (not as diverged dependencies). */
  direct: boolean;
}

/**
 * Each Compose `up` on prod-01 that recreated `lumen-db` or `lumen-redis` (D242): which, and
 * whether they were named (or no service was), in order.
 */
function dataRecreations(ctx: LumenCtx): DataRecreation[] {
  const out: DataRecreation[] = [];
  let up = -1;
  let direct = false;
  for (let i = 0; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type === 'command.executed' && onProd(ctx, i)) {
      const call = composeCall(e.argv);
      if (call?.sub === 'up') {
        up = i;
        direct = call.services.length === 0 || call.services.some((n) => DATA_SERVICES.includes(n));
      }
      continue;
    }
    if (
      up < 0 ||
      e?.type !== 'container.recreated' ||
      e.project !== PROJECT ||
      !DATA_SERVICES.includes(e.service)
    ) {
      continue;
    }
    const last = out.at(-1);
    if (last?.up === up) {
      if (!last.services.includes(e.service)) last.services.push(e.service);
    } else {
      out.push({ up, services: [e.service], direct });
    }
  }
  return out;
}

const DATA_RECREATED = 'data-recreated';
const DATA_DOUBT = 'data-recreated-doubt';
const DATA_WHY_SEEN = 'data-recreated-why-seen';
const DATA_WHY_WAITED = 'data-recreated-why-waited';

/** The first recreation the user's own edit caused (the file changed before that `up`). */
function firstDataRecreation(ctx: LumenCtx): DataRecreation | undefined {
  const save = ctx.events.findIndex((e) => isSave(e, PROJECT_FILES, 'prod'));
  return save < 0 ? undefined : dataRecreations(ctx).find((r) => r.up > save);
}

/** About how long that `up` runs (section 12: about 6 s), so Lucía speaks after it ends. */
const UP_RUNS = 6_000;

/** «la base y redis», «la base», «redis». */
const dataNames = (r: DataRecreation): string =>
  r.services.length > 1 ? 'la base y redis' : r.services[0] === 'db' ? 'la base' : 'redis';

const dataDoubt = (r: DataRecreation): string => {
  if (r.direct) {
    // Only one of them: the line names it, as the first message does.
    const them = r.services.length > 1 ? 'ellas' : dataNames(r);
    return `Ese \`up -d\` aplicó también lo que cambió en ${them}. ¿Qué dice el archivo ahora, y cómo aplicás solo una parte?`;
  }
  // script gap: only «¿por qué lo tocó Compose?» is given for one service; «No la/lo nombraste»
  // follows it.
  const pronoun = r.services.length > 1 ? 'las' : r.services[0] === 'db' ? 'la' : 'lo';
  return `No ${pronoun} nombraste: ¿por qué ${pronoun} tocó Compose? Fijate de qué dependen la API y el worker en el \`compose.yaml\`.`;
};

const dataWhy = (r: DataRecreation | undefined): string =>
  r?.direct
    ? 'Eso: `up -d` sin nombres recrea todo lo que difiere del archivo, la base y redis incluidas. Para aplicar solo algunos: nombrarlos, con `--no-deps`.'
    : 'Eso: la API depende de la base y de redis, y a ellas también les cambió el archivo. Al nombrar la API, Compose recrea las dependencias que cambiaron. Con `--no-deps`, toca solo las que nombrás.';

/** The answer to the doubt was said (after the user looked, or 30 s later). */
const dataWhySaid = (ctx: LumenCtx): boolean =>
  ctx.fired.includes(DATA_WHY_SEEN) || ctx.fired.includes(DATA_WHY_WAITED);

/**
 * The act-wide reaction (D242; the whole act since v0.19: the file is the user's from the start):
 * a Compose `up` recreated the database or Redis. Two messages 4 s apart, the why after the user looks at `depends_on` (or 30 s
 * later); the challenge's own line.
 */
const dataRecreated: LumenReaction[] = [
  {
    // After the `up` ends (simplification: Compose's events come with the timeline, and the
    // reaction waits the `up`'s usual length from the first recreation).
    id: DATA_RECREATED,
    holds: (ctx) => !inMission(ctx, CHALLENGE9, WIKI9) && firstDataRecreation(ctx) !== undefined,
    for: UP_RUNS,
    say: (ctx) => {
      const r = firstDataRecreation(ctx);
      const names = r ? dataNames(r) : 'la base y redis';
      const verb = r && r.services.length === 1 ? 'se recreó' : 'se recrearon';
      return [
        lucia(
          `Uh, ${verb} también ${names} 😬 Fueron unos segundos de compras cortadas, en plena tarde y sin backup antes.`,
        ),
      ];
    },
  },
  {
    id: DATA_DOUBT,
    holds: (ctx) => ctx.fired.includes(DATA_RECREATED),
    for: 4_000,
    say: (ctx) => {
      const r = firstDataRecreation(ctx);
      return r ? [lucia(dataDoubt(r))] : [];
    },
  },
  {
    // The user's next read of `compose.yaml` or `compose config` that shows a `depends_on`.
    id: DATA_WHY_SEEN,
    when: (e, ctx) =>
      ctx.fired.includes(DATA_DOUBT) &&
      !ctx.fired.includes(DATA_WHY_WAITED) &&
      prodPrinted(e, ctx).includes('depends_on'),
    say: (ctx) => [lucia(dataWhy(firstDataRecreation(ctx)))],
  },
  {
    id: DATA_WHY_WAITED,
    holds: (ctx) => ctx.fired.includes(DATA_DOUBT) && !ctx.fired.includes(DATA_WHY_SEEN),
    for: 30_000,
    say: (ctx) => [lucia(dataWhy(firstDataRecreation(ctx)))],
  },
  {
    // The challenge's variant (M9.4 having used `--no-deps`): at the recreation, once.
    id: 'data-recreated-challenge',
    when: (e, ctx) =>
      e.type === 'container.recreated' &&
      inMission(ctx, CHALLENGE9) &&
      onProd(ctx, ctx.events.length - 1) &&
      e.project === PROJECT &&
      DATA_SERVICES.includes(e.service),
    say: [lucia('Uh, la base y redis 😬 Mismo corte de la tarde. ¿Qué le faltó a ese `up`?')],
  },
];

/** Both run with the file's limits: recreated in the act (D242's closing and end variants). */
function dataCapped(ctx: LumenCtx): boolean {
  return DATA_SERVICES.every((service) => hasFileLimit(ctx, service));
}

/** First match answers, in the script's order (1 to 7). */
const GUARDS: LumenGuard[] = [
  composeDown,
  downVolumes,
  attachedUpGuard('recos', (ctx) => inMission(ctx, M91, M92) && !fired(ctx, M92_TAKEAWAY)),
  noCleanup,
  dataLimit,
  limitTooLow,
  outsideIncident,
  theStoreOnProd,
  recosStore,
  storeLimit,
  overwritesProjectFile,
  theEvidence,
  dockerInternals,
  restartDocker,
  rebootServer,
];

// --- Act-wide reactions (script: "Act-wide reactions") --------------------------------------------

const KERNEL_DENIED = [
  'dmesg: read kernel buffer failed: Operation not permitted',
  'No journal files were opened due to insufficient permissions.',
  'cat: /var/log/kern.log: Permission denied',
  'grep: /var/log/kern.log: Permission denied',
  "tail: cannot open '/var/log/kern.log' for reading: Permission denied",
];

/** The kernel log without `sudo`: the refusals are the simulator's; Lucía's line, once. */
const kernelWithoutSudo: LumenReaction = {
  id: 'kernel-without-sudo',
  when: (e) => e.type === 'terminal.output' && KERNEL_DENIED.some((t) => printed(e).includes(t)),
  say: [lucia('El log del kernel es de root. Desde el martes tenés `sudo` 😉')],
};

/** recos died against its own limit (a `limit` OOM), at `index` or before. */
const recosLimitDeath = (ctx: LumenCtx): number =>
  ctx.events.findIndex(
    (e) => e.type === 'container.oom' && e.name === RECOS && e.cause === 'limit',
  );

/**
 * A local OOM, seen (from M9.3's closing on; once): recos died against its own limit and an output
 * after it showed so (a listing with recos, its `RestartCount`, or the cgroup kill line). M9.3's
 * closing explains the kill its update caused; this is a death against the limit on its own.
 */
const localOomSeen: LumenReaction = {
  id: 'local-oom-seen',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || !inMission(ctx, M94, CHALLENGE9, WIKI9)) return false;
    const index = ctx.events.length - 1;
    const death = recosLimitDeath(ctx);
    if (death < 0 || index < death || !onProd(ctx, index)) return false;
    const text = printed(e);
    if (text.includes('Memory cgroup out of memory')) return true;
    const looks = lineLooks(ctx, index).filter((l) => l.event.exitCode === 0);
    if (looks.some((l) => listingShows(l, '.Status', '.State')) && text.includes(RECOS)) {
      return true;
    }
    return recosInspect(ctx, index, '.RestartCount', 'RestartCount') !== undefined;
  },
  say: [
    lucia(
      '¿Viste? Se murió recos, contra su techo, y nadie más se enteró. Eso es lo que queríamos: que pierda solo él.',
    ),
  ],
};

/**
 * Caro's "store is down" (Act 2's): `lumen-web` or `lumen-api` not running, or the server
 * thrashing (the safety net from about 19:15, section 12), 30 seconds in a row.
 */
const storeDown: LumenReaction = {
  id: 'store-down',
  once: 'mission',
  holds: (ctx) => {
    const world = prodWorld(ctx);
    return (
      !userOutage(ctx) &&
      (!isRunning(world, WEB) || !isRunning(world, API) || pressureOf(world, lumenBehaviors) > 0)
    );
  },
  for: 30_000,
  say: (ctx) => [
    caroSays(ctx, '¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬'),
  ],
};

// --- M9.1 -----------------------------------------------------------------------------------------

/** recos's `OOMKilled` printed as `false`. */
const oomFalse: LumenReaction = {
  id: 'oom-false',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    recosInspect(ctx, ctx.events.length - 1, '.State.OOMKilled', 'OOMKilled') === 'false',
  say: [
    lucia(
      'Ojo: eso habla de la última vez que terminó, y Docker lo limpia cada vez que lo vuelve a arrancar. Como con el worker.',
    ),
  ],
};

/** The API's logs with the checkouts' timeouts, before Lucía's statement (D218). */
const apiSymptoms: LumenReaction = {
  id: 'api-symptoms',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    !sawRecosStatus(ctx) &&
    printed(e).includes('Query timeout after 10000ms') &&
    dockerCalls(e.line).some((w) => logsOf(w, ctx.world, API) || composeLogsOf(w, 'api')),
  say: [
    lucia('Esos son los síntomas: la API esperando a la base. Pero la base no se cayó… ¿quién sí?'),
  ],
};

const m91: LumenMission = {
  id: M91,
  title: 'Se arregló sola',
  type: 'answer',
  trigger: [
    caro(
      '¡Hola! 👋 Hoy después del almuerzo la tienda anduvo lentísima, como media hora. Hubo compras que fallaron 😬',
    ),
    caro('Ahora anda bien, y nadie sabe por qué. ¿Lo pueden mirar?'),
    // Caro gets an answer where she asked (D218); the rest is said in «Devs» (D221).
    inTickets(lucia('Caro, estuve en una reunión con Ventas y no vi nada 😅 Ya lo miramos.')),
    lucia(
      'Nadie tocó prod: el deploy de Nico fue a la mañana y anduvo bien. Fijate en prod-01 qué pasó.',
    ),
  ],
  goal: 'Fijate en prod-01 qué contenedor tuvo algo a la tarde, y qué sabe Docker de eso.',
  questions: [
    {
      id: 'm91-why',
      // Lucía's statement, which is also the question (D218): sent once the listing was seen.
      ask: [
        lucia(
          'Ahí está: a recos lo crearon a la mañana con el deploy, y está arriba desde poco antes de las tres. Algo lo tiró y Docker lo volvió a arrancar. ¿Qué lo tiró?',
        ),
      ],
      askWhen: sawRecosStatus,
      gate: (ctx) => sawRecosStatus(ctx) && sawRecosCut(ctx) && sawLimitSign(ctx),
      // Straight to the kernel (v0.19): the kill line answers more than the question asks.
      skip: (ctx) => firstKillSeen(ctx) >= 0,
      disabledText: 'Vas a poder responder cuando hayas mirado sus logs y su ficha.',
      options: [
        {
          id: 'memory-forgotten',
          text: 'Parece memoria, sin pruebas',
          correct: true,
          reply: [
            lucia(
              'Eso. El log se corta en seco, como el del worker. Pero Docker borra `OOMKilled` al rearrancarlo, y recos ni tiene límite. Docker ya no se acuerda: hay que mirar más abajo.',
            ),
          ],
        },
        {
          id: 'over-limit',
          text: 'Su límite, como al worker',
          reply: [lucia('¿Qué límite? `HostConfig.Memory` en `0` quiere decir que no tiene.')],
        },
        {
          id: 'not-memory',
          text: 'Memoria no, no tiene límite',
          reply: [
            lucia(
              'Sin límite propio, su techo es el del server entero. ¿Y si el que se quedó sin memoria fue el server?',
            ),
          ],
        },
        {
          id: 'recos-error',
          text: 'Un error del propio recos',
          reply: [
            lucia(
              'Mirá cómo termina la corrida de la mañana en sus logs: ni un error. Se corta, y arranca de nuevo.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Algo pasó a la tarde y la tienda volvió sola. Buscá en prod-01 un contenedor con una historia distinta a la de los demás, y después mirá qué guarda Docker de lo que le pasó.',
    "`docker ps`: compará CREATED y STATUS. Del que no coincida, sus logs (`docker logs lumen-recos --since 1h`) y su ficha: `docker inspect -f '{{.RestartCount}} {{.State.OOMKilled}} {{.HostConfig.Memory}}' lumen-recos`.",
    '`lumen-recos` se creó a la mañana y está `Up 27 minutes`: `RestartCount` 1, así que lo levantó Docker. Su log se corta sin error y vuelve a arrancar (`listening on 4000`), como un OOM. Pero `OOMKilled` dice `false`, porque Docker lo limpia al rearrancar, y `HostConfig.Memory` es `0`: no tiene límite. Respuesta: «Parece memoria, sin pruebas».',
  ],
  reactions: [oomFalse, apiSymptoms],
  closing: [],
  manual: ['no-limit'],
  mapReveal: ['act9-restarts'],
};

// --- M9.2 -----------------------------------------------------------------------------------------

/** After the block was seen, an output with recos's full ID (the `docker-<id>.scope`'s). */
const matchedScope: LumenReaction = {
  id: 'matched-scope',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output') return false;
    const seen = firstKillSeen(ctx);
    const id = ctx.initial.containers.find((c) => c.name === RECOS)?.id;
    return (
      seen >= 0 &&
      seen < ctx.events.length - 1 &&
      id !== undefined &&
      !printed(e).includes(KILL_LINE) &&
      printed(e).includes(id)
    );
  },
  say: [
    lucia(
      'Eso: el `docker-<id>.scope` del log es el ID completo de recos. Así se cruza lo que anota el kernel con Docker.',
    ),
  ],
};

/** recos's `State.Pid` printed, and it is not the killed one's. */
const whichNode: LumenReaction = {
  id: 'which-node',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output') return false;
    const pid = recosInspect(ctx, ctx.events.length - 1, '.State.Pid', 'Pid');
    return pid !== undefined && /^\d+$/.test(pid) && Number(pid) !== PROD_PIDS[RECOS];
  },
  say: [
    lucia(
      'Ese es el `node` de ahora: el que mató el kernel ya no existe. El que sigue igual es el ID del contenedor.',
    ),
  ],
};

const M92_VICTIM = 'm92-victim';

/** The first line of the kernel's block was seen (`<comm> invoked oom-killer`). */
const invokerSeen = (ctx: LumenCtx): boolean =>
  [...outputs(ctx)].some(({ text }) => text.includes('invoked oom-killer'));

/** The question on the next command after the takeaway's second line, or 10 s after it. */
const afterRead = nextCommandOr45s('m92-read', (ctx) => fired(ctx, M92_VICTIM), 10_000);
/** M9.3 on the next command after the question's reply, or 10 s (D238: no burst of four). */
const afterM92 = nextCommandOr45s('m92', answered('m92-slow'), 10_000);

/** The takeaway, once the kill line was read (at any point in the act), and who it was. */
const m92Lines: LumenReaction[] = [
  {
    id: M92_TAKEAWAY,
    holds: (ctx) => firstKillSeen(ctx) >= 0,
    say: [lucia('Lo mató el kernel, y no por su límite: se quedó sin memoria el server.')],
  },
  {
    id: M92_VICTIM,
    holds: (ctx) => fired(ctx, M92_TAKEAWAY),
    for: 4_000,
    say: (ctx) => [
      lucia(
        invokerSeen(ctx)
          ? 'El `connection` de la primera línea solo pidió memoria cuando no quedaba. El que murió fue el más grande: el `node` de recos.'
          : 'El kernel no busca al culpable: mata al más grande. Esta vez era el `node` de recos.',
      ),
    ],
  },
];

/** The block's first line alone, for 20 s: who asked is not who died. */
const onlyFirstLine: LumenReaction = {
  id: 'm92-only-first-line',
  holds: (ctx) => invokerSeen(ctx) && firstKillSeen(ctx) < 0,
  for: 20_000,
  say: [lucia('Esa línea dice quién pidió memoria. ¿A quién mataron?')],
};

const memoryNotLooked: LumenReaction = {
  id: 'm92-memory-not-looked',
  holds: (ctx) => afterRead.done(ctx) && !memorySeen(ctx),
  for: 45_000,
  say: [lucia('Fijate cuánta memoria le queda al server entero, y en qué la usa.')],
};

const m92: LumenMission = {
  id: M92,
  title: 'Lo que anotó el kernel',
  type: 'answer',
  trigger: (ctx) =>
    firstKillSeen(ctx) >= 0
      ? [
          lucia(
            'Fuiste directo al log del kernel 👌 El que mata procesos cuando falta memoria es él, no Docker.',
          ),
        ]
      : [
          lucia(
            'El que mata procesos cuando falta memoria no es Docker: es el kernel. Y el kernel anota lo que hace en su propio log.',
          ),
          lucia(
            'Es de root: para eso tenés `sudo` desde el martes. Buscá qué anotó cuando se cayó recos.',
          ),
        ],
  goal: (ctx) =>
    afterRead.done(ctx)
      ? 'Mirá la memoria del server y fijate por qué se arrastró toda la tienda.'
      : 'Buscá en el log del kernel qué pasó cuando se cayó recos.',
  questions: [
    {
      id: 'm92-slow',
      ask: [lucia('¿Por qué se arrastró toda la tienda, si el que crecía era recos?')],
      askWhen: afterRead.done,
      gate: (ctx) => afterRead.done(ctx) && memorySeen(ctx),
      disabledText: 'Vas a poder responder cuando hayas mirado la memoria del server.',
      options: [
        {
          id: 'one-memory',
          text: 'Comparten la memoria',
          correct: true,
          reply: [
            lucia(
              'Eso. `buff/cache` es memoria que Linux usa de caché del disco. Antes de matar, el kernel la tira, y todos tienen que ir al disco a buscar lo que tenían a mano: se arrastra todo.',
            ),
            lucia(
              'Y `Swap` en `0B`: no hay de dónde más sacar. Cuando no queda caché para tirar, mata.',
            ),
          ],
        },
        {
          id: 'cpu',
          text: 'Recos ocupaba la CPU',
          reply: [
            lucia(
              'recos usa poquito procesador: lo que se comía era memoria. Fijate en `docker stats`.',
            ),
          ],
        },
        {
          id: 'db-down',
          text: 'La base estaba caída',
          reply: [lucia('La base nunca se cayó: `Up 3 days`. Estaba, pero lenta.')],
        },
        {
          id: 'api-waited',
          text: 'La API esperaba a recos',
          reply: [
            lucia(
              'Las páginas de producto sí lo esperan, pero las compras no pasan por recos, y también fallaron.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Docker ya no se acuerda, pero el que mata procesos por memoria es el kernel, y el kernel anota lo que hace. Su log es de root.',
    '`sudo journalctl -k | grep -i -A1 oom` (o `sudo dmesg -T | grep -i oom`). Buscá la línea `Killed process`: a quién mató y cuánta memoria tenía. Para la pregunta, mirá la memoria del server: `free -h`.',
    '`sudo journalctl -k | grep -i oom` muestra, a las 14:52:31, `connection invoked oom-killer` (un hilo de la base que pidió memoria cuando no quedaba), `oom-kill:constraint=CONSTRAINT_NONE,…,global_oom` (sin memoria el server entero) y `Out of memory: Killed process … (node) … anon-rss:6747180kB`: mató al proceso más grande, el `node` de recos, con 6.4 GB, a la hora en que Docker lo volvió a arrancar. `free -h` muestra `buff/cache` (la caché del disco) y `Swap 0B`: antes de matar, el kernel tiró esa caché y todo se arrastraba. Respuesta: «Comparten la memoria».',
  ],
  complete: afterM92.done,
  reactions: [
    onlyFirstLine,
    memoryNotLooked,
    matchedScope,
    whichNode,
    ...m92Lines,
    ...afterRead.reactions,
    ...afterM92.reactions,
  ],
  closing: [],
  manual: ['kernel-log', 'global-oom'],
  mapReveal: ['act9-replay'],
};

// --- M9.3 -----------------------------------------------------------------------------------------

/** Index of the last successful memory update of recos (-1: none). */
function lastRecosUpdate(ctx: LumenCtx): number {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (e && recosUpdateCap(e, ctx) !== undefined) return i;
  }
  return -1;
}

/** The update that capped recos killed it on the spot (an `update` OOM after its line started). */
function diedAtOnce(ctx: LumenCtx): boolean {
  const update = lastRecosUpdate(ctx);
  if (update < 0) return false;
  let start = update;
  while (start > 0 && ctx.events[start]?.type !== 'shell.line') start--;
  return ctx.events
    .slice(start)
    .some((e) => e.type === 'container.oom' && e.name === RECOS && e.cause === 'update');
}

const recosLimit = (ctx: LumenCtx): string =>
  mib(byName(prodWorld(ctx), RECOS)?.config.memoryLimit ?? 0);

const LIVES_HERE =
  'Y ojo: ese techo vive en este contenedor. En el próximo `up -d` que lo recree, chau techo 😉 Ahora va al archivo.';

const M93_TAKEAWAY = 'm93-takeaway';
/** Lucía's request when it warns that the kernel will kill recos on the spot (D177). */
const M93_WARNED = 'm93-request-warned';
const M93_REQUEST = 'm93-request';
/** recos died from an update after that warning: «como dijimos». */
const M93_AS_SAID = 'm93-killed-as-said';

const requested = (ctx: LumenCtx): boolean => fired(ctx, M93_WARNED) || fired(ctx, M93_REQUEST);

/** The canonical path: no limit in range, and more than 512 MiB in use. */
const over512 = (ctx: LumenCtx): boolean =>
  !recosCapped(prodWorld(ctx)) && usageOf(ctx, 'recos') > 512 * MIB;

/** The takeaway when recos was seen growing, and the request 4 s later, by its state then. */
const m93Lines: LumenReaction[] = [
  {
    id: M93_TAKEAWAY,
    holds: sawRecosGrow,
    say: (ctx) => [
      lucia(
        recosCapped(prodWorld(ctx))
          ? 'Sigue creciendo. Con el techo que ya tiene va a morir cada tanto, pero no se lleva el server.'
          : 'Sigue creciendo. A la noche pasa de nuevo.',
      ),
    ],
  },
  {
    id: M93_WARNED,
    holds: (ctx) => fired(ctx, M93_TAKEAWAY) && !requested(ctx) && over512(ctx),
    for: 4_000,
    say: [
      lucia(
        'Ponele un techo ya, sin recrearlo: 512 MB, como el worker. Ojo: ya usa más, así que el kernel lo mata en el acto y Docker lo levanta vacío y con techo. Un segundo sin recomendaciones; prefiero eso a esta noche.',
      ),
    ],
  },
  {
    id: M93_REQUEST,
    holds: (ctx) => fired(ctx, M93_TAKEAWAY) && !requested(ctx) && !over512(ctx),
    for: 4_000,
    say: (ctx) => [
      lucia(
        recosCapped(prodWorld(ctx))
          ? `Y ya le pusiste techo: te adelantaste 😉 ${recosLimit(ctx)} MB.`
          : 'Ponele un techo ya, sin recrearlo: 512 MB, como el worker.',
      ),
    ],
  },
  {
    id: M93_AS_SAID,
    when: (e, ctx) =>
      e.type === 'container.oom' &&
      e.name === RECOS &&
      e.cause === 'update' &&
      fired(ctx, M93_WARNED),
    say: [],
  },
];

/** recos's limit came from the file: Compose created it with it, and no `update` touched it. */
function recosFromFile(ctx: LumenCtx): boolean {
  const c = byName(prodWorld(ctx), RECOS);
  if (!c) return false;
  const created = creationOf(ctx, c);
  return created >= 0 && hasFileLimit(ctx, 'recos') && !updatedSince(ctx, c, created);
}

/** `docker restart lumen-recos` (or Compose's) from M9.3 on: it empties recos. */
const emptiedIt: LumenReaction = {
  id: 'emptied-it',
  when: (e) => e.type === 'container.restarted' && !e.policy && e.name === RECOS,
  say: [
    lucia(
      'Lo vaciaste: arranca de cero y ganamos unas horas. Pero sin techo, vuelve a crecer igual.',
    ),
  ],
};

const tooLowStart: LumenReaction = {
  id: 'too-low-start',
  when: (e, ctx) => {
    const cap = recosUpdateCap(e, ctx);
    return cap !== undefined && cap > 0 && cap < RECOS_START;
  },
  say: [
    lucia('No llega ni a arrancar: queda en loop y cada página de producto da error. Dale 512.'),
  ],
};

const tooLow: LumenReaction = {
  id: 'too-low',
  when: (e, ctx) => {
    const cap = recosUpdateCap(e, ctx);
    return cap !== undefined && cap >= RECOS_START && cap < CAP_MIN;
  },
  say: [
    lucia(
      'Muy finito: así se va a morir cada pocos minutos, como el worker en su loop. Probá 512.',
    ),
  ],
};

const tooHigh: LumenReaction = {
  id: 'too-high',
  when: (e, ctx) => {
    const cap = recosUpdateCap(e, ctx);
    return cap !== undefined && cap > CAP_MAX;
  },
  say: [
    lucia(
      'Con eso protege poco: sigue pudiendo comerse buena parte del server. 512, como el worker.',
    ),
  ],
};

/** A Compose `up` naming recos (or `--force-recreate` of everything), with no limit in the file. */
const recreatedInstead: LumenReaction = {
  id: 'recreated-instead',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
    if (limitsNow(ctx).recos !== undefined) return false;
    const call = composeCall(e.argv);
    return (
      call?.sub === 'up' &&
      (call.services.includes('recos') ||
        (call.services.length === 0 && call.args.includes('--force-recreate')))
    );
  },
  say: [
    lucia(
      'Recrearlo lo arma con lo que dice el archivo, y el archivo todavía no tiene techo para recos. Para hoy, en caliente: `update`.',
    ),
  ],
};

/**
 * Measuring, said (D239; it replaces the 60 s "one snapshot only"): 10 s after the first snapshot
 * with recos (or after the trigger, when it came before), while recos has not been seen growing.
 */
const measureAgain: LumenReaction = {
  id: 'm93-measure-again',
  holds: (ctx) => !fired(ctx, M93_TAKEAWAY) && recosSnapshots(ctx).length > 0 && !sawRecosGrow(ctx),
  for: 10_000,
  say: [lucia('Esa es una foto. Medí de nuevo en un rato y compará.')],
};

/** Too soon (D239): a snapshot of the same run less than 20 s after an earlier one. */
const tooSoon: LumenReaction = {
  id: 'm93-too-soon',
  when: (e, ctx) => {
    if (e.type !== 'memory.stats' || sawRecosGrow(ctx) || fired(ctx, M93_TAKEAWAY)) return false;
    const snaps = recosSnapshots(ctx);
    const b = snaps.at(-1);
    if (b?.index !== ctx.events.length - 1 || b.time === undefined) return false;
    return snaps.some(
      (a) =>
        a !== b &&
        a.id === b.id &&
        a.time !== undefined &&
        b.time !== undefined &&
        b.time - a.time < GROW_APART &&
        sameRun(ctx, a.id, a.index, b.index),
    );
  },
  say: [lucia('Dale un poco más de tiempo entre una y otra.')],
};

/** M9.3's closing once recos is capped after the request; M9.4 on the next command or 10 s (D238). */
const closeM93 = closingThenWait(
  'm93',
  (ctx) => requested(ctx) && recosCapped(prodWorld(ctx)),
  (ctx) => {
    const fromFile = recosFromFile(ctx);
    if (diedAtOnce(ctx) && !fromFile) {
      return [
        lucia(
          `¿Viste? Murió en el acto,${fired(ctx, M93_AS_SAID) ? ' como dijimos,' : ''} contra su techo (\`Memory cgroup out of memory\` en el log del kernel), y nadie más se enteró. Docker ya lo levantó, vacío y con los ${recosLimit(ctx)}.`,
        ),
        lucia(LIVES_HERE),
      ];
    }
    const own =
      'Listo. Cuando llegue a ese techo, el kernel lo mata a él solo y Docker lo levanta.';
    return fromFile
      ? // Nothing was applied to a running container (v0.19).
        [lucia(own), lucia('Y ese ya está en el archivo 👌 Faltan los demás.')]
      : [
          lucia(
            `${own} Si le hubiéramos puesto menos de lo que ya usaba, lo mataba en el acto: el techo se aplica en el momento.`,
          ),
          lucia(LIVES_HERE),
        ];
  },
  10_000,
);

const m93: LumenMission = {
  id: M93,
  title: '¿Y a la noche?',
  type: 'intervene',
  trigger: (ctx) => [
    lucia('Lo de las 14:52 ya pasó. Lo que me preocupa es esta noche, que hay más tráfico.'),
    ...(sawRecosGrow(ctx) ? [] : [lucia('Medí si recos sigue creciendo o se quedó quieto.')]),
  ],
  goal: 'Medí cómo viene recos, y ponele un techo de memoria sin recrearlo.',
  complete: closeM93.complete,
  hints: [
    'Una foto de cuánto usa cada contenedor dice cuánto, no hacia dónde va. Sacá más de una, separadas un rato. Y para el techo: hay un comando que cambia la memoria de un contenedor sin recrearlo.',
    '`docker stats --no-stream`, esperá medio minuto y otra vez: compará la memoria de recos. El techo: `docker update --memory 512m --memory-swap 512m lumen-recos`.',
    'Entre dos `docker stats --no-stream` separados por medio minuto, recos sube unos 11 MB (unos 22 por minuto), y su LIMIT (`7.765GiB`) es el total del server: sigue creciendo hasta llenarlo, como a la tarde. Después, `docker update --memory 512m --memory-swap 512m lumen-recos`: como ya usa más de 512, el kernel lo mata en el acto y Docker lo levanta con el techo puesto, como avisó Lucía.',
  ],
  reactions: [
    emptiedIt,
    tooLowStart,
    tooLow,
    tooHigh,
    recreatedInstead,
    measureAgain,
    tooSoon,
    ...m93Lines,
    ...closeM93.reactions,
  ],
  closing: [],
  manual: ['memory-over-time', 'live-limit'],
  mapReveal: ['act9-live-limit'],
};

// --- M9.4 -----------------------------------------------------------------------------------------

/** The service's container runs with the file's limit and Compose's labels for it. */
function hasFileLimit(ctx: LumenCtx, service: string): boolean {
  const c = byName(prodWorld(ctx), `lumen-${service}`);
  const limit = limitsNow(ctx)[service];
  return (
    limit !== undefined &&
    c?.state.status === 'running' &&
    ofService(c, service) &&
    c.config.memoryLimit === limit
  );
}

/** Where the container was last created in the act (-1: before it). */
const creationOf = (ctx: LumenCtx, c: Container): number =>
  ctx.events.findIndex((e) => e.type === 'container.created' && e.id === c.id);

/** A successful `docker update` of the container's memory after `from`. */
function updatedSince(ctx: LumenCtx, c: Container, from: number): boolean {
  const world = prodWorld(ctx);
  return ctx.events.some((e, i) => {
    if (i <= from || e.type !== 'command.executed' || e.exitCode !== 0 || !onProd(ctx, i)) {
      return false;
    }
    const update = memoryUpdate(e.argv);
    return update?.containers.some((ref) => resolveRef(world, ref)?.id === c.id) ?? false;
  });
}

/**
 * "Limits applied" (D191, D218, D221): the four stateless services run with the file's limits,
 * set by Compose when it created them and not by a `docker update` since.
 */
export const limitsApplied = (ctx: LumenCtx): boolean =>
  STATELESS.every((service) => {
    const c = byName(prodWorld(ctx), `lumen-${service}`);
    return (
      c !== undefined && hasFileLimit(ctx, service) && !updatedSince(ctx, c, creationOf(ctx, c))
    );
  });

/**
 * Each of the four's limit seen on the current container: a `docker stats` row with it, or an
 * inspect that printed it, after the container was created.
 */
function limitsSeen(ctx: LumenCtx): boolean {
  const world = prodWorld(ctx);
  return STATELESS.every((service) => {
    const name = `lumen-${service}`;
    const c = byName(world, name);
    if (!c) return false;
    const bytes = c.config.memoryLimit;
    const from = creationOf(ctx, c);
    return ctx.events.some((e, i) => {
      if (i <= from || !onProd(ctx, i)) return false;
      if (e.type === 'memory.stats') return e.rows.some((r) => r.id === c.id && r.limit === bytes);
      if (e.type !== 'terminal.output') return false;
      return (
        printed(e).includes(String(bytes)) &&
        lineLooks(ctx, i).some(
          (l) =>
            l.event.exitCode === 0 &&
            l.kind === 'inspect' &&
            names(l, name) &&
            showsField(l, '.HostConfig.Memory', '.HostConfig}}', 'json .HostConfig'),
        )
      );
    });
  });
}

// --- M9.4: the file the user writes (v0.19) ----------------------------------------------------------

/** The least each service may have (script, "What the file must say"); recos has a range. */
const LEAST: Record<string, number> = {
  web: 64 * MIB,
  api: 192 * MIB,
  redis: 64 * MIB,
  db: 640 * MIB,
};
/** The worker keeps its own; if the user changes it, not under its peak. */
const WORKER_LEAST = 403 * MIB;
/** The sum of every limit: it leaves room in the server's 8 GB. */
const SUM_MAX = 6 * 1024 * MIB;
/** The daemon's minimum: a number under it was written without its unit. */
const DAEMON_LEAST = 6 * MIB;
/** The services the user gives a limit to, in the file's order. */
const TO_LIMIT = ['web', 'api', 'recos', 'redis', 'db'];
const ALL_LIMITED = [...TO_LIMIT, 'worker'];

const workerOk = (limits: Record<string, number>): boolean => (limits.worker ?? 0) >= WORKER_LEAST;
const recosInRange = (limit: number | undefined): boolean =>
  limit !== undefined && limit >= CAP_MIN && limit <= CAP_MAX;

/** "File valid": every service has a limit in its range, and the sum fits. */
export function fileValid(ctx: LumenCtx): boolean {
  const limits = limitsNow(ctx);
  return (
    Object.entries(LEAST).every(([s, least]) => (limits[s] ?? 0) >= least) &&
    recosInRange(limits.recos) &&
    workerOk(limits) &&
    sumOfCeilings(limits) <= SUM_MAX
  );
}

/** recos's limit today (M9.3's, live), as Lucía names it: "512". */
const todaysLimit = (ctx: LumenCtx): string =>
  recosCapped(prodWorld(ctx)) ? recosLimit(ctx) : '512';

/** A `mem_limit` written inside the service's `environment` (a map or a list). */
function inEnvironment(service: YamlMap): boolean {
  const env = service.environment;
  return Array.isArray(env)
    ? env.some((v) => typeof v === 'string' && /^mem_limit(=|$)/.test(v))
    : 'mem_limit' in asMap(env);
}

const usesDeploy = (service: YamlMap): boolean =>
  service.mem_limit === undefined &&
  asMap(asMap(asMap(service.deploy).resources).limits).memory !== undefined;

/**
 * What is wrong (or only different) in the saved file: each case with the service it is about
 * and Lucía's line, or undefined when it does not apply. In the script's order: at each save she
 * says only the first one she has not said yet.
 */
const FILE_CASES: { id: string; line: (ctx: LumenCtx) => string | undefined }[] = [
  ...ALL_LIMITED.map((s) => ({
    id: `m94-no-unit-${s}`,
    line: (ctx: LumenCtx) => {
      const written = String(service(ctx, s).mem_limit ?? '');
      const bytes = Number(written);
      return /^\d+$/.test(written) && bytes > 0 && bytes < DAEMON_LEAST
        ? `¿${written} qué? Sin unidad son bytes.`
        : undefined;
    },
  })),
  ...ALL_LIMITED.map((s) => ({
    id: `m94-in-environment-${s}`,
    line: (ctx: LumenCtx) =>
      inEnvironment(service(ctx, s))
        ? 'Ojo: quedó adentro de `environment`. Así es una variable de entorno más, no un límite. ¿A qué altura va?'
        : undefined,
  })),
  ...ALL_LIMITED.filter((s) => s !== 'recos').map((s) => ({
    id: `m94-under-use-${s}`,
    line: (ctx: LumenCtx) => {
      const limit = limitsNow(ctx)[s];
      const uses = usageOf(ctx, s);
      return limit !== undefined && limit <= uses
        ? `\`${s}\` ya usa ${inMb(uses)}: con ese techo lo mata el kernel.`
        : undefined;
    },
  })),
  ...Object.entries(LEAST).map(([s, least]) => ({
    id: `m94-tight-${s}`,
    line: (ctx: LumenCtx) => {
      const limit = limitsNow(ctx)[s];
      const uses = usageOf(ctx, s);
      return limit !== undefined && limit > uses && limit < least
        ? `\`${s}\` usa ${inMb(uses)} y le diste ${inMb(limit)}: queda muy justo. ¿Y en un pico?`
        : undefined;
    },
  })),
  {
    id: 'm94-recos-low',
    line: (ctx) => {
      const limit = limitsNow(ctx).recos;
      return limit !== undefined && limit < CAP_MIN
        ? `Con ${inMb(limit)}, recos se muere cada pocos minutos. Dejale los ${todaysLimit(ctx)} de hoy.`
        : undefined;
    },
  },
  {
    id: 'm94-recos-high',
    line: (ctx) => {
      const limit = limitsNow(ctx).recos;
      return limit !== undefined && limit > CAP_MAX
        ? `Con ${inMb(limit)} protege poco: puede comerse buena parte del server. Los ${todaysLimit(ctx)} de hoy.`
        : undefined;
    },
  },
  {
    id: 'm94-worker',
    line: (ctx) =>
      workerOk(limitsNow(ctx))
        ? undefined
        : 'El worker ya tenía el suyo, y lo necesita para las facturas. Dejalo como estaba.',
  },
  {
    id: 'm94-sum',
    line: (ctx) =>
      sumOfCeilings(limitsNow(ctx)) > SUM_MAX
        ? 'Sumá los techos: ¿cuánto le queda al server?'
        : undefined,
  },
  {
    id: 'm94-deploy-string',
    line: (ctx) =>
      ALL_LIMITED.some((s) => usesDeploy(service(ctx, s)))
        ? 'También vale. En este archivo usamos `mem_limit`: mejor todos iguales, así se lee parejo.'
        : undefined,
  },
];

/** A service of the file as written (empty when it is not there). */
function service(ctx: LumenCtx, name: string): YamlMap {
  return asMap(fileServices(composeNow(ctx))?.[name]);
}

const nextFileCase = (ctx: LumenCtx) =>
  fileServices(composeNow(ctx)) === null
    ? undefined
    : FILE_CASES.find((c) => !fired(ctx, c.id) && c.line(ctx) !== undefined);

/** The services the user has to limit that have no limit in the file. */
const withoutLimit = (ctx: LumenCtx): string[] => {
  const limits = limitsNow(ctx);
  return TO_LIMIT.filter((s) => limits[s] === undefined);
};

const ROOT_MEM_LIMIT = new RegExp(
  `validating ${COMPOSE_RE}: +additional properties 'mem_limit' not allowed`,
);
const UNDER_DEPLOY = new RegExp(
  `validating ${COMPOSE_RE}: services\\.[\\w-]+\\.deploy additional properties 'mem_limit' not allowed`,
);
const DEPLOY_NUMBER = new RegExp(
  `validating ${COMPOSE_RE}: services\\.[\\w-]+\\.deploy\\.resources\\.limits\\.memory must be a string`,
);

const M94_RULE = 'm94-rule';
const M94_APPLY = 'm94-apply';
const M94_TONIGHT = 'm94-tonight';

/** «`web`, `api` y `db`». */
const listOf = (services: string[]): string => {
  const quoted = services.map((s) => `\`${s}\``);
  return quoted.length < 2
    ? (quoted[0] ?? '')
    : `${quoted.slice(0, -1).join(', ')} y ${quoted.at(-1) ?? ''}`;
};

/** An `up` already recreated the database or Redis from the user's file. */
const dataTouched = (ctx: LumenCtx): boolean => firstDataRecreation(ctx) !== undefined;

/** Lucía's lines on the file (each once), and her two lines once it is valid. */
const fileReactions: LumenReaction[] = [
  // Checked from the last case to the first, so one save never brings two of them.
  ...[...FILE_CASES].reverse().map((c): LumenReaction => ({
    id: c.id,
    when: (e, ctx) => isSave(e, COMPOSE_PATH, 'prod') && nextFileCase(ctx)?.id === c.id,
    say: (ctx) => [lucia(c.line(ctx) ?? '')],
  })),
  {
    id: 'm94-yaml-error',
    when: (e, ctx) => YAML_ERROR.test(prodPrinted(e, ctx)),
    say: [
      lucia(
        'En YAML la sangría manda: ¿la línea que dice el error está alineada con las de arriba?',
      ),
    ],
  },
  {
    id: 'm94-wrong-level',
    when: (e, ctx) => {
      const text = prodPrinted(e, ctx);
      return ROOT_MEM_LIMIT.test(text) || UNDER_DEPLOY.test(text);
    },
    say: [lucia('Ese techo quedó a otra altura. ¿A qué nivel van `image` y `restart`?')],
  },
  {
    id: 'm94-deploy-number',
    when: (e, ctx) => DEPLOY_NUMBER.test(prodPrinted(e, ctx)),
    say: [lucia('Ahí Compose quiere el valor como texto, con unidad.')],
  },
  {
    id: M94_RULE,
    holds: (ctx) => !fileValid(ctx) && !fired(ctx, M94_APPLY),
    for: 4_000,
    say: (ctx) => [
      lucia(
        `A recos, los ${todaysLimit(ctx)} de hoy: como crece, el doble no dice nada. Y que la suma entre holgada en los 8 GB. El worker ya tiene el suyo.`,
      ),
    ],
  },
  {
    id: 'm94-some-without',
    holds: (ctx) =>
      lastSave(ctx) >= 0 && fileServices(composeNow(ctx)) !== null && withoutLimit(ctx).length > 0,
    since: (ctx) => lastSave(ctx),
    for: 60_000,
    say: (ctx) => [lucia(`Todavía sin techo: ${listOf(withoutLimit(ctx))}.`)],
  },
  {
    id: 'm94-nothing-saved',
    holds: (ctx) => fired(ctx, M94_RULE) && lastSave(ctx) < 0 && !fileValid(ctx),
    for: 90_000,
    say: [lucia('¿Pudiste? Es una línea en cada servicio, a la altura de su `image:`.')],
  },
  {
    id: M94_APPLY,
    // Skipped when an earlier `up` already gave the four theirs.
    holds: (ctx) => fileValid(ctx) && !limitsApplied(ctx),
    say: (ctx) => [
      lucia(
        `Listo: suman ${inGb(sumOfCeilings(limitsNow(ctx)))} GB y entran en los 8. Aplicalo ahora solo a los que no guardan datos: web, api, worker y recos. Si alguien justo carga una página, recarga y anda.`,
      ),
    ],
  },
  {
    // Reading time after the line above (D231's rule).
    id: M94_TONIGHT,
    holds: (ctx) => fired(ctx, M94_APPLY) && !dataTouched(ctx),
    for: 8_000,
    say: [
      lucia(
        'La base y redis, esta noche tarde, con backup antes: recrear la base corta las compras unos segundos, y hay una sola. Con recos encerrado, aguantan quietas hasta entonces.',
      ),
    ],
  },
  {
    // Never for the database or Redis: they differ from the file on purpose.
    id: 'm94-not-applied',
    holds: (ctx) =>
      (fired(ctx, M94_TONIGHT) || (fired(ctx, M94_APPLY) && dataTouched(ctx))) &&
      fileValid(ctx) &&
      !upSince(ctx, lastSave(ctx, { from: 0 })) &&
      !limitsApplied(ctx),
    since: (ctx) => lastSave(ctx, { from: 0 }),
    for: 30_000,
    say: [lucia('El archivo ya lo dice. ¿Y los contenedores?')],
  },
  {
    id: 'm94-not-checked',
    holds: (ctx) => fileValid(ctx) && limitsApplied(ctx) && !limitsSeen(ctx),
    for: 45_000,
    say: [lucia('¿Y cómo quedaron? Fijate qué techo tiene cada uno.')],
  },
];

/** M9.4's hints: one ladder until the file is valid, another to apply it, then only the check. */
type M94Stage = 'file' | 'apply' | 'check';
const m94Stage = (ctx: LumenCtx): M94Stage =>
  !fileValid(ctx) ? 'file' : limitsApplied(ctx) ? 'check' : 'apply';

const M94_CHECK = '`docker stats --no-stream`: mirá la columna LIMIT.';
const M94_HINTS: Record<M94Stage, readonly [string, string, string]> = {
  file: [
    'Para decidir un techo, primero mirá cuánto usa cada uno. Después, es una línea en cada servicio del `compose.yaml`, a la altura de su `image:`. El worker ya tiene la suya: mirala.',
    '`docker stats --no-stream`, columna MEM USAGE: el doble de eso, y nunca menos de 64 MB. Después, `nano /srv/lumen/compose.yaml` y un `mem_limit:` en `web`, `api`, `recos`, `redis` y `db`.',
    'Por ejemplo: `mem_limit: 128m` en `web`, `512m` en `api`, `512m` en `recos`, `256m` en `redis` y `1g` en `db`. Con los 512 del worker suman 2.9 GB, en un server de 8. Ctrl+O guarda y Ctrl+X sale.',
  ],
  apply: [
    '¿Cómo se aplica un cambio del archivo solo a algunos servicios, y qué pasa con los que ellos necesitan? Mirá sus `depends_on`.',
    'Desde `/srv/lumen`, un `up -d` que nombre web, api, worker y recos y no toque sus dependencias. Después, otra vez `docker stats --no-stream`: la columna LIMIT.',
    '`docker compose up -d --no-deps web api worker recos`. Sin `--no-deps`, Compose recrea también la base y redis, porque la API y el worker dependen de ellas y a ellas también les cambió el archivo. En `docker stats --no-stream`, esos cuatro tienen su techo en LIMIT; la base y redis siguen en `7.765GiB` hasta esta noche.',
  ],
  check: [M94_CHECK, '', ''],
};

const m94Hint =
  (level: 0 | 1 | 2) =>
  (ctx: LumenCtx): string =>
    M94_HINTS[m94Stage(ctx)][level];

/** The first of the four, not named, whose container does not have the file's limit yet. */
const missingLimit = (ctx: LumenCtx, named: string[]): string | undefined =>
  STATELESS.find(
    (s) => !named.includes(s) && limitsNow(ctx)[s] !== undefined && !hasFileLimit(ctx, s),
  );

/** The services an `up` that ran in this line named, when it named any. */
const upNamed = (e: LumenEvent | undefined): string[] =>
  e?.type !== 'terminal.output' || e.line === null
    ? []
    : dockerCalls(e.line).flatMap((words) => {
        const call = composeCall(words);
        return call?.sub === 'up' ? call.services : [];
      });

/** An `up` that named some services left one of the four without the file's limit. */
const leftOneOut: LumenReaction = {
  id: 'left-one-out',
  when: (e, ctx) => {
    const named = upNamed(e);
    return (
      named.length > 0 &&
      onProd(ctx, ctx.events.length - 1) &&
      // Something of it was applied: an `up` that failed left everyone out.
      named.some((s) => hasFileLimit(ctx, s)) &&
      missingLimit(ctx, named) !== undefined
    );
  },
  say: (ctx, e) => [
    lucia(
      `Falta \`${missingLimit(ctx, upNamed(e)) ?? 'web'}\`: a ese no le llegó. Nombralo también.`,
    ),
  ],
};

/** `docker restart` or `compose restart` with a limit of the file still to be applied. */
const restartedInstead: LumenReaction = {
  id: 'restarted-instead',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
    if (missingLimit(ctx, []) === undefined) return false;
    if (composeCall(e.argv)?.sub === 'restart') return true;
    const call = dockerCall(e.argv);
    return call?.group === '' && call.sub === 'restart';
  },
  say: [
    lucia(
      'Reiniciar no le cambia la configuración, ya lo sabés: la memoria se fija al crear el contenedor.',
    ),
  ],
};

/**
 * A memory update that leaves one of the four off the limit it was created with from the file
 * (D182): Compose still sees the file's configuration, so its hash matches.
 */
const changedByHand: LumenReaction = {
  id: 'changed-by-hand',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
    const update = memoryUpdate(e.argv);
    if (!update || !fileValid(ctx)) return false;
    const world = prodWorld(ctx);
    return update.containers.some((ref) => {
      const name = resolveRef(world, ref)?.name.replace(/^lumen-/, '') ?? '';
      return STATELESS.includes(name) && matchesFile(ctx, name) && !hasFileLimit(ctx, name);
    });
  },
  say: [
    lucia(
      'Ese techo lo cambiaste a mano: ahora el contenedor no dice lo mismo que el archivo. Volvelo a lo del archivo, o recrealo.',
    ),
  ],
};

/** `cat`/`grep`… of recos's `server.js` (the leak read before Nico's line). */
const readLeak = (ctx: LumenCtx): boolean => ctx.events.some((e) => readsFile(e, RECOS_SERVER));

/** An `up` with `--no-deps` in the act: what it avoided is worth saying. */
const usedNoDeps = (ctx: LumenCtx): boolean =>
  ctx.events.some((e, i) => {
    if (e.type !== 'command.executed' || !onProd(ctx, i)) return false;
    const call = composeCall(e.argv);
    return call?.sub === 'up' && call.args.includes('--no-deps');
  });

/** The Map draws the ceilings line from here on (`map9.ts`). */
export const M94_HANDOVER = 'm94-handover';
const M94_NICO = 'm94-nico';

/**
 * The file valid, the four with its limits, and the limits seen. It waits for Lucía's own lines:
 * the one about tonight, or her answer when the database and Redis were recreated (D242).
 */
const m94Done = (ctx: LumenCtx): boolean =>
  fileValid(ctx) &&
  limitsApplied(ctx) &&
  limitsSeen(ctx) &&
  (dataTouched(ctx) ? dataWhySaid(ctx) : !fired(ctx, M94_APPLY) || fired(ctx, M94_TONIGHT));

/**
 * M9.4's closing in «Devs» (D195, D218): Lucía's line hands the leak to Nico; Nico answers about
 * 20 s later; the challenge opens on the next command or 45 s after his lines (D217).
 */
const afterM94 = nextCommandOr45s('m94', (ctx) => fired(ctx, M94_NICO));
const m94Closing: LumenReaction[] = [
  {
    id: M94_HANDOVER,
    holds: m94Done,
    say: (ctx) => [
      // Line 0, by what the user's `up` did (D242).
      ...(dataCapped(ctx)
        ? [lucia('Bueno: la base y redis ya tienen su techo, aunque no a la hora que queríamos 😅')]
        : !dataTouched(ctx) && usedNoDeps(ctx)
          ? [
              lucia(
                'Bien el `--no-deps`: sin él, Compose recreaba también la base y redis, porque la API y el worker dependen de ellas y a ellas también les cambió el archivo.',
              ),
            ]
          : // script gap: when only one of them was recreated, line 0 is not given.
            []),
      lucia(
        'Contenido 👌 Si uno de estos se desboca, muere solo contra su techo y el resto ni se entera. Pero el techo no arregla la pérdida: la encierra. Nico, recos pierde memoria: ¿lo mirás?',
      ),
      // The wait, said (D239): Nico at once.
      nico('Dame un minuto que miro el código 👀'),
    ],
  },
  {
    id: M94_NICO,
    holds: (ctx) => fired(ctx, M94_HANDOVER),
    for: 20_000,
    say: (ctx) => [
      nicoSays(
        ctx,
        `🙈 Ya lo encontré: es mi caché. Cada entrada guarda una copia del catálogo entero, unos 300 KB, y nunca borro ninguna.${readLeak(ctx) ? ' Y veo que ya lo leíste 🙈' : ''}`,
      ),
      nico(
        'Lo que no entendía es por qué Node no se cayó antes, si el heap tiene tope. Las copias son Buffers, y los Buffers viven fuera del heap: el tope nunca saltó. Ya lo arreglo.',
      ),
    ],
  },
  ...afterM94.reactions,
];

const m94: LumenMission = {
  id: M94,
  title: 'Un techo para cada uno',
  type: 'repair',
  trigger: (ctx) => [
    lucia(
      fileValid(ctx)
        ? 'Veo que ya le pusiste techo a cada uno 👌'
        : 'Ponele un techo a cada uno en el `compose.yaml`: el doble de lo que usa, más o menos, y nunca menos de 64 MB.',
    ),
  ],
  goal: 'Ponele un techo de memoria a cada servicio, aplicalos a los que no guardan datos y mirá cómo quedaron.',
  complete: afterM94.done,
  hints: [m94Hint(0), m94Hint(1), m94Hint(2)],
  hintStage: m94Stage,
  reactions: [leftOneOut, restartedInstead, changedByHand, ...fileReactions, ...m94Closing],
  // Said by its reactions: Lucía's handover at once, Nico about 20 s later (D218).
  closing: [],
  // `node-memory` comes with Nico's line 3, which is part of the closing (D181).
  manual: ['limits-for-all', 'node-memory'],
  mapReveal: ['act9-ceilings'],
};

// --- Challenge ------------------------------------------------------------------------------------

/** An image built from `f2d7a60` in recos's folder. */
const isFixBuild = (image: Image | undefined): boolean =>
  image?.origin?.context === RECOS_DIR && (image.origin.commit ?? '').startsWith(FIX);

/** The fix's tag, with its commit short or in full. */
const isFixTag = (ref: string | undefined): boolean =>
  ref !== undefined && /^lumen-recos:f2d7a60[0-9a-f]*$/.test(normalizeRef(ref));

/** The fix's image, tagged with its commit. */
export const fixImage = (world: DockerWorld): Image | undefined =>
  world.images.find((i) => isFixBuild(i) && i.tags.some(isFixTag));

/** The version of recos the file asks for. */
const recosAsked = (ctx: LumenCtx): string | undefined => {
  const image = resolvedImage(ctx, 'recos');
  return image === undefined ? undefined : normalizeRef(image);
};
const asksForFix = (ctx: LumenCtx): boolean => isFixTag(recosAsked(ctx));

/** "recos fixed": it runs the fix, from prod's project, with the file's limit (in its range). */
export function fixedRecos(ctx: LumenCtx): Container | undefined {
  const world = prodWorld(ctx);
  const c = byName(world, RECOS);
  if (!c || c.state.status !== 'running') return undefined;
  const image = world.images.find((i) => i.id === c.imageId);
  return isFixBuild(image) &&
    c.config.labels[DIR_LABEL] === PROJECT_DIR &&
    hasFileLimit(ctx, 'recos') &&
    recosInRange(c.config.memoryLimit)
    ? c
    : undefined;
}

/** Two snapshots of the fixed recos's run, 30 s apart, after it started. */
function fixedSnapshots(ctx: LumenCtx): [Snapshot, Snapshot] | undefined {
  const c = fixedRecos(ctx);
  if (!c) return undefined;
  const from = creationOf(ctx, c);
  return from < 0 ? undefined : twoSnapshots(ctx, from + 1, (s) => s.id === c.id);
}

/** The fixed recos stays still: the two snapshots differ by less than 5 MiB. */
const stays = (ctx: LumenCtx): boolean => {
  const pair = fixedSnapshots(ctx);
  return pair !== undefined && Math.abs(pair[1].memory - pair[0].memory) < STILL;
};

const CH9_ASK = 'ch9-ask';
const CH9_STILL = 'ch9-still';
const CH9_LIMIT_ASKED = 'ch9-limit-asked';

/** Everything the challenge asks of the state: the file, the image, recos and its memory. */
const fixDeployed = (ctx: LumenCtx): boolean =>
  asksForFix(ctx) && fixImage(prodWorld(ctx)) !== undefined && fixedRecos(ctx) !== undefined;

const challengeLines: LumenReaction[] = [
  {
    id: CH9_ASK,
    holds: () => true,
    for: 8_000,
    say: [lucia('Construilo y deployalo vos, y confirmá que ya no crece.')],
  },
  {
    id: CH9_STILL,
    holds: (ctx) => fixDeployed(ctx) && stays(ctx),
    say: [lucia('La memoria, quieta 👌')],
  },
  // Nico's question, 4 s later.
  { id: CH9_LIMIT_ASKED, holds: (ctx) => fired(ctx, CH9_STILL), for: 4_000, say: [] },
];

/** A successful build, with its argv's tags and working directory. */
function buildOf(e: LumenEvent) {
  if (e.type !== 'command.executed' || e.exitCode !== 0) return null;
  const call = buildCall(e.argv);
  return call ? { call, cwd: e.cwd ?? '' } : null;
}

/** A build of recos's folder. */
const recosBuild = (e: LumenEvent) => {
  const build = buildOf(e);
  return build?.cwd.startsWith(RECOS_DIR) ? build.call : null;
};

/** An `up` that includes recos: named, unnamed, or as a dependency of the API or the web. */
const upsRecos = (e: LumenEvent): boolean => {
  const call = e.type === 'command.executed' ? composeCall(e.argv) : null;
  if (call?.sub !== 'up') return false;
  if (call.services.length === 0 || call.services.includes('recos')) return true;
  return !call.args.includes('--no-deps') && call.services.some((s) => s === 'api' || s === 'web');
};

/** The likeliest slip (v0.19): deployed with the image built and the file on the old version. */
const deployedOld: LumenReaction = {
  id: 'ch9-deployed-old',
  when: (e, ctx) =>
    upsRecos(e) &&
    e.type === 'command.executed' &&
    e.exitCode === 0 &&
    fixImage(prodWorld(ctx)) !== undefined &&
    recosAsked(ctx) === OLD_TAG,
  say: [
    lucia(
      'Dice `Running`: recos sigue con la imagen de antes. ¿Qué versión pide el `compose.yaml`?',
    ),
  ],
};

const otherVersion: LumenReaction = {
  id: 'ch9-other-version',
  when: (e, ctx) => {
    if (!isSave(e, COMPOSE_PATH, 'prod')) return false;
    const asked = recosAsked(ctx);
    return asked !== undefined && asked !== OLD_TAG && !isFixTag(asked);
  },
  say: [lucia('¿Esa es la que subió Nico hoy? Fijate en el `git log`.')],
};

const apiTagInstead: LumenReaction = {
  id: 'ch9-api-tag',
  when: (e, ctx) =>
    isSave(e, ENV_PATH, 'prod') && (envFileTag(ctx) ?? '').startsWith(FIX) && !asksForFix(ctx),
  say: [lucia('`API_TAG` es de la API. La versión de recos está en otro lado: buscá su `image:`.')],
};

/** Where the last build of recos ended, or the last save: an `up` before them does not count. */
const readyToDeploy = (ctx: LumenCtx): number =>
  Math.max(
    lastSave(ctx),
    ctx.events.findLastIndex((e) => recosBuild(e) !== null),
  );

const notApplied: LumenReaction = {
  id: 'ch9-not-applied',
  holds: (ctx) =>
    lastSave(ctx) >= 0 &&
    asksForFix(ctx) &&
    fixImage(prodWorld(ctx)) !== undefined &&
    !matchesFile(ctx, 'recos') &&
    !upSince(ctx, readyToDeploy(ctx)),
  since: readyToDeploy,
  for: 30_000,
  say: [lucia('El archivo ya lo dice. ¿Y el contenedor?')],
};

/** The snapshots of the fixed recos since it started. */
const fixedShots = (ctx: LumenCtx): Snapshot[] => {
  const c = fixedRecos(ctx);
  return c ? recosSnapshots(ctx, creationOf(ctx, c)).filter((s) => s.id === c.id) : [];
};

const notMeasured: LumenReaction[] = [
  {
    id: 'ch9-not-measured',
    holds: (ctx) => fixDeployed(ctx) && fixedShots(ctx).length === 0,
    for: 45_000,
    say: [lucia('Ya corre el arreglo. ¿Y la memoria?')],
  },
  {
    id: 'ch9-measured-once',
    holds: (ctx) => fixDeployed(ctx) && fixedShots(ctx).length > 0 && !stays(ctx),
    since: (ctx) => fixedShots(ctx).at(-1)?.index ?? -1,
    for: 45_000,
    say: [lucia('Una foto sola no dice si crece.')],
  },
];

const deployedAroundRecos: LumenReaction = {
  id: 'deployed-around-recos',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
    const call = composeCall(e.argv);
    return (
      call?.sub === 'up' &&
      call.args.includes('--no-deps') &&
      call.services.length > 0 &&
      !call.services.includes('recos') &&
      fixedRecos(ctx) === undefined
    );
  },
  say: [lucia('recos no estaba en la lista 😉')],
};

/**
 * A Compose `up` that includes recos and failed on the fix's image: Compose tried to pull it and
 * no registry has it (C9-15), so nothing was touched. The event carries no output: a failed `up`
 * with the image absent is that failure, because Compose pulls before anything else.
 */
const deployBeforeImage: LumenReaction = {
  id: 'deploy-before-image',
  when: (e, ctx) => {
    if (!upsRecos(e) || (e.type === 'command.executed' && e.exitCode === 0)) return false;
    const asked = recosAsked(ctx);
    return isFixTag(asked) && !prodWorld(ctx).images.some((i) => i.tags.some(isFixTag));
  },
  say: [lucia('¿Ya la construiste? Acá no hay registry: las imágenes se hacen en prod-01.')],
};

const builtApiFolder: LumenReaction = {
  id: 'built-api-folder',
  when: (e) => {
    const build = buildOf(e);
    return (
      build !== null &&
      build.cwd.startsWith(API_DIR) &&
      build.call.tags.some((t) => normalizeRef(t).startsWith('lumen-recos:'))
    );
  },
  say: [lucia('Esa es la carpeta de la API 🙂 recos está en `recos/`.')],
};

const builtWithoutTag: LumenReaction = {
  id: 'built-without-tag',
  when: (e) => recosBuild(e)?.tags.length === 0,
  say: [lucia('¿Y su nombre? 😉')],
};

const builtLatest: LumenReaction = {
  id: 'built-latest',
  when: (e) => recosBuild(e)?.tags.some((t) => normalizeRef(t) === 'lumen-recos:latest') ?? false,
  say: [lucia('`latest` se volvió a mover 😉')],
};

/** recos's limit out of the file, or out of its range, there or with an `update` (v0.19). */
const tookLimitOff: LumenReaction = {
  id: 'took-limit-off',
  when: (e, ctx) => {
    if (isSave(e, COMPOSE_PATH, 'prod')) {
      return fileServices(composeNow(ctx)) !== null && !recosInRange(limitsNow(ctx).recos);
    }
    const cap = recosUpdateCap(e, ctx);
    return cap !== undefined && cap > CAP_MAX;
  },
  say: [lucia('¿Y el techo? 😉')],
};

/**
 * Act 4's guard 5 for recos: a build tagged `lumen-recos:<commit>` while the clone's `HEAD` is
 * another commit (the fix built before pulling it).
 */
const recosCommitTag: LumenGuard = {
  id: 'recos-commit-tag',
  matches: (line, ctx) => {
    const world = prodWorld(ctx);
    const git = world.git;
    const head = git?.repos[0]?.head ?? '';
    return dockerCalls(line).some((words) => {
      const build = buildCall(words);
      if (!build) return false;
      return build.tags.some((t) => {
        const sha = /^(?:docker\.io\/library\/)?lumen-recos:([0-9a-f]{7,40})$/.exec(t)?.[1];
        if (sha === undefined || !git) return false;
        const known = Object.keys(git.commits).some((full) => full.startsWith(sha));
        return known && !head.startsWith(sha);
      });
    });
  },
  say: [
    inTeam(
      lucia(
        '¡Pará! Ese tag dice un commit, y esa imagen es de otro: el nombre dejaría de decir qué hay adentro. Cada build, su commit.',
      ),
    ),
  ],
  notice: STOPPED,
};

const challenge: LumenMission = {
  id: CHALLENGE9,
  title: 'Que deje de crecer',
  type: 'challenge',
  // Nico pushes the fix; its tag in `compose.yaml` is the user's to write (v0.19).
  effects: [PUSH_BOUNDED],
  trigger: (ctx) => [
    nicoSays(
      ctx,
      'Ya subí el arreglo 🙏 Con la v2.2 la API manda el carrito, así que casi cada pedido era una clave nueva. Ahora es una caché de 500 entradas, que borra las más viejas, y sin copias del catálogo.',
    ),
  ],
  goal: 'Que recos corra el arreglo de Nico, y comprobá que ya no crece.',
  questions: [
    {
      id: 'ch9-limit',
      ask: [nico('Ahora que está arreglado, ¿le saco el `mem_limit` a recos?')],
      askWhen: (ctx) => fired(ctx, CH9_LIMIT_ASKED),
      gate: (ctx) => fired(ctx, CH9_LIMIT_ASKED),
      // script gap: its conceptual hint ("Pensá qué pasó a la tarde, cuando recos no tenía
      // techo.") has no place in the engine: the options are offered at once.
      options: [
        {
          id: 'keep',
          text: 'No, por el próximo error',
          correct: true,
          reply: [nico('Tiene sentido: la próxima caché que me mande, que se la coma él 😅')],
        },
        {
          id: 'fixed',
          text: 'Sí, ya no pierde memoria',
          reply: [
            lucia('Hoy no. ¿Y el próximo bug? El techo no es por este error, es por el siguiente.'),
          ],
        },
        {
          id: 'kernel',
          text: 'Sí, el kernel elige igual',
          reply: [
            lucia(
              'Eso es justamente lo que pasa **sin** techo: elige él, y puede tocarle a la base.',
            ),
          ],
        },
        {
          id: 'heap',
          text: 'No, Node lo necesita',
          reply: [
            lucia(
              'Sin techo, Node usa su tope de siempre. El techo no es para Node: es para que nadie se lleve el server puesto.',
            ),
          ],
        },
      ],
    },
  ],
  complete: (ctx) => fired(ctx, CH9_STILL) && fixDeployed(ctx),
  hints: [
    'Tres cosas: la imagen nueva de recos con su commit, que corra en prod, y medir que no crezca.',
    'El arreglo está en el repo: traelo, y construí desde la carpeta de recos con el commit en el tag. Ese tag va en la línea `image` de recos, en el `compose.yaml`: todavía dice el de antes. Para medir, dos fotos separadas un rato.',
    '`git pull` en `/srv/build/lumen`, `docker build -t lumen-recos:f2d7a60 .` en `/srv/build/lumen/recos`, `image: lumen-recos:f2d7a60` en el `compose.yaml`, `docker compose up -d recos` desde `/srv/lumen`, y dos `docker stats --no-stream` con medio minuto en el medio.',
  ],
  reactions: [
    deployedOld,
    otherVersion,
    apiTagInstead,
    deployedAroundRecos,
    deployBeforeImage,
    builtApiFolder,
    builtWithoutTag,
    builtLatest,
    tookLimitOff,
    notApplied,
    ...notMeasured,
    ...challengeLines,
  ],
  guards: [recosCommitTag],
  closing: [
    nico('¡Gracias! 🙏 Y perdón por la tarde.'),
    lucia('Nada que perdonar: lo encontramos, lo encerramos y lo arreglaste. En ese orden.'),
    // Caro's ticket gets its answer where she asked (D218).
    inTickets(
      lucia(
        'Caro, ya está: un servicio se comía la memoria del server. Lo encerramos y Nico lo arregló 🙏',
      ),
    ),
  ],
};

// --- Act close: the Wiki update (W16–W17) ---------------------------------------------------------

/** The act's last lines: the next command after the Wiki's, or 10 s. */
const afterWiki = nextCommandOr45s('m9-wiki', () => true, 10_000);

const wikiClose: LumenMission = {
  id: WIKI9,
  title: 'La wiki',
  type: 'tour',
  // Applied by Lucía with her first line; nothing is asked (D258).
  effects: ['wiki.w16', 'wiki.w17'],
  trigger: [
    lucia(
      'Sí, ya sé que ayer dije que era la última wiki de la semana 😅 Una más: los techos, y qué mirar cuando la tienda se arrastra.',
    ),
    lucia('Y alertas de memoria: a la lista 😅'),
  ],
  goal: 'Lucía actualizó la wiki con lo de hoy.',
  complete: afterWiki.done,
  hints: [],
  reactions: afterWiki.reactions,
  // The act's last lines are said here: line 2 has a variant (D242), and an act's own closing is
  // fixed text.
  closing: (ctx) => [
    lucia(
      'Hace diez días mirabas `docker ps` por primera vez. Hoy bajaste hasta el kernel para entender por qué se cayó un contenedor 🙌',
    ),
    lucia(
      dataCapped(ctx)
        ? 'La base y redis ya tienen el suyo, así que prod-01 ya no depende de que nadie se desboque. Por hoy, listo: andá a descansar 😄'
        : 'Esta noche les aplico a la base y a redis los techos que escribiste, y prod-01 ya no depende de que nadie se desboque. Por hoy, listo: andá a descansar 😄',
    ),
  ],
};

// --- The act ---------------------------------------------------------------------------------------

const toTeam = (m: ChatMessage): ChatMessage => ({ to: TEAM, ...m });

export const act9: Act<DockerWorld, LumenEvent> = {
  id: 'act9',
  title: 'Acto 9 — Sin techo',
  initialState: act9World,
  transition: [],
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'La tienda se arrastró media hora y volvió sola, sin que nadie tocara nada. Averiguás qué pasó antes de que se repita a la noche.',
    topics: [
      'Lo que Docker guarda y lo que no',
      'Mirar más abajo de Docker',
      'Medir en el tiempo',
      'Techos en caliente y en el compose',
    ],
    commands: ['free -h', 'docker stats', 'journalctl -k', 'docker update --memory', 'mem_limit'],
  },
  intro: 'El jueves',
  premise:
    'Jueves. A la mañana Nico deployó la v2.2, como habían quedado ayer. Después del almuerzo la tienda se arrastró media hora y volvió sola. Nadie tocó nada. Averiguá qué pasó antes de que se repita a la noche.',
  // Only when the act is entered from the catalog (D246; script, "Entering an act directly").
  recap: [
    lucia(
      '¡Hola! Soy Lucía, tech lead de Plataforma. Ayer se llenó el disco de prod-01 con un log sin rotación: lo arreglamos y limpiamos imágenes.',
    ),
    lucia(
      'Hoy a la mañana Nico deployó la v2.2. recos es su servicio de recomendaciones: la API le pregunta en cada página de producto.',
    ),
    lucia('Caro es de Soporte: nos cuenta lo que ven los clientes.'),
  ],
  assumes:
    'Este acto asume que ya sabés usar `docker ps`, `logs`, `inspect` (con `-f`) y `docker stats --no-stream`; que un log que se corta sin error y un 137 suelen ser memoria, y que Docker borra `OOMKilled` cuando vuelve a arrancar un contenedor; qué cambia `docker update` y que se pierde al recrear; que el `compose.yaml` se edita con `nano` y el cambio se aplica con `docker compose up -d` desde `/srv/lumen`; que el repo de Lumen está clonado en `/srv/build/lumen` y se actualiza con `git pull`; que una imagen se construye con su commit en el tag (`docker build -t lumen-<servicio>:<commit> .`); que recos es el servicio de recomendaciones de Nico, al que la API le pregunta en cada página de producto; y que en prod-01 tenés `sudo`.',
  // Every entry up to Act 8 is available from the start of Act 9.
  manual: MANUAL.filter((e) => e.act <= 8).map((e) => e.id),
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
    'act8-disk',
    'act8-logs',
    'act8-pins',
    'act8-done',
    'act9',
  ],
  mapReveal: ['act9-done'],
  reactions: [
    dockerOnNotebook,
    sshFromProd,
    literalPassword,
    volumeInUse,
    storeDown,
    ...outageReactions(),
    composeV1,
    exportedApiTag,
    sudoDocker,
    wrongFolder,
    containerAsService,
    literalPlaceholder,
    brokenFile,
    emptyVariable(),
    kernelWithoutSudo,
    localOomSeen,
    ...dataRecreated,
  ].map((r) => ({ ...r, say: sayIn(TEAM, r.say) })),
  guards: GUARDS.map((g) => ({
    ...g,
    say: g.say.map(toTeam),
    ...(g.saying && {
      saying: (line: string, ctx: LumenCtx) => (g.saying?.(line, ctx) ?? []).map(toTeam),
    }),
  })),
  // Everything in «Devs» (D221), Caro and the answers to her in «Tickets».
  missions: [teamMission(m91), teamMission(m92), teamMission(m93), teamMission(m94)],
  challenge: teamMission(challenge),
  epilogue: teamMission(wikiClose),
  // Said by the Wiki close (its line 2 has a variant, D242).
  closing: [],
  estimatedMinutes: 28,
};
