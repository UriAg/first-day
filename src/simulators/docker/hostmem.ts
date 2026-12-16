/**
 * The host's memory as a whole (Act 9, P9-2): what the containers use, what the system uses
 * outside them, and the page cache the kernel keeps with what is left. Behind `free`, the
 * thrashing that slows everything down before a server-wide OOM, and the global OOM killer.
 *
 * The model (MiB in the comments, bytes in the code), with `room` the RAM that neither the
 * containers nor the system use:
 * - the page cache is `HostRam.pageCache` while it fits; when it does not, the kernel drops it down
 *   to `room − minFree` (what it keeps free is `free`'s floor);
 * - `free` (the kernel's `MemFree`) is `room − cache`; `available` is `free` plus the 90% of the
 *   cache that can be dropped; `used` is `total − available` (procps-ng 4.0.4, D183);
 * - when the cache left is smaller than `hotCache` (what the services read all the time), they
 *   read it from disk again and again: the server thrashes;
 * - when `room` falls to `unreclaimable`, reclaim makes no progress: the global OOM killer runs.
 *
 * A host without `Host.ram` has none of this (Acts 1 to 8): only the containers' limits exist.
 */
import { hostOf } from './memory';
import type { Behaviors, Container, DockerWorld, HostRam } from './types';
import { memoryNow } from './usage';

export interface HostMemory {
  /** `MemTotal`. */
  total: number;
  /** Outside the containers. */
  system: number;
  /** What the running containers use (each capped by its limit). */
  containers: number;
  /** `buff/cache`. */
  cache: number;
  /** `MemFree`. */
  free: number;
  /** `MemAvailable`. */
  available: number;
  /** `free`'s `used`: total − available. */
  used: number;
  shared: number;
}

/** The fraction of the page cache the kernel can drop (the rest is dirty or mapped). */
const DROPPABLE = 0.9;

/** Statuses in which a container has a process using memory. */
const LIVE = new Set(['running', 'paused']);

/**
 * What a container's process uses at the world's `now`, capped by its limit (0 without one),
 * without the apps' snapshot jitter (see `ResourceUsage.steady`).
 */
export function containerMemory(world: DockerWorld, behaviors: Behaviors, c: Container): number {
  if (!LIVE.has(c.state.status)) return 0;
  const memory = memoryNow(world, behaviors, c, true);
  return c.config.memoryLimit > 0 ? Math.min(memory, c.config.memoryLimit) : memory;
}

/** What all the containers use now. */
export function containersMemory(world: DockerWorld, behaviors: Behaviors): number {
  return world.containers.reduce((n, c) => n + containerMemory(world, behaviors, c), 0);
}

/** The host's memory now, or undefined on a host without a RAM model. */
export function hostMemory(world: DockerWorld, behaviors: Behaviors): HostMemory | undefined {
  const host = hostOf(world);
  const ram = host.ram;
  if (!ram) return undefined;
  return split(host.memory, ram, containersMemory(world, behaviors));
}

/** The columns of `free` for a given use of the containers. */
export function split(total: number, ram: HostRam, containers: number): HostMemory {
  const room = Math.max(0, total - ram.system - containers);
  const cache = Math.max(0, Math.min(ram.pageCache, room - ram.minFree));
  const free = room - cache;
  const available = free + cache * DROPPABLE;
  return {
    total,
    system: ram.system,
    containers,
    cache,
    free,
    available,
    used: total - available,
    shared: ram.shared,
  };
}

/**
 * How hard the memory is pressed (see `AppContext.pressure`): 0 while the hot part of the page
 * cache fits, rising to 1 at the global OOM killer's threshold.
 */
export function pressureOf(world: DockerWorld, behaviors: Behaviors): number {
  const ram = hostOf(world).ram;
  if (!ram) return 0;
  const memory = hostMemory(world, behaviors);
  if (!memory) return 0;
  return pressureFor(ram, memory.cache);
}

function pressureFor(ram: HostRam, cache: number): number {
  if (cache >= ram.hotCache) return 0;
  const floor = Math.max(0, ram.unreclaimable - ram.minFree);
  const span = ram.hotCache - floor;
  if (span <= 0) return 1;
  return Math.min(1, Math.max(0, (ram.hotCache - cache) / span));
}

/** The containers' use at which the global OOM killer runs. */
export function globalOomThreshold(world: DockerWorld): number | undefined {
  const host = hostOf(world);
  if (!host.ram) return undefined;
  return host.memory - host.ram.system - host.ram.unreclaimable;
}

/** The slope (bytes per ms) of a container's memory plan at `t`, if it has one covering `t`. */
function planSlope(c: Container, t: number): number {
  const plan = c.process?.memory;
  if (!plan) return 0;
  for (let i = 1; i < plan.length; i++) {
    const a = plan[i - 1];
    const b = plan[i];
    if (!a || !b) continue;
    if (t >= a.at && t < b.at && b.at > a.at) return (b.bytes - a.bytes) / (b.at - a.at);
  }
  return 0;
}

/** The fastest any plan grows from `t` on (bytes per ms), for skipping ahead safely. */
function maxGrowth(world: DockerWorld, t: number): number {
  let total = 0;
  for (const c of world.containers) {
    if (!LIVE.has(c.state.status)) continue;
    const plan = c.process?.memory;
    if (!plan) continue;
    let max = 0;
    for (let i = 1; i < plan.length; i++) {
      const a = plan[i - 1];
      const b = plan[i];
      if (!a || !b || b.at <= t || b.at <= a.at) continue;
      max = Math.max(max, (b.bytes - a.bytes) / (b.at - a.at));
    }
    total += max;
  }
  return total;
}

const SECOND = 1000;

/**
 * The first whole millisecond in (from, to] at which the containers' memory reaches the global
 * OOM killer's threshold, if any. Plans are linear and the apps' steady use is constant within
 * each second (their jitter), so the use is linear inside a second: the search skips ahead as far
 * as the fastest plan could not reach the threshold, then goes second by second.
 */
export function nextGlobalOom(
  world: DockerWorld,
  behaviors: Behaviors,
  from: number,
  to: number,
): number | undefined {
  const threshold = globalOomThreshold(world);
  if (threshold === undefined || to <= from) return undefined;
  const at = (t: number) => containersMemory({ ...world, now: t }, behaviors);
  let t = from + 1;
  while (t <= to) {
    const use = at(t);
    if (use >= threshold) return t;
    const growth = maxGrowth(world, t);
    // Apps' jitter (±1 % in the chapters) could close a small gap without any plan growing.
    const margin = use * 0.03 + 1024 * 1024;
    const gap = threshold - use;
    if (gap > margin) {
      if (growth <= 0) return undefined;
      t += Math.max(1, Math.floor((gap - margin) / growth));
      continue;
    }
    // Inside this second the use is linear: where does it cross?
    const end = Math.min(to, (Math.floor(t / SECOND) + 1) * SECOND - 1);
    const slope = world.containers.reduce(
      (n, c) => n + (LIVE.has(c.state.status) ? planSlope(c, t) : 0),
      0,
    );
    if (slope > 0) {
      // The estimate can be a millisecond off either way (the use is rounded to bytes): settle on
      // the first millisecond that reaches it, so the answer does not depend on where `from` was.
      let cross = Math.min(end, t + Math.ceil(gap / slope));
      while (cross > t && at(cross - 1) >= threshold) cross -= 1;
      for (let tries = 0; tries < 3 && cross < end && at(cross) < threshold; tries++) cross += 1;
      if (cross <= end && at(cross) >= threshold) return cross;
    }
    if (end >= to) return at(to) >= threshold ? to : undefined;
    t = end + 1;
  }
  return undefined;
}

/**
 * The exact instant (fractional ms) within (t − 1, t] at which the containers reached the global
 * OOM threshold: the kernel's own clock, finer than the daemon's millisecond.
 */
export function globalOomInstant(world: DockerWorld, behaviors: Behaviors, t: number): number {
  const threshold = globalOomThreshold(world);
  if (threshold === undefined) return t;
  const before = containersMemory({ ...world, now: t - 1 }, behaviors);
  const at = containersMemory({ ...world, now: t }, behaviors);
  if (at <= before || before >= threshold) return t;
  return t - 1 + Math.min(1, (threshold - before) / (at - before));
}
