/**
 * Act 2's "frozen envelope" on the Map: a card next to a container's box that compares the
 * variables the container got from `.env` when it was created with what `.env` says now. The UI
 * calls it by what it shows ("Variables de `lumen-api`"), not "sobre" (Uri, 2026-12-10).
 * Source of truth: chapters/docker/script.md, "The frozen envelope (Map)". Act 3's form (the
 * worker's `mem_limit` and `restart` against `compose.yaml`): "The Map in Act 3".
 *
 * Everything is derived from the act's history (events, reactions fired, answers, where each
 * mission started), the world and the `.env` on disk, so the Map never needs its own state.
 */
import type { EngineState, MapEnvelope, MapEnvelopeRow } from '../../engine';
import {
  MIB,
  humanDuration,
  parseDotenv,
  parseRam,
  type Container,
  type DockerWorld,
} from '../../simulators/docker';
import { COMPOSE_FILE, WORKER, envLookAt, readsFile, type LumenCtx } from './acts/incident';
import { look } from './acts/look';
import { dockerCall } from './acts/lines';
import { workerUpdates } from './acts/resources';
import type { LumenEvent } from './events';
import { composeYaml } from './world/files';

/** What the Map needs from the engine's state. */
export type MapProgress = Pick<
  EngineState<DockerWorld, LumenEvent>,
  'initial' | 'events' | 'fired' | 'answers' | 'completed' | 'transcript'
> &
  Partial<Pick<EngineState<DockerWorld, LumenEvent>, 'missionId' | 'starts'>>;

interface EnvelopeDef {
  container: string;
  service: string;
  /** The mission where it can open (M2.3 for the API, the challenge for the worker). */
  mission: string;
  /** The challenge is unguided: no captions and no strip. */
  guided: boolean;
}

const ENVELOPES: EnvelopeDef[] = [
  { container: 'lumen-api', service: 'api', mission: 'M2.3', guided: true },
  { container: 'lumen-worker', service: 'worker', mission: 'M2.challenge', guided: false },
];

const COLUMNS: [string, string] = ['Tiene el contenedor', 'Dice el `.env` hoy'];
/** Why they differ (shown once M2.3 explains it: evidence after a restart, or the close). */
const FROZEN =
  'Un contenedor recibe sus variables una sola vez: cuando se crea. Reiniciarlo arranca el mismo contenedor, con las mismas variables. Lo nuevo del `.env` le llega solo a un contenedor nuevo.';
const FRESH = 'Contenedor nuevo: se creó con el `.env` de ahora, por eso coinciden.';
const NOTICE = (name: string) =>
  `En el Mapa, al lado de \`${name}\`: sus variables, comparadas con el \`.env\`.`;

/** M2.3's reaction that is also the envelope's "evidence after a restart" (branch A). */
const STILL_EMPTY = 'm23-still-empty';

/** The variables a service takes from `.env` (`${…}` in its `environment:`), in file order. */
export function envVariables(service: string): string[] {
  const block = new RegExp(`^ {2}${service}:\\n((?: {4}.*\\n|\\n)*)`, 'm').exec(composeYaml)?.[1];
  const environment = /^ {4}environment:\n((?: {6}.*\n)*)/m.exec(block ?? '')?.[1] ?? '';
  return [...environment.matchAll(/\$\{([A-Z_]+)\}/g)].map((m) => m[1] ?? '');
}

/** Secrets are masked like the Wiki asks: `••••` and the last four characters. */
export const mask = (value: string): string =>
  value === '' ? '(vacía)' : `••••${value.slice(-4)}`;

const ENGLISH_TO_SPANISH: [RegExp, string][] = [
  [/^Less than a second$/, 'menos de un segundo'],
  [/^1 second$/, '1 segundo'],
  [/^(\d+) seconds$/, '$1 segundos'],
  [/^About a minute$/, 'un minuto'],
  [/^(\d+) minutes$/, '$1 minutos'],
  [/^About an hour$/, 'una hora'],
  [/^(\d+) hours$/, '$1 horas'],
  [/^(\d+) days$/, '$1 días'],
  [/^(\d+) weeks$/, '$1 semanas'],
  [/^(\d+) months$/, '$1 meses'],
  [/^(\d+) years$/, '$1 años'],
];

/** "hace 14 horas": the same rounding as `docker ps`'s CREATED, in Spanish. */
export function ago(ms: number): string {
  const english = humanDuration(ms);
  for (const [pattern, spanish] of ENGLISH_TO_SPANISH) {
    if (pattern.test(english)) return `hace ${english.replace(pattern, spanish)}`;
  }
  return `hace ${english}`;
}

const valueIn = (env: readonly string[], key: string): string => {
  const pair = env.find((e) => e.startsWith(`${key}=`));
  return pair ? pair.slice(key.length + 1) : '';
};

function rows(
  keys: string[],
  env: readonly string[],
  file: Record<string, string>,
): MapEnvelopeRow[] {
  return keys.map((key) => {
    const left = valueIn(env, key);
    const right = file[key] ?? '';
    return { name: key, left: mask(left), right: mask(right), differs: left !== right };
  });
}

const title = (name: string) => `Variables de \`${name}\``;
const createdAgo = (created: number, now: number) => `Contenedor creado ${ago(now - created)}`;

/** The events of a mission of the act: from its start to the next mission's start. */
function missionRange(progress: MapProgress, mission: string): [number, number] | null {
  const starts = progress.starts ?? {};
  const from = starts[mission];
  if (from === undefined) return null;
  const later = Object.values(starts).filter((i) => i > from);
  return [from, later.length ? Math.min(...later) : progress.events.length];
}

/**
 * The envelopes to draw now. `envFile`: the content of `/srv/lumen/.env` on the server's disk.
 */
export function envelopes(
  world: DockerWorld,
  progress: MapProgress,
  envFile: string,
): MapEnvelope[] {
  const file = parseDotenv(envFile);
  const out: MapEnvelope[] = [];
  for (const def of ENVELOPES) {
    const range = missionRange(progress, def.mission);
    if (!range) continue;
    const container = world.containers.find((c) => c.name === def.container);
    if (!container) continue;
    const [from, to] = range;
    const ctx: LumenCtx = {
      world,
      initial: progress.initial,
      events: progress.events,
      missionEvents: progress.events.slice(from),
      answers: progress.answers,
      fired: progress.fired,
    };
    const inMission = progress.events.slice(from, to);
    const recreatedAt = inMission.findIndex(
      (e) => e.type === 'container.created' && e.name === def.container,
    );
    const recreated = recreatedAt !== -1;
    const beforeRecreation = recreated ? from + recreatedAt : to;
    // Opening rules: 1. evidence after a restart in place (M2.3 only); 2. a look at its
    // environment while it still has the old values; 3. its recreation.
    let lookedAtEnv = false;
    for (let i = from; i < beforeRecreation && !lookedAtEnv; i++) {
      lookedAtEnv = envLookAt(ctx, i, def.container) !== null;
    }
    const evidence = def.guided && progress.fired.includes(STILL_EMPTY);
    if (!evidence && !lookedAtEnv && !recreated) continue;

    const closed = progress.completed.includes(def.mission);
    const keys = envVariables(def.service);
    const strips =
      (def.guided && evidence ? 1 : 0) +
      (def.guided && progress.answers['m23-restart'] === 'same-container' ? 1 : 0);
    const explained = strips > 0 || closed;
    const caption = def.guided
      ? [explained ? FROZEN : '', recreated ? FRESH : ''].filter(Boolean).join(' ') || undefined
      : undefined;
    const old = progress.initial.containers.find((c) => c.name === def.container);
    out.push({
      node: def.container,
      title: title(def.container),
      subtitle: createdAgo(container.created, world.now),
      columns: COLUMNS,
      rows: rows(keys, container.config.env, file),
      ...(caption ? { caption } : {}),
      // The guided one stays open for the rest of the act: the Manual explains it at the close.
      open: def.guided || !closed,
      ...(recreated && old
        ? {
            ghost: {
              title: `Antes: el contenedor anterior, creado ${ago(world.now - old.created)}`,
              rows: rows(keys, old.config.env, file),
            },
          }
        : {}),
      ...(strips > 0 ? { pulse: strips, notice: NOTICE(def.container) } : {}),
    });
  }
  return out;
}

// --- Act 3: the worker's envelope against compose.yaml -------------------------------------------

const ACT3_TITLE = 'Configuración de `lumen-worker`';
const ACT3_GHOST = 'Antes: el contenedor anterior';
const ACT3_COLUMNS: [string, string] = ['Tiene el contenedor', 'Dice el `compose.yaml`'];
const UPDATED = 'cambiado con `docker update`';
const OPENED_BY_UPDATE =
  '`docker update` cambia unas pocas cosas en el mismo contenedor, sin recrearlo.';
const RECREATED = 'Contenedor nuevo: todo como dice el `compose.yaml`, también `restart`.';

/** A service's `mem_limit` and `restart` in a compose.yaml (unquoted). */
function serviceLimits(yaml: string, service: string): { memLimit: string; restart: string } {
  const block = new RegExp(`^ {2}${service}:\\n((?: {4}.*\\n|\\n)*)`, 'm').exec(yaml)?.[1] ?? '';
  const field = (name: string) =>
    new RegExp(`^ {4}${name}:\\s*"?([^"\\n]*)"?\\s*$`, 'm').exec(block)?.[1] ?? '';
  return { memLimit: field('mem_limit'), restart: field('restart') };
}

/** Bytes as `compose.yaml` writes them (`256m`), so both columns read the same way. */
function asMemLimit(bytes: number): string {
  if (bytes === 0) return '(sin límite)';
  return bytes % MIB === 0 ? `${bytes / MIB}m` : String(bytes);
}

/** The `-m`/`--memory` value of a `docker update`, in bytes. */
function updatedMemory(argv: string[]): number | undefined {
  const args = dockerCall(argv)?.args ?? [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    const value =
      a === '-m' || a === '--memory'
        ? args[i + 1]
        : a.startsWith('--memory=')
          ? a.slice('--memory='.length)
          : /^-m\d/.test(a)
            ? a.slice(2)
            : undefined;
    if (value !== undefined) return parseRam(value);
  }
  return undefined;
}

interface WorkerConfig {
  memory: number;
  restart: string;
  /** Rows changed by `docker update` while it lived. */
  updated: Set<'mem_limit' | 'restart'>;
}

/** The worker's configuration after the act's updates in `[from, to)` (it lived then). */
function replayUpdates(
  start: { memory: number; restart: string },
  ctx: LumenCtx,
  from: number,
  to: number,
): WorkerConfig {
  const out: WorkerConfig = { ...start, updated: new Set() };
  for (const u of workerUpdates(ctx)) {
    if (u.index < from || u.index >= to) continue;
    const e = ctx.events[u.index];
    if (u.restart !== undefined) {
      out.restart = u.restart;
      out.updated.add('restart');
    }
    const memory = e?.type === 'command.executed' ? updatedMemory(e.argv) : undefined;
    if (memory !== undefined) {
      out.memory = memory;
      out.updated.add('mem_limit');
    }
  }
  return out;
}

function act3Rows(
  container: { memory: number; restart: string; updated?: Set<string> },
  file: { memLimit: string; restart: string },
): MapEnvelopeRow[] {
  const memory = asMemLimit(container.memory);
  return [
    {
      name: 'mem_limit',
      left: memory,
      right: file.memLimit,
      differs: memory !== file.memLimit,
      ...(container.updated?.has('mem_limit') ? { stamp: UPDATED } : {}),
    },
    {
      name: 'restart',
      left: container.restart,
      right: file.restart,
      differs: container.restart !== file.restart,
      ...(container.updated?.has('restart') ? { stamp: UPDATED } : {}),
    },
  ];
}

/**
 * The worker's envelope in Act 3. It opens when `docker update` changes it (from M3.3, or
 * earlier), or in M3.4 when the user reads `compose.yaml` (or `compose config`) or the worker is
 * recreated; it folds when M3.4 closes. Until the file is read in M3.4, its column shows the
 * file the user knew (256m): the `mem_limit` row turns red when the change is seen.
 * `composeFile`: `/srv/lumen/compose.yaml` on the server's disk now.
 */
export function act3Envelope(
  world: DockerWorld,
  progress: MapProgress,
  composeFile: string,
): MapEnvelope | null {
  const starts = progress.starts ?? {};
  if (starts['M3.1'] === undefined) return null;
  const worker: Container | undefined = world.containers.find((c) => c.name === WORKER);
  const old = progress.initial.containers.find((c) => c.name === WORKER);
  if (!worker || !old) return null;
  const events = progress.events;
  const ctx: LumenCtx = {
    world,
    initial: progress.initial,
    events,
    missionEvents: [],
    answers: progress.answers,
    fired: progress.fired,
  };
  const m34 = starts['M3.4'];
  const createdAt = events.findIndex((e) => e.type === 'container.created' && e.id === worker.id);
  const recreated = worker.id !== old.id && createdAt !== -1;
  const updates = workerUpdates(ctx);
  const fileSeen =
    m34 !== undefined &&
    events.slice(m34).some((e) => {
      if (readsFile(e, COMPOSE_FILE)) return true;
      const l = look(e, world);
      return l !== null && l.kind === 'compose config' && l.event.exitCode === 0;
    });
  const recreatedInM34 = recreated && m34 !== undefined && createdAt >= m34;
  if (updates.length === 0 && !fileSeen && !recreatedInM34) return null;

  const known = serviceLimits(composeYaml, 'worker');
  const onDisk = serviceLimits(composeFile, 'worker');
  const file = fileSeen || recreatedInM34 ? onDisk : { ...onDisk, memLimit: known.memLimit };
  const since = recreated ? createdAt : 0;
  const current = {
    memory: worker.config.memoryLimit,
    restart: worker.config.restartPolicy.name,
    updated: replayUpdates({ memory: 0, restart: '' }, ctx, since, events.length).updated,
  };
  const closed = progress.completed.includes('M3.4');
  const updatedLater =
    closed && updates.some((u) => u.index >= (starts['M3.challenge'] ?? Infinity));
  const caption = closed
    ? undefined
    : recreatedInM34
      ? RECREATED
      : updates.length > 0
        ? OPENED_BY_UPDATE
        : undefined;
  const before = recreated
    ? replayUpdates(
        { memory: old.config.memoryLimit, restart: old.config.restartPolicy.name },
        ctx,
        0,
        createdAt,
      )
    : undefined;
  return {
    node: WORKER,
    title: ACT3_TITLE,
    columns: ACT3_COLUMNS,
    rows: act3Rows(current, file),
    ...(caption ? { caption } : {}),
    open: !closed || updatedLater,
    ...(before ? { ghost: { title: ACT3_GHOST, rows: act3Rows(before, onDisk) } } : {}),
  };
}
