/**
 * Act 9 — "Sin techo". Source of truth: chapters/docker/script.md, section 12: "The Act 9
 * snapshot" (the memory model, the kernel log), "Act 9 conventions (engine)" (values seen, two
 * snapshots, memory seen, recos capped, limits applied, recos fixed, no death since the deploy,
 * guards 1–8, the act-wide reactions), the "Executable detail" of M9.1–M9.4, the challenge and the
 * act close (W16–W17), the chapter's last.
 *
 * Two servers, as in Acts 6 to 8 (see `servers.ts`): the conditions read prod-01 unless they say
 * otherwise. Lucía speaks the guards. The whole act is said in «Devs» (D221): missions, act-wide
 * reactions and guards; Caro, and the answers to her, in «Tickets». M9.4 and the challenge open on
 * the next command or 45 s after the previous closing (D217).
 */
import {
  answered,
  sayIn,
  type Act,
  type Guard,
  type Mission,
  type Option,
  type Reaction,
} from '../../../engine';
import {
  MIB,
  containerMemory,
  parseRam,
  pressureOf,
  type Container,
  type DockerWorld,
  type Image,
} from '../../../simulators/docker';
// script gap (missing export): the simulator's size parser is not in its index.
import { ramInBytes } from '../../../simulators/docker/compose-validate';
import { asMap, type YamlMap } from '../../../simulators/docker/yaml';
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
import { COMPOSE_PATH, MEM_LIMITS, PUSH_BOUNDED } from '../world/effects';
import { PROD_PIDS, act9World } from '../world/act9';
import { STOPPED, containerAsService, upAttached, wrongFolder } from './act2';
import { literalPlaceholder } from './act4';
import {
  editsFiles,
  literalPassword,
  overwritesProjectFile,
  sshFromProd,
  volumeInUse,
} from './act6';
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
import {
  COMPOSE_RE,
  TOP_LEVEL_LINE,
  YAML_ERROR,
  YAML_ERROR_LINE,
  composeNow,
  editsCompose,
  fileServices,
  lastSave,
  prodPrinted,
} from './act8';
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
  missionStart,
  readsFile,
  type LumenCtx,
} from './incident';
import { composeCall, dockerCall, dockerCalls } from './lines';
import { PROJECT, flagValue, listingShows, look, names, showsField, type Look } from './look';
import { lineLooks, printed } from './resources';
import { hostAt, lineHost, serverView, targetHost } from './servers';
import { closingThenWait, dockerOnNotebook, nextCommandOr45s } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;
type LumenOption = Option<DockerWorld, LumenEvent>;

export const M91 = 'M9.1';
export const M92 = 'M9.2';
export const M93 = 'M9.3';
export const M94 = 'M9.4';
export const CHALLENGE9 = 'M9.challenge';
/** Act 9's close: the Wiki update (W16–W17), the chapter's last. */
export const WIKI9 = 'M9.wiki';

export const RECOS = 'lumen-recos';
const PROD_DIR = '/srv/lumen';
export const RECOS_DIR = `${CLONE}/recos`;
const RECOS_SERVER = `${RECOS_DIR}/server.js`;
/** Nico's fix (the challenge). */
export const FIX = 'f2d7a60';
const FIX_TAG = `lumen-recos:${FIX}`;

/** Lucía's edit (M9.4): a `mem_limit` for every service. */
export const MEM_LIMITS_EFFECT = 'compose.mem-limits';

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

/** The services that keep no data, applied now (D191), with their file limits in bytes. */
export const STATELESS = ['web', 'api', 'worker', 'recos'];
export const LIMIT_BYTES: Record<string, number> = Object.fromEntries(
  Object.entries(MEM_LIMITS).map(([service, value]) => [service, parseRam(value) ?? 0]),
);
/** The database's limit, agreed in M9.4's question and written by the user (D242, D247). */
const DB_LIMIT = 1024 * MIB;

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

/** "1.5 GB" → "14:52": a time of prod-01's clock (UTC), as people say it. */
const hhmm = (ms: number): string => new Date(ms).toISOString().slice(11, 16);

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

/** 6. The evidence (M9.1 and M9.2 only): restarting or recreating recos. */
const theEvidence: LumenGuard = {
  id: 'the-evidence',
  matches: (line, ctx) =>
    inMission(ctx, M91, M92) &&
    targetHost(line, ctx) !== 'staging' &&
    dockerCalls(line).some((words) => {
      const compose = composeCall(words);
      if (compose) {
        if (compose.sub === 'restart') {
          return compose.services.length === 0 || compose.services.includes('recos');
        }
        if (compose.sub === 'up' && compose.args.includes('--force-recreate')) {
          return compose.services.length === 0 || compose.services.includes('recos');
        }
        return false;
      }
      const call = dockerCall(words);
      return (
        call?.group === '' &&
        call.sub === 'restart' &&
        call.operands.some((ref) => resolveRef(prodWorld(ctx), ref)?.name === RECOS)
      );
    }),
  say: [
    lucia(
      '¡Pará! Si lo reiniciás, el contador vuelve a cero, y si lo recreás, se van sus logs: es lo único que Docker guarda de lo de hoy. Regla de oro número 1 😉',
    ),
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

/** Lucía's M9.4 edit is in the transcript: guard 8 is on from it to the act's end. */
const limitsWritten = (ctx: LumenCtx): boolean =>
  (ctx.transcript ?? []).some((t) => t.kind === 'effect' && t.effect === MEM_LIMITS_EFFECT);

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

/** In M9.4, after Lucía's edit: the recreation its reaction speaks about. */
function firstDataRecreation(ctx: LumenCtx): DataRecreation | undefined {
  const start = ctx.mission === M94 ? missionStart(ctx) : 0;
  return dataRecreations(ctx).find((r) => r.up >= start);
}

/** About how long that `up` runs (section 12: about 6 s), so Lucía speaks after it ends. */
const UP_RUNS = 6_000;

/** «la base y redis», «la base», «redis». */
const dataNames = (r: DataRecreation): string =>
  r.services.length > 1 ? 'la base y redis' : r.services[0] === 'db' ? 'la base' : 'redis';

const dataDoubt = (r: DataRecreation): string => {
  if (r.direct) {
    return 'Un `up -d` así aplica todo lo que cambió en el archivo. ¿Qué más cambió, además de los cuatro?';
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
 * The act-wide reaction (D242): from Lucía's M9.4 edit on, a Compose `up` recreated the database
 * or Redis. M9.4's two messages 4 s apart, the why after the user looks at `depends_on` (or 30 s
 * later); the challenge's own line.
 */
const dataRecreated: LumenReaction[] = [
  {
    // After the `up` ends (simplification: Compose's events come with the timeline, and the
    // reaction waits the `up`'s usual length from the first recreation).
    id: DATA_RECREATED,
    holds: (ctx) =>
      ctx.mission === M94 && limitsWritten(ctx) && firstDataRecreation(ctx) !== undefined,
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
  const world = prodWorld(ctx);
  return (
    byName(world, DB)?.config.memoryLimit === DB_LIMIT &&
    byName(world, REDIS)?.config.memoryLimit === LIMIT_BYTES.redis
  );
}

/** First match answers, in the script's order (1 to 8). */
const GUARDS: LumenGuard[] = [
  composeDown,
  downVolumes,
  upAttached,
  noCleanup,
  dataLimit,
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
      !isRunning(world, WEB) || !isRunning(world, API) || pressureOf(world, lumenBehaviors) > 0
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
      disabledText: 'Vas a poder responder cuando hayas mirado sus logs y su ficha.',
      options: [
        {
          id: 'memory-forgotten',
          text: 'Huele a memoria, pero Docker ya no lo sabe',
          correct: true,
          reply: [
            lucia(
              'Eso. El log se corta en seco, como el del worker. Pero Docker borra `OOMKilled` al rearrancarlo, y recos ni tiene límite. Docker ya no se acuerda: hay que mirar más abajo.',
            ),
          ],
        },
        {
          id: 'over-limit',
          text: 'Se pasó de su límite de memoria, como el worker',
          reply: [lucia('¿Qué límite? `HostConfig.Memory` en `0` quiere decir que no tiene.')],
        },
        {
          id: 'not-memory',
          text: 'Memoria no: sin límite, nadie lo mata por eso',
          reply: [
            lucia(
              'Sin límite propio, su techo es el del server entero. ¿Y si el que se quedó sin memoria fue el server?',
            ),
          ],
        },
        {
          id: 'recos-error',
          text: 'Un error de recos: se cayó solo',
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
    '`lumen-recos` se creó a la mañana y está `Up 27 minutes`: `RestartCount` 1, así que lo levantó Docker. Su log se corta sin error y vuelve a arrancar (`listening on 4000`), como un OOM. Pero `OOMKilled` dice `false`, porque Docker lo limpia al rearrancar, y `HostConfig.Memory` es `0`: no tiene límite. Respuesta: «Huele a memoria, pero Docker ya no lo sabe».',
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

/** Question 2 waits for the next command after question 1's reply, or 10 s (D221). */
const afterM92Kernel = nextCommandOr45s('m92-kernel', answered('m92-kernel'), 10_000);
/** M9.3 on the next command after question 2's reply, or 10 s (D238: no burst of four). */
const afterM92 = nextCommandOr45s('m92', answered('m92-slow'), 10_000);

const m92: LumenMission = {
  id: M92,
  title: 'Lo que anotó el kernel',
  type: 'answer',
  trigger: [
    lucia(
      'El que mata procesos cuando falta memoria no es Docker: es el kernel. Y el kernel anota lo que hace en su propio log.',
    ),
  ],
  goal: 'Buscá en el log del kernel qué pasó cuando se cayó recos.',
  questions: [
    {
      id: 'm92-kernel',
      // The task and the question are one message (Uri, 2026-12-12).
      ask: [
        lucia(
          'Es de root: para eso tenés `sudo` desde el martes. ¿Qué anotó cuando se cayó recos?',
        ),
      ],
      gate: (ctx) => firstKillSeen(ctx) >= 0,
      disabledText: 'Vas a poder responder cuando hayas leído lo que anotó el kernel a esa hora.',
      options: [
        {
          id: 'biggest',
          text: 'Se quedó sin memoria el server, y el kernel mató al más grande: recos',
          correct: true,
          reply: [
            lucia(
              'Eso: `Out of memory` a secas y `global_oom`: no se quedó sin memoria recos, sino todo el server. Sin límites, el kernel mata al que más usa: ese `node` de 6.4 GB era recos.',
            ),
            lucia(
              'Hoy el más grande era el culpable. Si la base hubiera sido más grande, moría la base.',
            ),
          ],
        },
        {
          id: 'db-asked',
          text: 'La culpa es de la base: fue la que pidió memoria',
          reply: [
            lucia(
              'Ese `connection` es un hilo de la base, sí: **pidió** memoria justo cuando no quedaba, como le podía tocar a cualquiera. Pedir no es tener la culpa. Fijate a quién mató: la línea `Killed process`.',
            ),
          ],
        },
        {
          id: 'db-killed',
          text: 'El kernel mató a la base, y por eso fallaron las compras',
          reply: [
            lucia(
              'La base está `Up 3 days`: nunca murió. Mirá el nombre en `Killed process`, y cuánta memoria tenía.',
            ),
          ],
        },
        {
          id: 'over-limit',
          text: 'recos se pasó de su límite y el kernel lo mató',
          reply: [
            lucia(
              'recos no tiene límite. Y fijate cómo empieza la línea: `Out of memory`, a secas. Cuando es contra un límite, dice `Memory cgroup out of memory`.',
            ),
          ],
        },
      ],
    },
    {
      id: 'm92-slow',
      ask: [
        lucia(
          '¿Y por qué se arrastró toda la tienda media hora antes, si el que crecía era recos?',
        ),
      ],
      // Sent on the next command after question 1's reply, or 10 s after it (D221).
      askWhen: afterM92Kernel.done,
      gate: memorySeen,
      disabledText: 'Vas a poder responder cuando hayas mirado la memoria del server.',
      options: [
        {
          id: 'one-memory',
          text: 'Porque la memoria del server es una sola para todos',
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
          text: 'Porque recos se comía todo el procesador',
          reply: [
            lucia(
              'recos usa poquito procesador: lo que se comía era memoria. Fijate en `docker stats`.',
            ),
          ],
        },
        {
          id: 'db-down',
          text: 'Porque la base estaba caída',
          reply: [lucia('La base nunca se cayó: `Up 3 days`. Estaba, pero lenta.')],
        },
        {
          id: 'api-waited',
          text: 'Porque la API esperaba a recos',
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
    '`sudo journalctl -k | grep -i -A1 oom` (o `sudo dmesg -T | grep -i oom`). Buscá la línea `Killed process`: a quién mató y cuánta memoria tenía. Para la segunda pregunta, mirá la memoria del server: `free -h`.',
    '`sudo journalctl -k | grep -i oom` muestra, a las 14:52:31, `connection invoked oom-killer` (un hilo de la base que pidió memoria cuando no quedaba), `oom-kill:constraint=CONSTRAINT_NONE,…,global_oom` (sin memoria el server entero) y `Out of memory: Killed process … (node) … anon-rss:6747180kB`: mató al proceso más grande, el `node` de recos, con 6.4 GB, a la hora en que Docker lo volvió a arrancar. `free -h` muestra `buff/cache` (la caché del disco) y `Swap 0B`: antes de matar, el kernel tiró esa caché y todo se arrastraba. Respuestas: «Se quedó sin memoria el server, y el kernel mató al más grande: recos» y «Porque la memoria del server es una sola para todos».',
  ],
  complete: afterM92.done,
  reactions: [matchedScope, whichNode, ...afterM92Kernel.reactions, ...afterM92.reactions],
  closing: [],
  manual: ['kernel-log', 'global-oom'],
  mapReveal: ['act9-replay'],
};

// --- M9.3 -----------------------------------------------------------------------------------------

/** recos's MEM USAGE in the user's last snapshot, in MiB rounded to the nearest 10. */
function lastRecosMiB(ctx: LumenCtx): number | undefined {
  const last = recosSnapshots(ctx).at(-1);
  return last ? Math.round(last.memory / MIB / 10) * 10 : undefined;
}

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

/** Lucía's request after the right answer, by the state at that moment (D177). */
function afterRightAnswer(ctx: LumenCtx) {
  const world = prodWorld(ctx);
  if (recosCapped(world)) {
    return [
      lucia(
        'Eso. Una foto engaña; dos, no. Sigue creciendo: con el techo que ya tiene, se va a morir contra él cada tanto, pero no se lleva el server.',
      ),
      lucia(`Y ya le pusiste techo: te adelantaste 😉 ${recosLimit(ctx)} MB, en caliente.`),
    ];
  }
  const recos = byName(world, RECOS);
  const using = recos ? containerMemory(world, lumenBehaviors, recos) : 0;
  return [
    lucia(
      'Eso. Una foto engaña; dos, no. Unos 20 MB por minuto: a la noche, con el pico, llena el server de nuevo.',
    ),
    // D218: the former «El archivo lo preparo yo… Y le aviso a Nico.» is dropped in every branch.
    lucia(
      using > 512 * MIB
        ? 'Ponele un techo ya, sin recrearlo: 512 MB, como el worker. Ojo: ya usa más, así que el kernel lo mata en el acto y Docker lo levanta vacío y con techo. Un segundo sin recomendaciones; prefiero eso a esta noche.'
        : 'Ponele un techo ya, sin recrearlo: 512 MB, como el worker.',
    ),
  ];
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

/** A Compose `up` naming recos (or `--force-recreate` of everything): the file has no limit yet. */
const recreatedInstead: LumenReaction = {
  id: 'recreated-instead',
  when: (e) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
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
  holds: (ctx) =>
    !('m93-again' in ctx.answers) && recosSnapshots(ctx).length > 0 && !sawRecosGrow(ctx),
  for: 10_000,
  say: [lucia('Esa es una foto. Medí de nuevo en un rato y compará.')],
};

/** Too soon (D239): a snapshot of the same run less than 20 s after an earlier one. */
const tooSoon: LumenReaction = {
  id: 'm93-too-soon',
  when: (e, ctx) => {
    if (e.type !== 'memory.stats' || sawRecosGrow(ctx) || 'm93-again' in ctx.answers) return false;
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

/** M9.3's closing once recos is capped after the answer; M9.4 on the next command or 45 s (D217). */
const closeM93 = closingThenWait(
  'm93',
  (ctx) => 'm93-again' in ctx.answers && recosCapped(prodWorld(ctx)),
  (ctx) => [
    lucia(
      diedAtOnce(ctx)
        ? `¿Viste? Murió en el acto, como dijimos, contra su techo (\`Memory cgroup out of memory\` en el log del kernel), y nadie más se enteró. Docker ya lo levantó, vacío y con los ${recosLimit(ctx)}.`
        : 'Listo. Cuando llegue a ese techo, el kernel lo mata a él solo y Docker lo levanta. Si le hubiéramos puesto menos de lo que ya usaba, lo mataba en el acto: el techo se aplica en el momento.',
    ),
    lucia(
      'Y ojo: ese techo vive en este contenedor. En el próximo `up -d` que lo recree, chau techo 😉 Ahora va al archivo.',
    ),
  ],
  // M9.4 on the next command or 10 s (D238; it was 45 s).
  10_000,
);

const m93: LumenMission = {
  id: M93,
  title: '¿Y a la noche?',
  type: 'intervene',
  trigger: [
    lucia('Lo de las 14:52 ya pasó. Lo que me preocupa es esta noche, que hay más tráfico.'),
  ],
  goal: 'Medí cómo viene recos, y ponele un techo de memoria sin recrearlo.',
  questions: [
    {
      id: 'm93-again',
      // The task and the question in one line (D218).
      ask: [lucia('Medí cómo viene recos ahora: ¿va a volver a pasar?')],
      // "Seen recos grow" (D239), at any time in the act.
      gate: sawRecosGrow,
      disabledText: 'Vas a poder responder cuando sepas si recos crece o se queda quieto.',
      options: (ctx) => [
        {
          id: 'growing',
          text: 'Sí: recos sigue creciendo, y no para',
          correct: true,
          reply: afterRightAnswer,
        },
        {
          id: 'small',
          text: `No: usa unos ${lastRecosMiB(ctx) ?? 0} MB, es poco al lado de 8 GB`,
          reply: [lucia('Es poco **ahora**. Mirá las dos fotos: ¿cuánto cambió entre una y otra?')],
        },
        {
          id: 'has-limit',
          text: 'No: tiene un límite de `7.765GiB`',
          reply: [
            lucia(
              'Ese es el total del server: es lo que muestra LIMIT cuando no hay límite. Como la base.',
            ),
          ],
        },
        {
          id: 'db',
          text: 'Sí, por la base: es la que más memoria usa',
          reply: [
            lucia('Mirá MEM USAGE: la base está quieta en unos 385. El que se mueve es otro.'),
          ],
        },
      ],
    },
  ],
  complete: closeM93.complete,
  hints: [
    'Una foto de cuánto usa cada contenedor dice cuánto, no hacia dónde va. Sacá más de una, separadas un rato. Y para el techo: hay un comando que cambia la memoria de un contenedor sin recrearlo.',
    '`docker stats --no-stream`, esperá medio minuto y otra vez: compará la memoria de recos. El techo: `docker update --memory 512m --memory-swap 512m lumen-recos`.',
    'Entre dos `docker stats --no-stream` separados por medio minuto, recos sube unos 11 MB (unos 22 por minuto), y su LIMIT (`7.765GiB`) es el total del server: sigue creciendo hasta llenarlo, como a la tarde. Respuesta: «Sí: recos sigue creciendo, y no para». Después, `docker update --memory 512m --memory-swap 512m lumen-recos`: como ya usa más de 512, el kernel lo mata en el acto y Docker lo levanta con el techo puesto, como avisó Lucía.',
  ],
  reactions: [
    emptiedIt,
    tooLowStart,
    tooLow,
    tooHigh,
    recreatedInstead,
    measureAgain,
    tooSoon,
    ...closeM93.reactions,
  ],
  closing: [],
  manual: ['memory-over-time', 'live-limit'],
  mapReveal: ['act9-live-limit'],
};

// --- M9.4 -----------------------------------------------------------------------------------------

/** At any point in the act, a `docker stats` (any form) with the database's row (D218). */
const sawDbUsage = (ctx: LumenCtx): boolean =>
  ctx.events.some(
    (e, i) => e.type === 'memory.stats' && onProd(ctx, i) && e.rows.some((r) => r.name === DB),
  );

/** The service's container runs with the file's limit and Compose's labels for it. */
function hasFileLimit(world: DockerWorld, service: string): boolean {
  const c = byName(world, `lumen-${service}`);
  return (
    c?.state.status === 'running' &&
    ofService(c, service) &&
    c.config.memoryLimit === LIMIT_BYTES[service]
  );
}

/** "Limits applied" (D191): the four stateless services run with their file limits. */
export const limitsApplied = (world: DockerWorld): boolean =>
  STATELESS.every((service) => hasFileLimit(world, service));

/** The services Lucía's edit changed, so Compose recreates them (the worker's line did not). */
const RECREATED = ['web', 'api', 'recos'];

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
 * M9.4's state (D218, D221): `web`, `api` and `recos` created in this mission (after Lucía's
 * edit: before it the file had no limit for them), all four with the file's limit, and none
 * changed by a `docker update` since its last creation by Compose.
 */
function limitsFromFile(ctx: LumenCtx): boolean {
  const world = prodWorld(ctx);
  if (!limitsApplied(world)) return false;
  return STATELESS.every((service) => {
    const c = byName(world, `lumen-${service}`);
    if (!c) return false;
    const created = creationOf(ctx, c);
    if (RECREATED.includes(service) && created < missionStart(ctx)) return false;
    return !updatedSince(ctx, c, created);
  });
}

/**
 * Each of the four's limit seen on the current container: a `docker stats` row with it, or an
 * inspect that printed it, after the container was created (and in this mission).
 */
function limitsSeen(ctx: LumenCtx): boolean {
  const world = prodWorld(ctx);
  return STATELESS.every((service) => {
    const name = `lumen-${service}`;
    const c = byName(world, name);
    const bytes = LIMIT_BYTES[service];
    if (!c || bytes === undefined) return false;
    const created = ctx.events.findIndex((e) => e.type === 'container.created' && e.id === c.id);
    const from = Math.max(created, missionStart(ctx));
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

const edited = (ctx: LumenCtx) => ctx.answers['m94-db'] === '1g';

// --- M9.4: the user's `db` line (D247) --------------------------------------------------------------

/** The file's services as Compose reads them (null when Compose refuses the file). */
const servicesNow = (ctx: LumenCtx): YamlMap | null => fileServices(composeNow(ctx));

/** A size as Compose reads it (`1g`, `1024m`, `1073741824`). */
const sizeOf = (v: unknown): number | undefined =>
  v === undefined || v === null ? undefined : ramInBytes(String(v));

/** The database's `deploy.resources.limits.memory`, when it is a string (Compose's rule). */
const deployMemory = (db: YamlMap): unknown => {
  const memory = asMap(asMap(asMap(db.deploy).resources).limits).memory;
  return typeof memory === 'string' ? memory : undefined;
};

/** The database's limit in the file (`mem_limit`, or `deploy`'s string), in bytes. */
function dbLimitInFile(services: YamlMap | null): number | undefined {
  if (!services) return undefined;
  const db = asMap(services.db);
  return sizeOf(db.mem_limit) ?? sizeOf(deployMemory(db));
}

/** The user's `db` line is in the saved file: 1 GiB, as agreed. */
const dbLineOk = (ctx: LumenCtx): boolean => dbLimitInFile(servicesNow(ctx)) === DB_LIMIT;

/** A service other than the database whose `mem_limit` is not Lucía's (the line went there). */
function wrongService(services: YamlMap): string | undefined {
  return Object.keys(services).find((name) => {
    if (name === 'db') return false;
    const written = sizeOf(asMap(services[name]).mem_limit);
    const lucias = MEM_LIMITS[name];
    return written !== undefined && (lucias === undefined || written !== parseRam(lucias));
  });
}

/** A save of prod's `compose.yaml` after Lucía's edit (the event). */
const savedAfterEdit = (e: LumenEvent, ctx: LumenCtx): boolean =>
  e.type === 'file.saved' && e.path === COMPOSE_PATH && edited(ctx);

const DB_SCHEMA_DEPLOY = new RegExp(
  `validating ${COMPOSE_RE}: services\\.db\\.deploy additional properties 'mem_limit' not allowed`,
);
const DB_SCHEMA_MEMORY = new RegExp(
  `validating ${COMPOSE_RE}: services\\.db\\.deploy\\.resources\\.limits\\.memory must be a string`,
);
const ROOT_MEM_LIMIT = new RegExp(
  `validating ${COMPOSE_RE}: +additional properties 'mem_limit' not allowed`,
);

const M94_LINES = 'm94-lines';
const M94_LINES_2 = 'm94-lines-2';

/** The `db` line's reactions (D247; each once) and Lucía's two lines once it validates. */
const dbLineReactions: LumenReaction[] = [
  {
    id: 'm94-db-other-value',
    when: (e, ctx) => {
      if (!savedAfterEdit(e, ctx)) return false;
      const db = asMap(servicesNow(ctx)?.db);
      const written = sizeOf(db.mem_limit);
      return written !== undefined && written !== DB_LIMIT;
    },
    say: [lucia('Quedamos en 1g 😉')],
  },
  {
    id: 'm94-db-wrong-service',
    when: (e, ctx) => {
      const services = servicesNow(ctx);
      return (
        savedAfterEdit(e, ctx) &&
        services !== null &&
        dbLimitInFile(services) === undefined &&
        wrongService(services) !== undefined
      );
    },
    say: (ctx) => [
      lucia(
        `Ese quedó en \`${wrongService(servicesNow(ctx) ?? {}) ?? 'redis'}\`, no en la base. Fijate abajo de qué servicio lo pusiste.`,
      ),
    ],
  },
  {
    id: 'm94-db-in-environment',
    when: (e, ctx) =>
      savedAfterEdit(e, ctx) && 'mem_limit' in asMap(asMap(servicesNow(ctx)?.db).environment),
    say: [
      lucia(
        'Ojo: quedó adentro de `environment`. Así es una variable de entorno más, no un límite. ¿A qué altura va?',
      ),
    ],
  },
  {
    id: 'm94-db-deploy-string',
    when: (e, ctx) => {
      const db = asMap(servicesNow(ctx)?.db);
      return (
        savedAfterEdit(e, ctx) &&
        sizeOf(db.mem_limit) === undefined &&
        sizeOf(deployMemory(db)) === DB_LIMIT
      );
    },
    say: [
      lucia(
        'También vale. En este archivo usamos `mem_limit`, como los demás: dejalo igual, así se lee parejo.',
      ),
    ],
  },
  {
    id: 'm94-yaml-error',
    when: (e, ctx) => edited(ctx) && YAML_ERROR.test(prodPrinted(e, ctx)),
    say: [lucia(YAML_ERROR_LINE)],
  },
  {
    id: 'm94-top-level',
    when: (e, ctx) => edited(ctx) && ROOT_MEM_LIMIT.test(prodPrinted(e, ctx)),
    say: [lucia(TOP_LEVEL_LINE)],
  },
  {
    // script gap: «M8.2's corresponding line, reworded» has no M8.2 line for `deploy`; written
    // from intent, on M8.2's `environment` line.
    id: 'm94-under-deploy',
    when: (e, ctx) => edited(ctx) && DB_SCHEMA_DEPLOY.test(prodPrinted(e, ctx)),
    say: [
      lucia(
        'Quedó adentro de `deploy`: ahí Compose no lo conoce. Va al mismo nivel que `image`, no adentro.',
      ),
    ],
  },
  {
    id: 'm94-deploy-number',
    when: (e, ctx) => edited(ctx) && DB_SCHEMA_MEMORY.test(prodPrinted(e, ctx)),
    say: [
      lucia(
        'Ahí Compose quiere el valor como texto, con unidad. ¿Cómo escribiste los demás techos?',
      ),
    ],
  },
  {
    // Saved, not validated: 60 s of silence.
    id: 'm94-db-silence',
    holds: (ctx) => edited(ctx) && lastSave(ctx) >= 0 && !dbLineOk(ctx),
    for: 60_000,
    say: [lucia('¿Pudiste? Es una línea, abajo de `db`, a la altura de su `image:`.')],
  },
  {
    id: M94_LINES,
    holds: (ctx) => edited(ctx) && dbLineOk(ctx),
    say: [
      lucia(
        'Listo, un `mem_limit` en cada servicio. Aplicalo ahora solo a los que no guardan datos: web, api, worker y recos. Si justo alguien carga una página, le falla, recarga y anda.',
      ),
    ],
  },
  {
    // Reading time after line 1, which has 31 words (D231's rule).
    id: M94_LINES_2,
    holds: (ctx) => ctx.fired.includes(M94_LINES),
    for: 8_000,
    say: [
      lucia(
        'La base y redis, esta noche tarde, con backup antes: recrear la base corta las compras unos segundos, y hay una sola. Con recos encerrado, aguantan quietas hasta entonces.',
      ),
    ],
  },
];

/** M9.4's hints: the "before the `db` line" ladder from Lucía's ask until it validates (D247). */
const m94Stage = (ctx: LumenCtx): 'db-line' | 'main' =>
  edited(ctx) && !dbLineOk(ctx) ? 'db-line' : 'main';

const M94_HINTS: Record<'db-line' | 'main', readonly [string, string, string]> = {
  'db-line': [
    'Es una línea en el servicio de la base, a la misma altura que su `image:`.',
    '`nano /srv/lumen/compose.yaml`; abajo de `db:`, con la sangría de `image:`, agregá `mem_limit: 1g`. Guardá.',
    'Quedaría `db:`, después `image: mysql:8.0`, …, y `mem_limit: 1g` alineado con `image`. Guardá y cerrá.',
  ],
  main: [
    'Para decidir un techo, primero mirá cuánto usa. Después, el `compose.yaml`: ¿cómo se aplica un cambio del archivo solo a algunos servicios, y qué pasa con los que ellos necesitan?',
    '`docker stats --no-stream`: la base usa unos 385 MB. Un techo con margen, y que la suma entre en el server. Después, desde `/srv/lumen`, un `up -d` que nombre web, api, worker y recos y no toque sus dependencias; y otra vez `docker stats --no-stream`: la columna LIMIT.',
    'Respuesta: «`1g`» (más del doble de sus 385 MB, y la suma da 3.1 GB en 8). Después, desde `/srv/lumen`: `docker compose up -d --no-deps web api worker recos`. Sin `--no-deps`, Compose recrea también la base y redis, porque la API y el worker dependen de ellas y a ellas también les cambió el archivo. En `docker stats --no-stream`, esos cuatro tienen su techo en LIMIT; la base y redis siguen en `7.765GiB` hasta esta noche.',
  ],
};

const m94Hint =
  (level: 0 | 1 | 2) =>
  (ctx: LumenCtx): string =>
    M94_HINTS[m94Stage(ctx)][level];

/** An `up -d --no-deps` (after the edit) that left `web`, `api` or `recos` without its limit. */
const leftOneOut: LumenReaction = {
  id: 'left-one-out',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0 || !edited(ctx)) return false;
    const call = composeCall(e.argv);
    if (call?.sub !== 'up' || !call.args.includes('--no-deps') || call.services.length === 0) {
      return false;
    }
    return missingService(ctx, call.services) !== undefined;
  },
  say: (ctx, e) => {
    const call = e?.type === 'command.executed' ? composeCall(e.argv) : null;
    const service = missingService(ctx, call?.services ?? []) ?? 'web';
    return [lucia(`Falta \`${service}\`: a ese no le llegó. Nombralo también.`)];
  },
};

function missingService(ctx: LumenCtx, named: string[]): string | undefined {
  const world = prodWorld(ctx);
  return ['web', 'api', 'recos'].find((s) => !named.includes(s) && !hasFileLimit(world, s));
}

/** `docker restart` or `compose restart` after the edit. */
const restartedInstead: LumenReaction = {
  id: 'restarted-instead',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0 || !edited(ctx)) return false;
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

/** A memory update (after the edit) that leaves one of the four off its file limit (D182). */
const changedByHand: LumenReaction = {
  id: 'changed-by-hand',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0 || !edited(ctx)) return false;
    const update = memoryUpdate(e.argv);
    if (!update) return false;
    const world = prodWorld(ctx);
    return update.containers.some((ref) => {
      const c = resolveRef(world, ref);
      const service = c?.name.replace(/^lumen-/, '') ?? '';
      return c !== undefined && STATELESS.includes(service) && !hasFileLimit(world, service);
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

const M94_HANDOVER = 'm94-handover';
const M94_NICO = 'm94-nico';

/**
 * The state and the limits seen, with the question answered and the user's `db` line in the file
 * (D247); when the database and Redis were recreated, after Lucía's answer to her doubt (D242).
 */
const m94Done = (ctx: LumenCtx): boolean =>
  edited(ctx) &&
  dbLineOk(ctx) &&
  ctx.fired.includes(M94_LINES_2) &&
  limitsFromFile(ctx) &&
  limitsSeen(ctx) &&
  (!ctx.fired.includes(DATA_RECREATED) || dataWhySaid(ctx));

/**
 * M9.4's closing in «Devs» (D195, D218): Lucía's line hands the leak to Nico; Nico answers about
 * 20 s later; the challenge opens on the next command or 45 s after his lines (D217).
 */
const afterM94 = nextCommandOr45s('m94', (ctx) => ctx.fired.includes(M94_NICO));
const m94Closing: LumenReaction[] = [
  {
    id: M94_HANDOVER,
    holds: m94Done,
    say: (ctx) => [
      // Line 0, by what the user's `up` did (D242).
      ...(ctx.fired.includes(DATA_RECREATED)
        ? // script gap: when only one of them was recreated, the variant line is not given.
          dataCapped(ctx)
          ? [
              lucia(
                'Bueno: la base y redis ya tienen su techo, aunque no a la hora que queríamos 😅',
              ),
            ]
          : []
        : [
            lucia(
              'Bien el `--no-deps`: sin él, Compose recreaba también la base y redis, porque la API y el worker dependen de ellas y a ellas también les cambió el archivo.',
            ),
          ]),
      lucia(
        'Contenido 👌 Si uno de estos se desboca, muere solo contra su techo y el resto ni se entera. Pero el techo no arregla la pérdida: la encierra. Nico, recos pierde memoria: ¿lo mirás?',
      ),
      // The wait, said (D239): Nico at once.
      nico('Dame un minuto que miro el código 👀'),
    ],
  },
  {
    id: M94_NICO,
    holds: (ctx) => ctx.fired.includes(M94_HANDOVER),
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
  trigger: [
    lucia(
      'El archivo lo preparo yo: un techo para cada servicio, con lo que usa cada uno y margen. La suma tiene que entrar holgada en los 8 GB del server.',
    ),
    lucia('La API, el worker, recos y web los tengo. Me falta la base.'),
  ],
  goal: 'Ayudala a Lucía con los techos, aplicalos a los servicios que no guardan datos y mirá cómo quedaron.',
  questions: [
    {
      id: 'm94-db',
      ask: [lucia('¿Cuánto le damos a la base?')],
      gate: sawDbUsage,
      disabledText: 'Vas a poder responder cuando hayas visto cuánto usa la base.',
      options: [
        {
          id: '256m',
          text: '`256m`',
          reply: [
            lucia(
              'La base ya usa unos 385 MB: con 256 el kernel la mata apenas se cargue, una y otra vez. Y una base que muere a mitad de una escritura es lo último que queremos.',
            ),
          ],
        },
        {
          id: '1g',
          text: '`1g`',
          correct: true,
          effects: [MEM_LIMITS_EFFECT],
          reply: [
            lucia(
              'Eso: más del doble de lo que usa, para los picos. Con los demás suma 3.1 GB: entra holgada en los 8 del server.',
            ),
            // With Lucía's edit (D247): the database's line is the user's.
            lucia(
              'Los demás ya están en el archivo. El de la base, ponelo vos: un `mem_limit` abajo de `db`, con lo que dijimos.',
            ),
          ],
        },
        {
          id: '6g',
          text: '`6g`',
          reply: [
            lucia(
              'Morir no se muere, pero sumada a los demás pasamos los 8 GB del server. Si la base se desboca, estamos como hoy: la suma de los techos tiene que entrar.',
            ),
          ],
        },
        {
          id: 'none',
          text: 'Ninguno: la base no se toca',
          reply: [
            lucia(
              'Hoy la que creció fue recos, pero sin techo cualquiera se puede llevar el server puesto. La base también lleva el suyo.',
            ),
          ],
        },
      ],
    },
  ],
  complete: afterM94.done,
  hints: [m94Hint(0), m94Hint(1), m94Hint(2)],
  hintStage: m94Stage,
  reactions: [leftOneOut, restartedInstead, changedByHand, ...dbLineReactions, ...m94Closing],
  // Said by its reactions: Lucía's handover at once, Nico about 20 s later (D218).
  closing: [],
  // `node-memory` comes with Nico's line 3, which is part of the closing (D181).
  manual: ['limits-for-all', 'node-memory'],
  mapReveal: ['act9-ceilings'],
};

/**
 * Act 6's "Editing a project file" reaction, except for prod's `compose.yaml` in M9.4 from Lucía's
 * edit on (D247: the user writes the database's line).
 */
const editsFilesButM94: LumenReaction = {
  ...editsFiles,
  when: (e, ctx) =>
    !(
      ctx.mission === M94 &&
      edited(ctx) &&
      e.type === 'shell.line' &&
      lineHost(e) === 'prod' &&
      editsCompose(e.line, e.cwd)
    ) &&
    (editsFiles.when?.(e, ctx) ?? false),
};

// --- Challenge ------------------------------------------------------------------------------------

/** An image built from `f2d7a60` in recos's folder. */
const isFixBuild = (image: Image | undefined): boolean =>
  image?.origin?.context === RECOS_DIR && (image.origin.commit ?? '').startsWith(FIX);

/** The fix's image, tagged with its commit (short or full). */
export const fixImage = (world: DockerWorld): Image | undefined =>
  world.images.find(
    (i) =>
      isFixBuild(i) &&
      i.tags.some((t) => t === FIX_TAG || /^lumen-recos:f2d7a60[0-9a-f]+$/.test(t)),
  );

/** "recos fixed": recos runs the fix, with prod's labels and its 512 MiB. */
export function fixedRecos(world: DockerWorld): Container | undefined {
  const c = byName(world, RECOS);
  if (!c || c.state.status !== 'running') return undefined;
  const image = world.images.find((i) => i.id === c.imageId);
  return isFixBuild(image) &&
    ofService(c, 'recos') &&
    c.config.labels[DIR_LABEL] === PROD_DIR &&
    c.config.memoryLimit === LIMIT_BYTES.recos
    ? c
    : undefined;
}

/** Where the fixed recos was created in the act's events (-1: not yet). */
const fixedCreated = (ctx: LumenCtx, c: Container): number =>
  ctx.events.findIndex((e) => e.type === 'container.created' && e.id === c.id);

/** Two snapshots of the fixed recos's run, 30 s apart, after it started. */
function fixedSnapshots(ctx: LumenCtx): [Snapshot, Snapshot] | undefined {
  const c = fixedRecos(prodWorld(ctx));
  if (!c) return undefined;
  const from = fixedCreated(ctx, c);
  if (from < 0) return undefined;
  return twoSnapshots(ctx, from + 1, (s) => s.id === c.id);
}

/**
 * "No death since the deploy": after the fixed recos started, a kernel-log read that covers its
 * start (filtered or not; with `--since`, from no later than it), or its `RestartCount` at 0.
 */
function noDeathSeen(ctx: LumenCtx): boolean {
  const c = fixedRecos(prodWorld(ctx));
  if (!c) return false;
  const from = fixedCreated(ctx, c);
  if (from < 0) return false;
  return ctx.events.some((e, i) => {
    if (i <= from || !onProd(ctx, i)) return false;
    // script gap: the kernel stamps the start's lines a moment after `StartedAt`; a second of
    // slack lets a `--since` at the start count.
    if (e.type === 'kernel.read') return e.from <= c.state.startedAt + 1000;
    return (
      e.type === 'terminal.output' && recosInspect(ctx, i, '.RestartCount', 'RestartCount') === '0'
    );
  });
}

/** The fixed recos stays still: the two snapshots differ by less than 5 MiB. */
const stays = (ctx: LumenCtx): boolean => {
  const pair = fixedSnapshots(ctx);
  return pair !== undefined && Math.abs(pair[1].memory - pair[0].memory) < STILL;
};

/** The IDs recos's containers had in the act (the snapshot's and every one created since). */
function recosIds(ctx: LumenCtx): string[] {
  const ids = ctx.initial.containers.filter((c) => c.name === RECOS).map((c) => c.id);
  for (const e of ctx.events) {
    if (e.type === 'container.created' && e.name === RECOS) ids.push(e.id);
  }
  return ids;
}

/** The time of the last OOM kill of recos in the kernel log (global or cgroup). */
function lastRecosOom(ctx: LumenCtx): number | undefined {
  const kernel = prodWorld(ctx).kernel;
  if (!kernel) return undefined;
  const ids = recosIds(ctx);
  for (let i = kernel.messages.length - 1; i >= 0; i--) {
    const m = kernel.messages[i];
    if (
      m?.text.startsWith('oom-kill:') &&
      ids.some((id) => m.text.includes(`task_memcg=/system.slice/docker-${id}.scope`))
    ) {
      return Math.floor(m.us / 1000);
    }
  }
  return undefined;
}

const NOTED = 'Anotado 👌 Quieta, entera, y con techo por si acaso.';

function recosNowOptions(ctx: LumenCtx): LumenOption[] {
  const oom = lastRecosOom(ctx);
  const fixed = fixedRecos(prodWorld(ctx));
  return [
    {
      id: 'still',
      text: 'Quieta, en unos 45 MB, y no se murió desde el deploy',
      correct: stays,
      reply: (c) => [lucia(stays(c) ? NOTED : 'Compará las dos fotos de nuevo.')],
    },
    {
      id: 'grows',
      text: 'Sí: sigue subiendo',
      correct: (c) => !stays(c),
      // script gap: only the wrong reply is given; the right one (unreachable while recos runs
      // the fix) is the same.
      reply: [lucia('¿Seguro? Compará las dos fotos.')],
    },
    {
      id: 'capped',
      text: 'No crece porque ahora tiene techo',
      reply: [lucia('El techo no frena a nadie: lo mata al llegar. ¿Se mueve o no?')],
    },
    {
      id: 'killed',
      text: `No crece, pero el kernel lo mató a las ${oom !== undefined ? hhmm(oom) : '14:52'}`,
      reply: [
        lucia(
          `Esa es de antes del deploy: el recos de ahora arrancó a las ${hhmm(fixed?.state.startedAt ?? prodWorld(ctx).now)}. Mirá lo que vino después.`,
        ),
      ],
    },
  ];
}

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

const deployedAroundRecos: LumenReaction = {
  id: 'deployed-around-recos',
  when: (e) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
    const call = composeCall(e.argv);
    return (
      call?.sub === 'up' &&
      call.args.includes('--no-deps') &&
      call.services.length > 0 &&
      !call.services.includes('recos')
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
    if (e.type !== 'command.executed' || e.exitCode === 0) return false;
    const call = composeCall(e.argv);
    if (call?.sub !== 'up') return false;
    if (call.services.length > 0 && !call.services.includes('recos')) return false;
    return !prodWorld(ctx).images.some((i) => i.tags.includes(FIX_TAG));
  },
  say: [lucia('Primero la imagen 😉 Acá no hay registry: se construye en prod-01.')],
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

const tookLimitOff: LumenReaction = {
  id: 'took-limit-off',
  when: (e, ctx) => {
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

/** Measured, not checked for a death: 30 s after the second snapshot (D221). */
const notCheckedForDeath: LumenReaction = {
  id: 'not-checked-for-death',
  holds: (ctx) =>
    fixedRecos(prodWorld(ctx)) !== undefined &&
    fixedSnapshots(ctx) !== undefined &&
    !noDeathSeen(ctx),
  for: 30_000,
  say: [lucia('Que no crece, ya lo vi. ¿Y cómo sabés que no se murió desde el deploy?')],
};

const challenge: LumenMission = {
  id: CHALLENGE9,
  title: 'Que deje de crecer',
  type: 'challenge',
  // Nico pushes the fix; Lucía writes its tag in `compose.yaml` before the image exists.
  effects: [PUSH_BOUNDED, 'compose.recos-f2d7a60'],
  trigger: (ctx) => [
    nicoSays(
      ctx,
      'Ya subí el arreglo 🙏 Con la v2.2 la API manda el carrito, así que casi cada pedido era una clave nueva. Ahora es una caché de 500 entradas, que borra las más viejas, y sin copias del catálogo.',
    ),
    lucia(
      'Ya puse `f2d7a60` en el `compose.yaml`. Construila y deployala vos, y confirmame dos cosas: que ya no crece y que no se murió desde el deploy.',
    ),
  ],
  goal: 'Que recos corra el arreglo de Nico, y comprobá que ya no crece.',
  questions: [
    {
      id: 'ch9-recos',
      ask: [lucia('¿Cómo quedó recos?')],
      gate: (ctx) =>
        fixedRecos(prodWorld(ctx)) !== undefined &&
        fixedSnapshots(ctx) !== undefined &&
        noDeathSeen(ctx),
      // Sent once answerable (D218); the disabled text stays only as the engine's field.
      // script gap: the script also gives this question a conceptual hint for wrong answers
      // ("Dos fotos, un rato entre una y otra…"); the engine has no per-question hints.
      askWhenOpen: true,
      disabledText:
        'Vas a poder responder cuando recos corra el arreglo, lo hayas medido y sepas si se murió desde el deploy.',
      options: recosNowOptions,
    },
    {
      id: 'ch9-limit',
      ask: [nico('Ahora que está arreglado, ¿le saco el `mem_limit` a recos?')],
      // script gap: its conceptual hint ("Pensá qué pasó a la tarde, cuando recos no tenía
      // techo.") has no place in the engine: the options are offered at once.
      options: [
        {
          id: 'keep',
          text: 'No: con techo, un error así mata solo a recos, no al server',
          correct: true,
          reply: [nico('Tiene sentido: la próxima caché que me mande, que se la coma él 😅')],
        },
        {
          id: 'fixed',
          text: 'Sí: ya no pierde memoria',
          reply: [
            lucia('Hoy no. ¿Y el próximo bug? El techo no es por este error, es por el siguiente.'),
          ],
        },
        {
          id: 'kernel',
          text: 'Sí: total, el kernel mata igual al más grande',
          reply: [
            lucia(
              'Eso es justamente lo que pasa **sin** techo: elige él, y puede tocarle a la base.',
            ),
          ],
        },
        {
          id: 'heap',
          text: 'No: sin techo, Node no sabe cuánto heap usar',
          reply: [
            lucia(
              'Sin techo, Node usa su tope de siempre. El techo no es para Node: es para que nadie se lleve el server puesto.',
            ),
          ],
        },
      ],
    },
  ],
  complete: (ctx) =>
    fixImage(prodWorld(ctx)) !== undefined &&
    fixedRecos(prodWorld(ctx)) !== undefined &&
    fixedSnapshots(ctx) !== undefined &&
    noDeathSeen(ctx),
  hints: [
    'Cuatro cosas: la imagen nueva de recos con su commit, que corra en prod, medir que no crezca, y confirmar que no se murió.',
    'El arreglo está en el repo: traelo, y construí desde la carpeta de recos con el commit en el tag. El tag ya está en el `compose.yaml`. Para medir, dos fotos separadas un rato. Si se murió, lo sabe el kernel, y Docker lo cuenta.',
    '`git pull` en `/srv/build/lumen`, `docker build -t lumen-recos:f2d7a60 .` en `/srv/build/lumen/recos`, `docker compose up -d recos` desde `/srv/lumen`, dos `docker stats --no-stream` con medio minuto en el medio, y `sudo journalctl -k | grep -i oom` (o su `RestartCount`).',
  ],
  reactions: [
    deployedAroundRecos,
    deployBeforeImage,
    builtApiFolder,
    builtWithoutTag,
    builtLatest,
    tookLimitOff,
    notCheckedForDeath,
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

const wikiClose: LumenMission = {
  id: WIKI9,
  title: 'La wiki',
  type: 'answer',
  // script gap: W17 is applied between Lucía's "Los techos los anoto yo." and "El runbook, vos.";
  // a mission's effects go at its opening, so it is applied as the close opens (Act 8's W13 too).
  effects: ['wiki.w17'],
  trigger: [
    lucia('Sí, ya sé que ayer dije que era la última wiki de la semana 😅 Una más.'),
    lucia('Los techos los anoto yo.'),
    lucia('El runbook, vos.'),
  ],
  goal: 'Ayudala a Lucía a sumar a la wiki lo de hoy.',
  questions: [
    {
      id: 'w16-runbook',
      ask: [
        lucia(
          'En el runbook: la tienda se arrastra, o un contenedor se reinició solo. ¿Qué anotamos?',
        ),
      ],
      options: [
        // D244: the act's own first instinct, right but not enough.
        {
          id: 'logs-inspect',
          text: 'Mirar `docker logs` y `docker inspect` del que se reinició',
          reply: [
            lucia('Sirve, pero hoy los dos se olvidaron de lo que pasó. ¿Quién se acordaba?'),
          ],
        },
        {
          id: 'measure',
          text: 'Medir la memoria (`free -h`, `docker stats` más de una vez) y leer el log del kernel',
          correct: true,
          effects: ['wiki.w16'],
          reply: [lucia('Eso. Docker se olvida; el kernel, no.')],
        },
        {
          id: 'more-memory',
          text: 'Subirle la memoria al que se reinició',
          reply: [lucia('Si pierde memoria, solo tarda más en morir. Primero, medir.')],
        },
      ],
    },
  ],
  hints: [],
  // The act's last lines are said here, after Lucía's line: line 2 has a variant (D242), and an
  // act's own closing is fixed text.
  closing: (ctx) => [
    lucia('Y alertas de memoria: a la lista 😅'),
    lucia(
      'Hace diez días mirabas `docker ps` por primera vez. Hoy bajaste hasta el kernel para entender por qué se cayó un contenedor 🙌',
    ),
    lucia(
      dataCapped(ctx)
        ? 'La base y redis ya tienen el suyo, así que prod-01 ya no depende de que nadie se desboque. Por hoy, listo: andá a descansar 😄'
        : 'Esta noche les pongo el techo a la base y a redis, y prod-01 ya no depende de que nadie se desboque. Por hoy, listo: andá a descansar 😄',
    ),
  ],
};

// --- The act ---------------------------------------------------------------------------------------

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
    'Este acto asume que ya sabés usar `docker ps`, `logs`, `inspect` (con `-f`) y `docker stats --no-stream`; que un log que se corta sin error y un 137 suelen ser memoria, y que Docker borra `OOMKilled` cuando vuelve a arrancar un contenedor; qué cambia `docker update` y que se pierde al recrear; que un cambio del `compose.yaml` se aplica con `docker compose up -d` desde `/srv/lumen`; que el repo de Lumen está clonado en `/srv/build/lumen` y se actualiza con `git pull`; que una imagen se construye con su commit en el tag (`docker build -t lumen-<servicio>:<commit> .`); que recos es el servicio de recomendaciones de Nico, al que la API le pregunta en cada página de producto; y que en prod-01 tenés `sudo`.',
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
    editsFilesButM94,
    storeDown,
    composeV1,
    exportedApiTag,
    sudoDocker,
    wrongFolder,
    containerAsService,
    literalPlaceholder,
    kernelWithoutSudo,
    localOomSeen,
    ...dataRecreated,
  ].map((r) => ({ ...r, say: sayIn(TEAM, r.say) })),
  guards: GUARDS.map((g) => ({ ...g, say: g.say.map((m) => ({ to: TEAM, ...m })) })),
  // Everything in «Devs» (D221), Caro and the answers to her in «Tickets».
  missions: [teamMission(m91), teamMission(m92), teamMission(m93), teamMission(m94)],
  challenge: teamMission(challenge),
  epilogue: teamMission(wikiClose),
  // Said by the Wiki close (its line 2 has a variant, D242).
  closing: [],
  estimatedMinutes: 27,
};
