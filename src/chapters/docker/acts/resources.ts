/**
 * What Act 3's missions read, by state and by what the Terminal showed (script: "Act 3
 * conventions (engine)"): the worker's loop and whether it was cut, whether the change was
 * applied, the values a command printed (`RestartCount`, `OOMKilled`, `llen`, `stats` rows) and
 * the standalone containers of M3.5.
 */
import type { Container, DockerWorld } from '../../../simulators/docker';
import type { LumenEvent } from '../events';
import {
  COMPOSE_FILE,
  WORKER,
  commandBefore,
  composeLogsOf,
  idAt,
  logsOf,
  readsFile,
  shown,
  type LumenCtx,
} from './incident';
import { asMap } from '../../../simulators/docker';
import { composeNow, envNow, opensInEditor, resolvedServices, sizeOf } from './edits';
import { composeCall, dockerCall, dockerCalls } from './lines';
import { PROJECT, flagValue, listingShows, look, names, showsField, type Look } from './look';

/** The worker's limit in the act's snapshot (256 MiB). */
export const MEMORY_BEFORE = 268_435_456;
/** The batch's peak (402 MiB): with this limit or less, the kernel kills the worker. */
const BATCH_NEEDS = 402 * 1024 * 1024;
/** A run this long with a raised limit means the batch fits: the loop stopped on its own. */
const SURVIVED = 10_000;

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;

/** Text without its colors. */
export const plain = (text: string): string => text.replace(ANSI, '');

/** What a `terminal.output` showed, without colors. */
export const printed = (e: LumenEvent): string => shown(e).replace(ANSI, '');

export const workerOf = (world: DockerWorld): Container | undefined =>
  world.containers.find((c) => c.name === WORKER);

// --- The loop ----------------------------------------------------------------------------------

/** The worker's memory limit in the files now, in bytes; 0: none; null: Compose cannot read them. */
export function workerFileLimit(ctx: LumenCtx): number | null {
  const key = `${composeNow(ctx) ?? ''}\0${JSON.stringify(envNow(ctx))}`;
  let limit = limitCache.get(key);
  if (limit === undefined) {
    const config = resolvedServices(ctx).find((s) => s.name === 'worker')?.config;
    const deployed = asMap(asMap(asMap(config?.deploy).resources).limits).memory;
    const asked = deployed ?? config?.mem_limit;
    // A size Compose cannot read (`512mm`) is no limit of the file's: it refuses the file.
    limit = !config ? null : asked === undefined || asked === null ? 0 : (sizeOf(asked) ?? null);
    if (limitCache.size > 64) limitCache.clear();
    limitCache.set(key, limit);
  }
  return limit;
}
const limitCache = new Map<string, number | null>();

/** The files give the worker a limit the batch fits in (more than 402 MiB). */
export const fileLimitFits = (ctx: LumenCtx): boolean => (workerFileLimit(ctx) ?? 0) > BATCH_NEEDS;

/** The worker is another container than the act's first one. */
export const replacedWorker = (ctx: LumenCtx): boolean => {
  const w = workerOf(ctx.world);
  return w !== undefined && w.id !== workerOf(ctx.initial)?.id;
};

export type LoopCut = 'removed' | 'stopped' | 'policy' | 'memory' | 'file';

/**
 * "Loop cut" (conventions): Docker will not restart the worker again. Its policy is `no` (a
 * restart already scheduled does not undo it), or the user stopped it and it is not running, or
 * it was removed, or it ran 10 s in a row with a raised limit: by `docker update` (`memory`) or
 * recreated from the edited `compose.yaml` (`file`). Null while it still loops. The first cause
 * that holds, in this order: removed, stopped, policy, file, memory.
 */
export function loopCut(ctx: LumenCtx): LoopCut | null {
  const w = workerOf(ctx.world);
  if (!w) return 'removed';
  const alive = w.state.status === 'running' || w.state.status === 'restarting';
  if (w.state.manuallyStopped && !alive) return 'stopped';
  if (w.config.restartPolicy.name === 'no') return 'policy';
  // 0: no limit at all, as if it were raised.
  const raised = w.config.memoryLimit === 0 || w.config.memoryLimit > MEMORY_BEFORE;
  if (raised && w.state.status === 'running' && ctx.world.now - w.state.startedAt >= SURVIVED)
    return replacedWorker(ctx) && w.config.memoryLimit === workerFileLimit(ctx) ? 'file' : 'memory';
  return null;
}

/** The worker still dies and comes back (its policy restarts it). */
export const loops = (ctx: LumenCtx): boolean => loopCut(ctx) === null;

/**
 * "Worker applied" (conventions): running (not restarting), Compose's labels of project `lumen`
 * and service `worker`, another container than at the act's start, and the memory limit the file
 * has now, which the batch fits in.
 */
export function workerApplied(ctx: LumenCtx): boolean {
  const w = workerOf(ctx.world);
  return (
    w !== undefined &&
    w.state.status === 'running' &&
    w.config.labels['com.docker.compose.project'] === PROJECT &&
    w.config.labels['com.docker.compose.service'] === 'worker' &&
    replacedWorker(ctx) &&
    fileLimitFits(ctx) &&
    w.config.memoryLimit === workerFileLimit(ctx)
  );
}

/** Index in `ctx.events` where the current worker was created (-1: it is the snapshot's). */
export function createdAt(ctx: LumenCtx, id: string | undefined): number {
  if (id === undefined) return -1;
  return ctx.events.findIndex((e) => e.type === 'container.created' && e.id === id);
}

// --- Lines and what they showed -----------------------------------------------------------------

/** The looks (docker commands read by meaning) of the line whose output is at `index`. */
export function lineLooks(ctx: LumenCtx, index: number): Look[] {
  const out: Look[] = [];
  for (let i = index - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (!e || e.type === 'shell.line' || e.type === 'terminal.output') break;
    const l = look(e, ctx.world);
    if (l) out.unshift(l);
  }
  return out;
}

/** Each `terminal.output` of the act (or from `from` on), with its index. */
function* outputs(ctx: LumenCtx, from = 0) {
  for (let i = from; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type === 'terminal.output') yield { e, i };
  }
}

/**
 * The value a `-f` template printed for the action that names `field`, matching the output line
 * against the template (`{{.State.OOMKilled}} {{.State.ExitCode}}` → `true 137`).
 */
function templateValue(format: string, field: string, line: string): string | undefined {
  const actions = [...format.matchAll(/\{\{.*?\}\}/g)].map((m) => m[0]);
  const at = actions.findIndex((a) => a.includes(field));
  if (at === -1) return undefined;
  const literals = format.split(/\{\{.*?\}\}/);
  const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\n/g, '\n');
  const pattern = new RegExp(`^${literals.map(escape).join('(.*?)')}$`, 's');
  return pattern.exec(line)?.[at + 1];
}

/**
 * A field of the worker's `inspect`, as the output of the line at `index` printed it: from the
 * JSON (`"OOMKilled": true`, full or `{{json .State}}`) or from a `-f` template.
 */
function inspectedValue(
  ctx: LumenCtx,
  index: number,
  field: 'OOMKilled' | 'ExitCode' | 'RestartCount' | 'Restarting' | 'Status',
  path: string,
): string | undefined {
  const e = ctx.events[index];
  if (!e) return undefined;
  const text = printed(e);
  for (const l of lineLooks(ctx, index)) {
    if (l.kind !== 'inspect' || !names(l, WORKER) || l.event.exitCode !== 0) continue;
    const json = new RegExp(`"${field}":\\s*(true|false|\\d+)`).exec(text);
    if (json && showsField(l, path)) return json[1];
    const format = flagValue(l, 'format');
    if (format === undefined) continue;
    const lines = text.split('\n').filter((t) => t !== '');
    const row = lines[Math.max(0, l.containers.indexOf(WORKER))] ?? '';
    const value = templateValue(format, path, row);
    if (value !== undefined) return value.trim();
  }
  return undefined;
}

/** The output at `index` showed the worker's `OOMKilled` with that value. */
export const showedOom = (ctx: LumenCtx, index: number, value: boolean): boolean =>
  inspectedValue(ctx, index, 'OOMKilled', '.State.OOMKilled') === String(value);

/** The worker's `OOMKilled` was printed as `true` at some point in the act. */
export function sawOomTrue(ctx: LumenCtx): boolean {
  for (const { i } of outputs(ctx)) if (showedOom(ctx, i, true)) return true;
  return false;
}

/** A listing (`docker ps`, `compose ps`) at `index` printed the worker's row. */
function listedWorker(ctx: LumenCtx, index: number, ...fields: string[]): string | undefined {
  const e = ctx.events[index];
  if (!e) return undefined;
  if (!lineLooks(ctx, index).some((l) => l.event.exitCode === 0 && listingShows(l, ...fields)))
    return undefined;
  return printed(e)
    .split('\n')
    .find((row) => row.includes(WORKER));
}

/** The output at `index` showed the worker `Restarting`: in a listing, or in its `State`. */
export const showedRestarting = (ctx: LumenCtx, index: number): boolean =>
  /restarting/i.test(listedWorker(ctx, index, '.Status', '.State') ?? '') ||
  inspectedValue(ctx, index, 'Restarting', '.State.Restarting') === 'true' ||
  inspectedValue(ctx, index, 'Status', '.State.Status') === 'restarting';

/** The worker's `RestartCount` was printed at some point in the act. */
export function sawRestartCount(ctx: LumenCtx): boolean {
  for (const { i } of outputs(ctx))
    if (inspectedValue(ctx, i, 'RestartCount', '.RestartCount') !== undefined) return true;
  return false;
}

/** A 137 seen for the worker: `Restarting (137)`/`Exited (137)` in a listing, or its `ExitCode`. */
export function saw137(ctx: LumenCtx): boolean {
  for (const { i } of outputs(ctx)) {
    if (listedWorker(ctx, i, '.Status', '.State')?.includes('(137)')) return true;
    if (inspectedValue(ctx, i, 'ExitCode', '.State.ExitCode') === '137') return true;
  }
  return false;
}

/** The worker's memory limit read: `HostConfig.Memory`, or `mem_limit` in the file or `config`. */
export function readMemoryLimit(ctx: LumenCtx): boolean {
  return ctx.events.some((e) => {
    if (readsFile(e, COMPOSE_FILE)) return true;
    if (
      e.type === 'shell.line' &&
      e.place === 'server' &&
      opensInEditor(e.line, e.cwd, COMPOSE_FILE)
    )
      return true;
    const l = look(e, ctx.world);
    if (!l || l.event.exitCode !== 0) return false;
    if (l.kind === 'compose config' && l.project === PROJECT) return true;
    return (
      l.kind === 'inspect' &&
      names(l, WORKER) &&
      showsField(l, '.HostConfig.Memory', 'json .HostConfig}}', '.HostConfig}}')
    );
  });
}

/** The output is the worker's logs (a `docker logs`, `compose logs worker`, or a follow stream). */
function isWorkerLogs(ctx: LumenCtx, index: number): boolean {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output') return false;
  if (e.line === null) return true;
  return dockerCalls(e.line).some(
    (w) => logsOf(w, ctx.world, WORKER) || composeLogsOf(w, 'worker'),
  );
}

/** The worker's logs were on screen, after `from`. */
export function sawWorkerLogs(ctx: LumenCtx, from: number): boolean {
  for (const { i } of outputs(ctx, from)) if (isWorkerLogs(ctx, i)) return true;
  return false;
}

/** A read of the worker's logs in the act showed a run cut with no error (the batch, then a start). */
export function sawCutRun(ctx: LumenCtx): boolean {
  for (const { e, i } of outputs(ctx)) {
    if (!isWorkerLogs(ctx, i)) continue;
    const text = printed(e);
    const batch = text.indexOf('Processing invoice batch');
    if (batch !== -1 && text.indexOf('Starting Nest application', batch) !== -1) return true;
  }
  return false;
}

/**
 * The worker's logs, after `from`, showed a confirmation email going out after the batch (the
 * snapshot's log also has the ones of the day before).
 */
export function sawEmailsSent(ctx: LumenCtx, from: number): boolean {
  for (const { e, i } of outputs(ctx, from)) {
    if (!isWorkerLogs(ctx, i)) continue;
    const text = printed(e);
    if (/Sent \d+ order confirmation email/.test(text.slice(text.lastIndexOf('[InvoiceJob]') + 1)))
      return true;
  }
  return false;
}

/** The worker's logs, after `from`, showed the invoice batch finished (`Invoice batch done`). */
export function sawBatchDone(ctx: LumenCtx, from: number): boolean {
  for (const { e, i } of outputs(ctx, from)) {
    if (isWorkerLogs(ctx, i) && printed(e).includes('Invoice batch done')) return true;
  }
  return false;
}

/** The output at `index` showed the worker's `RestartCount` with that value. */
export const showedRestartCount = (ctx: LumenCtx, index: number, value: number): boolean =>
  inspectedValue(ctx, index, 'RestartCount', '.RestartCount') === String(value);

// --- Redis ---------------------------------------------------------------------------------------

/** The line asks Redis for the email queue's length (or its keys), however it reached Redis. */
const asksQueue = (line: string): boolean =>
  /redis-cli/.test(line) && /\b(llen\s+queue:emails|keys)\b/i.test(line);

/** `llen queue:emails` printed this value at `index` (bare or `(integer) N`). */
export function llenAt(ctx: LumenCtx, index: number): number | undefined {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output' || e.line === null) return undefined;
  if (!/redis-cli/.test(e.line) || !/llen\s+queue:emails/i.test(e.line)) return undefined;
  const value = /^(?:\(integer\) )?(\d+)\s*$/m.exec(printed(e));
  return value ? Number(value[1]) : undefined;
}

/** The user looked at the email queue (`llen queue:emails` or `keys`) in the act. */
export const lookedAtQueue = (ctx: LumenCtx): boolean =>
  ctx.events.some((e) => e.type === 'terminal.output' && e.line !== null && asksQueue(e.line));

// --- docker stats --------------------------------------------------------------------------------

export interface StatsLine {
  name: string;
  memory: number;
  limit: number;
  percent: number;
}

const UNITS: Record<string, number> = {
  B: 1,
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
  TiB: 1024 ** 4,
  kB: 1e3,
  MB: 1e6,
  GB: 1e9,
};

/** `64.1MiB` → bytes. */
export function parseSize(text: string): number {
  const m = /^([\d.]+)\s*([A-Za-z]+)$/.exec(text.trim());
  if (!m) return Number.NaN;
  return Number(m[1]) * (UNITS[m[2] ?? ''] ?? Number.NaN);
}

/** The rows of a `docker stats --no-stream` table. */
export function statsLines(text: string): StatsLine[] {
  const rows = text.split('\n');
  const header = rows.findIndex((r) => r.startsWith('CONTAINER ID'));
  if (header === -1) return [];
  return rows.slice(header + 1).flatMap((row) => {
    const cells = row.trim().split(/\s{2,}/);
    const [, name, , usage, percent] = cells;
    const [memory = '', limit = ''] = (usage ?? '').split(' / ');
    if (!name) return [];
    return [
      {
        name,
        memory: parseSize(memory),
        limit: parseSize(limit),
        percent: Number.parseFloat(percent ?? ''),
      },
    ];
  });
}

/** The line ran `docker stats --no-stream`. */
const ranStats = (line: string): boolean =>
  dockerCalls(line).some((w) => dockerCall(w)?.sub === 'stats' && w.includes('--no-stream'));

/** The last `stats` table from `from` on whose rows satisfy `accept`, with its index. */
export function lastStats(
  ctx: LumenCtx,
  from: number,
  accept: (rows: StatsLine[]) => boolean,
): { rows: StatsLine[]; index: number } | undefined {
  let found: { rows: StatsLine[]; index: number } | undefined;
  for (const { e, i } of outputs(ctx, from)) {
    if (e.type !== 'terminal.output' || e.line === null || !ranStats(e.line)) continue;
    const rows = statsLines(printed(e));
    if (rows.length && accept(rows)) found = { rows, index: i };
  }
  return found;
}

/** For reactions: the current event is a `stats` table. */
export const statsNow = (e: LumenEvent): StatsLine[] =>
  e.type === 'terminal.output' && e.line !== null && ranStats(e.line) ? statsLines(printed(e)) : [];

// --- Standalone containers (M3.5) ----------------------------------------------------------------

/** IDs of the containers created with `docker run` (or `docker create`) in the act. */
export function runContainers(ctx: LumenCtx): string[] {
  const ids: string[] = [];
  ctx.events.forEach((e, i) => {
    if (e.type !== 'container.created') return;
    const argv = commandBefore(ctx, i);
    const sub = argv ? dockerCall(argv)?.sub : undefined;
    if (sub === 'run' || sub === 'create') ids.push(e.id);
  });
  return ids;
}

/** The containers created with `docker run` in the act that still exist, in any state. */
export const leftovers = (ctx: LumenCtx): Container[] => {
  const ids = runContainers(ctx);
  return ctx.world.containers.filter((c) => ids.includes(c.id));
};

/** A `port.bind.failed` on host port 80 in this mission. */
export const port80Failed = (ctx: LumenCtx): boolean =>
  ctx.missionEvents.some((e) => e.type === 'port.bind.failed' && e.port === 80);

const repo = (ref: string) => ref.replace(/@.*$/, '').replace(/:[^/:]*$/, '');

/** A page the Browser loaded (200) from a `docker run` container of the act, of that repository. */
export function pageFrom(ctx: LumenCtx, accept: (repository: string) => boolean): boolean {
  const ids = runContainers(ctx);
  return ctx.events.some(
    (e) =>
      e.type === 'browser.visit' &&
      e.outcome === 'page' &&
      e.status === 200 &&
      e.served !== undefined &&
      e.served.standalone &&
      ids.includes(e.served.id) &&
      accept(repo(e.served.image)),
  );
}

/** Validation (1) of M3.5: the Browser loaded an `nginx` page from a `docker run` container. */
export const sawNginxPage = (ctx: LumenCtx): boolean => pageFrom(ctx, (r) => r === 'nginx');

/** The repository of an image reference: `nginx:1.27` → `nginx`. */
export const repositoryOf = repo;

// --- Commands on the worker ----------------------------------------------------------------------

/**
 * `docker <sub>` naming the worker (by name, or by the ID it had then): the command at `index`
 * (default: the act's last event).
 */
export function namesWorker(
  ctx: LumenCtx,
  argv: string[],
  subs: string[],
  index = ctx.events.length - 1,
): boolean {
  const call = dockerCall(argv);
  if (!call || call.group !== '' || !subs.includes(call.sub)) return false;
  const id = idAt(ctx, WORKER, index + 1);
  return call.operands.some(
    (ref) =>
      ref === WORKER ||
      ref === `/${WORKER}` ||
      (id !== undefined && /^[0-9a-f]+$/.test(ref) && id.startsWith(ref)),
  );
}

/** `docker compose <sub> [worker]` (no services counts as every service when `all`). */
export function composeOnWorker(argv: string[], subs: string[], all = false): boolean {
  const call = composeCall(argv);
  return (
    call !== null &&
    subs.includes(call.sub) &&
    (call.services.includes('worker') || (all && call.services.length === 0))
  );
}

/** The `docker update` flags of a call: `--restart` value and whether it changes memory. */
export function updateOf(argv: string[]): { restart?: string; memory: boolean } | null {
  const call = dockerCall(argv);
  if (!call || call.group !== '' || call.sub !== 'update') return null;
  let restart: string | undefined;
  let memory = false;
  const args = call.args;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (a === '--restart') restart = args[++i];
    else if (a.startsWith('--restart=')) restart = a.slice('--restart='.length);
    else if (/^(-m|--memory|--memory-swap)(=.*)?$/.test(a) || /^-m\d/.test(a)) memory = true;
  }
  return { ...(restart !== undefined ? { restart } : {}), memory };
}

/** Successful `docker update`s of the worker in the act, with their index. */
export function workerUpdates(
  ctx: LumenCtx,
): { index: number; restart?: string; memory: boolean }[] {
  const out: { index: number; restart?: string; memory: boolean }[] = [];
  ctx.events.forEach((e, index) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return;
    const update = updateOf(e.argv);
    if (update && namesWorker(ctx, e.argv, ['update'], index)) out.push({ index, ...update });
  });
  return out;
}
