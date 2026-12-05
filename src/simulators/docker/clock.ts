/**
 * Simulated time passing on the server: apps write their periodic logs (`onTick`), jobs end when
 * their app said they would, and the daemon runs each container's healthcheck on its interval.
 * The interval is split at those moments, so an app that ticks sees the world as it is then.
 */
import { exitContainer } from './daemon';
import { appendLogs, httpRequest } from './exec';
import type { AppContext, Behaviors, Container, DockerWorld } from './types';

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
function nextEvent(world: DockerWorld, from: number, to: number): number | undefined {
  let next: number | undefined;
  const consider = (t: number | undefined) => {
    if (t !== undefined && t > from && t <= to && (next === undefined || t < next)) next = t;
  };
  for (const c of world.containers) {
    if (c.state.status !== 'running') continue;
    consider(c.process?.exit?.at);
    consider(nextProbe(c, from));
  }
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

/** One probe. Default: the healthcheck's `curl` answered below 400 (what `curl -f` checks). */
function probe(world: DockerWorld, behaviors: Behaviors, c: Container): boolean {
  const behavior = c.behavior ? behaviors[c.behavior] : undefined;
  if (behavior?.onHealthcheck) {
    const ctx: AppContext = {
      world,
      container: c,
      log: () => undefined,
      request: () => null,
    };
    return behavior.onHealthcheck(ctx);
  }
  const url = probeUrl(c.config.healthcheck?.test ?? []);
  // A test the simulator cannot run is taken as passing (see simplifications.md).
  if (!url) return true;
  const result = httpRequest(world, behaviors, c, url.host, url.port, {
    method: 'GET',
    path: url.path,
  });
  return result.response !== null && result.response.status < 400;
}

/** Applies what happens at `time`: jobs that end and healthcheck probes. */
function happenAt(world: DockerWorld, behaviors: Behaviors, time: number): DockerWorld {
  let current = world;
  for (const c of world.containers) {
    const live = current.containers.find((x) => x.id === c.id);
    if (!live || live.state.status !== 'running') continue;
    if (live.process?.exit?.at === time) {
      // TODO(B6): restart policies (always, unless-stopped, on-failure) act on this exit.
      current = exitContainer(current, live.id, live.process.exit.code).world;
      continue;
    }
    if (nextProbe(live, time - 1) === time) {
      const ok = probe(current, behaviors, live);
      const retries = live.config.healthcheck?.retries || 3;
      const streak = ok ? 0 : (live.state.failingStreak ?? 0) + 1;
      const health = ok ? 'healthy' : streak >= retries ? 'unhealthy' : live.state.health;
      current = {
        ...current,
        containers: current.containers.map((x) =>
          x.id === live.id
            ? { ...x, state: { ...x.state, failingStreak: streak, ...(health ? { health } : {}) } }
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
  let current: DockerWorld = { ...world, now: to };
  for (const id of current.containers.map((c) => c.id)) {
    const container = current.containers.find((c) => c.id === id);
    const behavior = container?.behavior ? behaviors[container.behavior] : undefined;
    if (!container || !behavior?.onTick || container.state.status !== 'running') continue;
    const pending: Parameters<typeof appendLogs>[1] = [];
    const ctx: AppContext = {
      get world() {
        return current;
      },
      container,
      log(text, stream = 'stdout', time = to) {
        pending.push({ id: container.id, line: { time, stream, text } });
      },
      request(host, port, req) {
        current = appendLogs(current, pending.splice(0));
        const result = httpRequest(current, behaviors, container, host, port, req);
        current = result.world;
        return result.response;
      },
    };
    behavior.onTick(ctx, from, to);
    current = appendLogs(current, pending);
  }
  return current;
}

/** Advances simulated time by `ms`. */
export function advanceWorld(world: DockerWorld, behaviors: Behaviors, ms: number): DockerWorld {
  if (ms <= 0) return world;
  const target = world.now + ms;
  let current = world;
  for (;;) {
    const next = nextEvent(current, current.now, target);
    if (next === undefined) return tick(current, behaviors, target);
    current = happenAt(tick(current, behaviors, next), behaviors, next);
    if (next === target) return current;
  }
}

/** Advances the world to the absolute time `t` (no-op if it is already there). */
export const advanceTo = (world: DockerWorld, behaviors: Behaviors, t: number): DockerWorld =>
  advanceWorld(world, behaviors, t - world.now);
