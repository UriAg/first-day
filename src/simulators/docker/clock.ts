/**
 * Simulated time passing on the server: apps write their periodic logs (`onTick`), jobs end when
 * their app said they would, the kernel kills a process that reaches its memory ceiling, the
 * restart manager starts again the containers it scheduled, and the daemon runs each container's
 * healthcheck on its interval. The interval is split at those moments, so an app that ticks sees
 * the world as it is then.
 *
 * Everything that happens by itself is an instant computed from the world (no per-millisecond
 * steps): a whole night of a container dying in a loop costs a few operations per run.
 */
import { bindContext } from './context';
import { exitContainer, scheduledRestart } from './daemon';
import { freeBytes } from './disk';
import { httpRequest } from './exec';
import { globalOomInstant, nextGlobalOom } from './hostmem';
import { globalVictim, recordOom } from './kernel';
import { growLog } from './logs';
import { nextOom } from './memory';
import { diskWaitStarted, nextDiskRetry, retryDisk, serverOf } from './mysql';
import { steadyOom } from './usage';
import type { Behaviors, Container, DockerWorld, SimEvent } from './types';

const NANOS_PER_MS = 1e6;

/** Time of the next healthcheck probe after `after` (the first one, one interval after start). */
function nextProbe(c: Container, after: number): number | undefined {
  const hc = c.config.healthcheck;
  if (!hc || c.state.status !== 'running' || c.state.health === undefined) return undefined;
  const interval = hc.interval / NANOS_PER_MS || 30_000;
  const k = Math.floor((after - c.state.startedAt) / interval) + 1;
  return c.state.startedAt + Math.max(1, k) * interval;
}

/** The next moment in (from, to] when something happens by itself. */
function nextEvent(
  world: DockerWorld,
  behaviors: Behaviors,
  from: number,
  to: number,
): number | undefined {
  let next: number | undefined;
  const consider = (t: number | undefined) => {
    if (t !== undefined && t > from && t <= to && (next === undefined || t < next)) next = t;
  };
  for (const c of world.containers) {
    if (c.state.status === 'restarting') {
      // A restart already due (a snapshot taken at that instant) happens at once.
      consider(Math.max(c.state.restartAt ?? to + 1, from + 1));
      continue;
    }
    if (c.state.status !== 'running') continue;
    consider(c.process?.exit?.at);
    consider(nextOom(world, c, from));
    consider(steadyOom(world, behaviors, c, from));
    consider(nextProbe(c, from));
  }
  // The whole server running out of memory (a host with a RAM model).
  if (world.host?.ram) consider(nextGlobalOom(world, behaviors, from, next ?? to));
  // A MySQL server waiting for disk checks again every minute.
  for (const data of Object.values(world.mysql ?? {})) consider(nextDiskRetry(data, from));
  return next;
}

/** `curl` URL of a healthcheck test (`CMD curl -f http://localhost:3000/health`). */
function probeUrl(test: string[]): { host: string; port: number; path: string } | undefined {
  const words = test[0] === 'CMD-SHELL' ? (test[1] ?? '').split(/\s+/) : test.slice(1);
  if (!words.some((w) => w === 'curl' || w.endsWith('/curl'))) return undefined;
  const url = words.find((w) => /^(https?:\/\/)?[\w.-]+(:\d+)?\//.test(w) && !w.startsWith('-'));
  const match = url ? /^(?:https?:\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/.exec(url) : null;
  if (!match) return undefined;
  return { host: match[1] ?? 'localhost', port: Number(match[2] ?? 80), path: match[3] ?? '/' };
}

/** curl's progress meter without a terminal, as the probe's output keeps it (act4-29). */
const CURL_METER =
  '  % Total    % Received % Xferd  Average Speed  Time    Time    Time   Current\n' +
  '                                 Dload  Upload  Total   Spent   Left   Speed\n';

/** The meter line of a request that got nothing. */
const NOTHING = '\r  0      0   0      0   0      0      0      0                              0\n';

interface ProbeResult {
  ok: boolean;
  exitCode: number;
  output: string;
}

/** One probe. Default: the healthcheck's `curl` answered below 400 (what `curl -f` checks). */
function probe(world: DockerWorld, behaviors: Behaviors, c: Container): ProbeResult {
  const behavior = c.behavior ? behaviors[c.behavior] : undefined;
  if (behavior?.onHealthcheck) {
    // A probe only reads: whatever the app would change is dropped.
    const ok = behavior.onHealthcheck(bindContext({ world }, behaviors, c, () => world.now).ctx);
    return { ok, exitCode: ok ? 0 : 1, output: '' };
  }
  const url = probeUrl(c.config.healthcheck?.test ?? []);
  // A test the simulator cannot run is taken as passing (see simplifications.md).
  if (!url) return { ok: true, exitCode: 0, output: '' };
  const result = httpRequest(world, behaviors, c, url.host, url.port, {
    method: 'GET',
    path: url.path,
  });
  const response = result.response;
  if (response === null) {
    const error = `curl: (7) Failed to connect to ${url.host}:${url.port} after 0 ms: Could not connect to server\n`;
    return { ok: false, exitCode: 7, output: CURL_METER + NOTHING + error };
  }
  if (response.status >= 400) {
    const error = `curl: (22) The requested URL returned error: ${response.status}\n`;
    return { ok: false, exitCode: 22, output: CURL_METER + NOTHING + error };
  }
  // TODO(reference): a passing probe's output (meter at 100% and the body).
  const size = String(response.body.length).padStart(6);
  const meter = `\r100 ${size} 100 ${size}   0      0      0      0                              0\n`;
  return { ok: true, exitCode: 0, output: CURL_METER + meter + response.body };
}

/** Docker keeps the last five probes in `State.Health.Log`. */
const HEALTH_LOG_SIZE = 5;

/**
 * Applies what happens at `time`: scheduled restarts, processes that end (their own exit or the
 * kernel's OOM kill) and healthcheck probes.
 */
function happenAt(
  world: DockerWorld,
  behaviors: Behaviors,
  time: number,
  events: SimEvent[],
): DockerWorld {
  let current = world;
  const apply = (applied: { world: DockerWorld; events: SimEvent[] }) => {
    current = applied.world;
    events.push(...applied.events);
  };
  for (const [key, data] of Object.entries(world.mysql ?? {})) {
    if (!data.diskWait || nextDiskRetry(data, time - 1) !== time) continue;
    const server = serverOf(current, key);
    const retried = retryDisk(current, key, time);
    current = retried.world;
    if (retried.resumed && server) {
      events.push({ type: 'mysql.disk-wait', container: server.name, state: 'resumed' });
    }
  }
  if (current.host?.ram && nextGlobalOom(current, behaviors, time - 1, time) === time) {
    // Reclaim failed: the global OOM killer kills the biggest process of the whole server.
    const victim = globalVictim(current, behaviors);
    if (victim) {
      // The kernel stamps its lines at the instant reclaim failed, to the microsecond.
      const us = Math.floor(globalOomInstant(current, behaviors, time) * 1000);
      current = recordOom(current, behaviors, victim, 'server', time, us);
      apply(exitContainer(current, victim.id, 137, true, 'server'));
    }
  }
  for (const c of world.containers) {
    const live = current.containers.find((x) => x.id === c.id);
    if (!live) continue;
    if (live.state.status === 'restarting') {
      if ((live.state.restartAt ?? Infinity) <= time) {
        apply(scheduledRestart(current, behaviors, live.id));
      }
      continue;
    }
    if (live.state.status !== 'running') continue;
    if (
      nextOom(current, live, time - 1) === time ||
      steadyOom(current, behaviors, live, time - 1) === time
    ) {
      // SIGKILL from the kernel: 128 + 9.
      current = recordOom(current, behaviors, live, 'limit', time);
      apply(exitContainer(current, live.id, 137, true, 'limit'));
      continue;
    }
    if (live.process?.exit?.at === time) {
      apply(exitContainer(current, live.id, live.process.exit.code));
      continue;
    }
    if (nextProbe(live, time - 1) === time) {
      const result = probe(current, behaviors, live);
      const ok = result.ok;
      const retries = live.config.healthcheck?.retries || 3;
      const streak = ok ? 0 : (live.state.failingStreak ?? 0) + 1;
      const health = ok ? 'healthy' : streak >= retries ? 'unhealthy' : live.state.health;
      const entry = {
        start: time,
        end: time + 65,
        exitCode: result.exitCode,
        output: result.output,
      };
      const healthLog = [...(live.state.healthLog ?? []), entry].slice(-HEALTH_LOG_SIZE);
      current = {
        ...current,
        containers: current.containers.map((x) =>
          x.id === live.id
            ? {
                ...x,
                state: {
                  ...x.state,
                  failingStreak: streak,
                  healthLog,
                  ...(health ? { health } : {}),
                },
              }
            : x,
        ),
      };
    }
  }
  return current;
}

/** Apps' periodic work from `world.now` to `to`. */
function tick(world: DockerWorld, behaviors: Behaviors, to: number): DockerWorld {
  const from = world.now;
  const cell = { world: { ...world, now: to } };
  for (const id of cell.world.containers.map((c) => c.id)) {
    const container = cell.world.containers.find((c) => c.id === id);
    const behavior = container?.behavior ? behaviors[container.behavior] : undefined;
    if (!container || !behavior?.onTick || container.state.status !== 'running') continue;
    // The apps' own traffic (the store's customers) is not reported as events.
    const bound = bindContext(cell, behaviors, container, () => to);
    behavior.onTick(bound.ctx, from, to);
    bound.flush();
  }
  return writeLogStreams(cell.world, behaviors, from, to);
}

/**
 * What apps print besides their lines (`AppBehavior.logRate`) goes to their `json-file` logs, as
 * far as the disk has room: past that, the daemon cannot write and the output is lost.
 */
function writeLogStreams(
  world: DockerWorld,
  behaviors: Behaviors,
  from: number,
  to: number,
): DockerWorld {
  if (!world.host?.disk || to <= from) return world;
  let current = world;
  let free: number | undefined;
  for (const c of world.containers) {
    const behavior = c.behavior ? behaviors[c.behavior] : undefined;
    if (!behavior?.logRate || c.state.status !== 'running') continue;
    const rate = behavior.logRate(bindContext({ world: current }, behaviors, c, () => to).ctx);
    if (rate <= 0) continue;
    // Whole bytes, without drift: what was written by `to` minus what was written by `from`.
    const since = c.state.startedAt;
    const wanted =
      Math.floor(((to - since) * rate) / 1000) - Math.floor(((from - since) * rate) / 1000);
    free ??= freeBytes(current);
    const bytes = Math.min(wanted, free);
    if (bytes <= 0) continue;
    free -= bytes;
    const live = current.containers.find((x) => x.id === c.id) ?? c;
    const grown = growLog(live, bytes, from, from + Math.ceil((bytes / wanted) * (to - from)));
    current = {
      ...current,
      containers: current.containers.map((x) =>
        x.id === c.id
          ? {
              ...x,
              logFile: grown.files,
              ...(grown.cutoff !== undefined
                ? { logs: x.logs.filter((l) => l.time >= (grown.cutoff ?? 0)) }
                : {}),
            }
          : x,
      ),
    };
  }
  return current;
}

/** Advances simulated time by `ms`, with what happened by itself on the way. */
export function advanceWorldEvents(
  world: DockerWorld,
  behaviors: Behaviors,
  ms: number,
): { world: DockerWorld; events: SimEvent[] } {
  const events: SimEvent[] = [];
  if (ms <= 0) return { world, events };
  const target = world.now + ms;
  let current = world;
  for (;;) {
    let next = nextEvent(current, behaviors, current.now, target) ?? target;
    let ticked = tick(current, behaviors, next);
    // What an app did on its tick (a batch it took, with its memory plan) may bring something
    // sooner: tick again, only up to then. The tick is pure, so the shorter one is consistent.
    for (;;) {
      const sooner = nextEvent(ticked, behaviors, current.now, next);
      if (sooner === undefined || sooner >= next) break;
      next = sooner;
      ticked = tick(current, behaviors, next);
    }
    events.push(...diskWaitStarted(current, ticked));
    current = happenAt(ticked, behaviors, next, events);
    if (next === target) return { world: current, events };
  }
}

/** Advances simulated time by `ms`. */
export const advanceWorld = (world: DockerWorld, behaviors: Behaviors, ms: number): DockerWorld =>
  advanceWorldEvents(world, behaviors, ms).world;

/** Advances the world to the absolute time `t` (no-op if it is already there). */
export const advanceTo = (world: DockerWorld, behaviors: Behaviors, t: number): DockerWorld =>
  advanceWorld(world, behaviors, t - world.now);
