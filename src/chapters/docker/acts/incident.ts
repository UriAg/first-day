/**
 * What Act 2's missions read from the act's history, by state and meaning (script: "Act 2
 * conventions (engine)"): which container a service had when a mission started, whether it was
 * restarted in place or recreated with the change, whether the user looked at its environment,
 * what a checkout answered and what a Terminal showed.
 */
import type { Ctx } from '../../../engine';
import { serviceContainer, type DockerWorld } from '../../../simulators/docker';
import { normalizePath } from '../../../simulators/shell';
import type { LumenEvent } from '../events';
import { composeCall, dockerCall, dockerCalls, rawWords } from './lines';
import {
  PROJECT,
  PROJECT_DIR,
  flag,
  look,
  names,
  resolveContainer,
  showsField,
  type Look,
} from './look';

export type LumenCtx = Ctx<DockerWorld, LumenEvent>;

export const API = 'lumen-api';
export const WEB = 'lumen-web';
export const WORKER = 'lumen-worker';
export const DB = 'lumen-db';
export const REDIS = 'lumen-redis';
export const MIGRATIONS = 'lumen-migrations';

const HOME = '/home/dev';

// --- Containers across the act -----------------------------------------------------------------

/** Index in `ctx.events` where the current mission's events start. */
export const missionStart = (ctx: LumenCtx): number => ctx.events.length - ctx.missionEvents.length;

/** The ID of the container named `name` after the act's first `upTo` events. */
export function idAt(ctx: LumenCtx, name: string, upTo: number): string | undefined {
  let id = ctx.initial.containers.find((c) => c.name === name)?.id;
  for (const e of ctx.events.slice(0, upTo)) {
    if (e.type === 'container.created' && e.name === name) id = e.id;
    else if (e.type === 'container.removed' && e.id === id) id = undefined;
  }
  return id;
}

/** The container a name had when the current mission started (its trigger). */
export const idAtMissionStart = (ctx: LumenCtx, name: string): string | undefined =>
  idAt(ctx, name, missionStart(ctx));

/**
 * The start at `index` is the restart policy's own (the daemon started the container again after
 * its process died), not the user's: it is followed by `container.restarted` with `policy`. For
 * the act's last event (a reaction looking at it) the next one is not there yet: a policy start
 * keeps `RestartCount` above 0, and every start by the user resets it.
 */
export function isPolicyStart(ctx: LumenCtx, index: number): boolean {
  const e = ctx.events[index];
  if (e?.type === 'container.restarted') return e.policy;
  if (e?.type !== 'container.started') return false;
  const next = ctx.events[index + 1];
  if (next !== undefined) {
    return next.type === 'container.restarted' && next.policy && next.id === e.id;
  }
  const now = ctx.world.containers.find((c) => c.id === e.id);
  return now !== undefined && now.state.restartCount > 0;
}

/**
 * A start of the container the name had when the mission started, by the user: same ID, started
 * again. Restarts by the restart policy do not count (script: Act 3 conventions, "Restarted by
 * policy").
 */
const restartAt = (ctx: LumenCtx, index: number, id: string | undefined): boolean => {
  const e = ctx.events[index];
  return (
    id !== undefined &&
    e !== undefined &&
    (e.type === 'container.restarted' || e.type === 'container.started') &&
    e.id === id &&
    !isPolicyStart(ctx, index)
  );
};

/**
 * Index (in `ctx.events`) of the first restart in place of `name` in this mission: `docker
 * restart`, `docker compose restart`, `stop` + `start`. The engine compares state, not commands.
 */
export function firstRestartInPlace(ctx: LumenCtx, name: string): number {
  const id = idAtMissionStart(ctx, name);
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    if (restartAt(ctx, i, id)) return i;
  }
  return -1;
}

export const restartedInPlace = (ctx: LumenCtx, name: string): boolean =>
  firstRestartInPlace(ctx, name) !== -1;

/**
 * This event (the act's last, as reactions see it) restarts in place the container `name` had
 * when the mission started.
 */
export const isRestartInPlace = (e: LumenEvent, ctx: LumenCtx, name: string): boolean =>
  ctx.events.at(-1) === e
    ? restartAt(ctx, ctx.events.length - 1, idAtMissionStart(ctx, name))
    : (e.type === 'container.restarted' || e.type === 'container.started') &&
      e.id === idAtMissionStart(ctx, name) &&
      !(e.type === 'container.restarted' && e.policy);

/**
 * "Recreated with the change": the service's container is running, carries project `lumen`'s
 * Compose labels for that service (a hand-made `docker run --name …` does not), is another one
 * than when the mission started, and has `key=value` (non-empty) in its environment.
 */
export const recreatedWithChange =
  (service: string, key: string, value: string) =>
  (ctx: LumenCtx): boolean => {
    const now = serviceContainer(ctx.world, PROJECT, service);
    return (
      value !== '' &&
      now !== undefined &&
      now.state.status === 'running' &&
      now.id !== idAtMissionStart(ctx, now.name) &&
      now.config.env.includes(`${key}=${value}`)
    );
  };

/** The container `name` is another one than when the mission started (recreated, or created). */
export const replacedInMission = (ctx: LumenCtx, name: string): boolean =>
  ctx.missionEvents.some((e) => e.type === 'container.created' && e.name === name);

export const isRunning = (world: DockerWorld, name: string): boolean =>
  world.containers.some((c) => c.name === name && c.state.status === 'running');

/** The value of a variable in a container's environment ('' if empty or missing). */
export function envOf(world: DockerWorld, name: string, key: string): string {
  const pair = world.containers
    .find((c) => c.name === name)
    ?.config.env.find((e) => e.startsWith(`${key}=`));
  return pair ? pair.slice(key.length + 1) : '';
}

/** The `docker …` command that produced the lifecycle event at `index` (the line's last one). */
export function commandBefore(ctx: LumenCtx, index: number): string[] | null {
  for (let i = index; i >= 0; i--) {
    const e = ctx.events[i];
    if (e?.type === 'command.executed') return e.argv;
    if (e?.type === 'shell.line') return null;
  }
  return null;
}

/** `docker compose up … --force-recreate` with no service names. */
export const forceRecreatesAll = (argv: string[] | null): boolean => {
  const call = argv ? composeCall(argv) : null;
  return (
    call !== null &&
    call.sub === 'up' &&
    call.args.includes('--force-recreate') &&
    call.services.length === 0
  );
};

// --- Checkouts ----------------------------------------------------------------------------------

/** A `POST /checkout` reached the API (from the Browser through nginx, or a `curl`). */
export const isCheckout = (e: LumenEvent, status?: number): boolean =>
  e.type === 'http.request' &&
  e.to === API &&
  e.path === '/checkout' &&
  (status === undefined || e.status === status);

/** A purchase from the Browser's «Comprar». */
export const isStorePurchase = (e: LumenEvent, status?: number): boolean =>
  e.type === 'store.checkout' && (status === undefined || e.status === status);

/**
 * The checkout at `index` came from a `curl` run with `docker exec` (the line's command), not
 * from the Browser (whose requests come with no command before them in their batch).
 */
export function fromServer(ctx: LumenCtx, index: number): boolean {
  for (let i = index - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (!e || e.type === 'http.request' || e.type === 'entity.discovered') continue;
    if (e.type !== 'command.executed') return false;
    const call = dockerCall(e.argv);
    return call?.sub === 'exec' && e.argv.includes('curl');
  }
  return false;
}

// --- Looking at a container's environment ------------------------------------------------------

/** `printenv`, `env`, or `echo $VAR` (also inside `sh -c '…'`). */
const ENV_COMMAND = /(^|[\s;'"])(printenv|env)(\s|$|['";])|echo\s+["']?\$/;

/** The command asks for one variable: `printenv VAR`, `echo $VAR`. */
const SINGLE_VARIABLE = /^(printenv\s+[A-Z_]+|echo\s+["']?\$\{?[A-Z_]+\}?["']?)$/;

const execOn = (l: Look, name: string): boolean =>
  (l.kind === 'exec' || (l.kind === 'compose exec' && l.project === PROJECT)) &&
  names(l, name) &&
  l.command.length > 0;

/** A look at the environment through `inspect`: the full JSON, `.Config.Env` or `json .Config`. */
const inspectShowsEnv = (l: Look, name: string): boolean =>
  l.kind === 'inspect' &&
  names(l, name) &&
  showsField(l, '.Config.Env', 'json .Config}}', '.Config}}');

/** The container of the `docker exec -it … sh` session a container line at `index` ran in. */
function sessionContainer(ctx: LumenCtx, index: number): string | undefined {
  for (let i = index - 1; i >= 0; i--) {
    const l = look(ctx.events[i] as LumenEvent, ctx.world);
    if (
      l &&
      (l.kind === 'exec' || l.kind === 'compose exec') &&
      (flag(l, 'interactive') || flag(l, 'tty'))
    )
      return l.containers[0];
  }
  return undefined;
}

export interface EnvLook {
  /** It asked for a single variable (prints a blank line whether it is empty or missing). */
  single: boolean;
}

/** The event at `index` looked at the environment of `name`, and how. */
export function envLookAt(ctx: LumenCtx, index: number, name: string): EnvLook | null {
  const e = ctx.events[index];
  if (!e) return null;
  if (e.type === 'shell.line' && e.place === 'container') {
    const line = e.line.trim();
    if (!ENV_COMMAND.test(line) || sessionContainer(ctx, index) !== name) return null;
    return { single: SINGLE_VARIABLE.test(line) };
  }
  const l = look(e, ctx.world);
  if (!l) return null;
  if (inspectShowsEnv(l, name) && l.event.exitCode === 0) return { single: false };
  if (execOn(l, name) && (l.event.exitCode === 0 || l.event.exitCode === 1)) {
    const command = l.command.join(' ');
    if (!ENV_COMMAND.test(command)) return null;
    const inner = l.command[0] === 'sh' && l.command[1] === '-c' ? (l.command[2] ?? '') : command;
    return { single: SINGLE_VARIABLE.test(inner.trim()) };
  }
  return null;
}

/** For reactions: the current event (the last one) looked at the environment of `name`. */
export const isEnvLook = (ctx: LumenCtx, name: string): boolean =>
  envLookAt(ctx, ctx.events.length - 1, name) !== null;

/** The environment looks at `name` in this mission. */
export function envLooksInMission(ctx: LumenCtx, name: string): EnvLook[] {
  const out: EnvLook[] = [];
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    const found = envLookAt(ctx, i, name);
    if (found) out.push(found);
  }
  return out;
}

/** A `docker exec` (any command) or a `docker inspect` showing the environment, on `name`. */
export function lookedInside(e: LumenEvent, ctx: LumenCtx, name: string): boolean {
  const l = look(e, ctx.world);
  if (!l) return false;
  if (inspectShowsEnv(l, name) && l.event.exitCode === 0) return true;
  if (!execOn(l, name)) return false;
  const running = l.containers.some(
    (c) => resolveContainer(ctx.world, c)?.state.status === 'running',
  );
  return running && (l.event.exitCode === 0 || l.event.exitCode === 1);
}

// --- Reading the project's files ---------------------------------------------------------------

/**
 * The line read that file of the server with `cat`, `grep`, `head` or `tail`, by any path
 * (also with a one-shot `ssh prod-01 cat …` from the notebook).
 */
export function readsFile(e: LumenEvent, path: string): boolean {
  if (e.type !== 'shell.line' || (e.exitCode !== 0 && e.exitCode !== 1)) return false;
  if (e.place === 'container') return false;
  const remote = e.place === 'notebook';
  if (remote && !e.line.trim().startsWith('ssh ')) return false;
  // The line's cwd is where it started: a `cd` earlier on the line (`cd /srv/lumen; cat .env`)
  // moves the commands after it.
  let cwd = remote ? HOME : e.cwd;
  return rawWords(e.line).some((words) => {
    if (words[0] === 'cd') {
      const to = words[1];
      if (to !== '-') cwd = to === undefined ? HOME : normalizePath(to, cwd, HOME);
      return false;
    }
    return (
      ['cat', 'grep', 'head', 'tail'].includes(words[0] ?? '') &&
      words.slice(1).some((a) => !a.startsWith('-') && normalizePath(a, cwd, HOME) === path)
    );
  });
}

export const COMPOSE_FILE = `${PROJECT_DIR}/compose.yaml`;
export const ENV_FILE = `${PROJECT_DIR}/.env`;

// --- What a Terminal showed --------------------------------------------------------------------

const LOGS_VALUE_FLAGS = new Set(['--tail', '-n', '--since', '--until']);

/** A `docker logs` call on the container `name` (by name, ID or ID prefix). */
export function logsOf(words: string[], world: DockerWorld, name: string): boolean {
  const call = dockerCall(words);
  if (call?.sub !== 'logs') return false;
  const operands: string[] = [];
  for (let i = 0; i < call.args.length; i++) {
    const a = call.args[i] ?? '';
    if (LOGS_VALUE_FLAGS.has(a)) i++;
    else if (!a.startsWith('-')) operands.push(a);
  }
  return operands[0] !== undefined && resolveContainer(world, operands[0])?.name === name;
}

/** A `docker compose logs` that includes the service (named, or all of them). */
export const composeLogsOf = (words: string[], service: string): boolean => {
  const call = composeCall(words);
  return call?.sub === 'logs' && (call.services.length === 0 || call.services.includes(service));
};

/** All the text of a `terminal.output` event, or '' for any other event. */
export const shown = (e: LumenEvent): string =>
  e.type === 'terminal.output' ? e.chunks.map((c) => c.text).join('') : '';

/** The API's error line, as the logs hold it (the message is a single colored span). */
export const CHECKOUT_ERROR = 'PAYMENT_API_KEY is not set';

/**
 * The Terminal showed one of the API's `CheckoutService` error lines, from its logs: a `docker
 * logs lumen-api` or `docker compose logs [api]` on that line, or a follow stream.
 */
export function showedApiError(e: LumenEvent, ctx: LumenCtx): boolean {
  if (e.type !== 'terminal.output' || !shown(e).includes(CHECKOUT_ERROR)) return false;
  if (e.line === null) return true;
  return dockerCalls(e.line).some((w) => logsOf(w, ctx.world, API) || composeLogsOf(w, 'api'));
}

/** `isLook` wrapper kept here so the act reads in one place. */
export { isLook, looked } from './look';
