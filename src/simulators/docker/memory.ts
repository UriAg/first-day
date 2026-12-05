/**
 * Memory: what a process uses over time, the container's ceiling and when the kernel's OOM killer
 * acts. Everything is analytic (a plan of points, linear in between), so a whole night of a
 * container dying in a loop costs one computation per run, not one step per millisecond.
 */
import type { Container, DockerWorld, Host, MemoryPoint } from './types';

export const MIB = 1024 * 1024;

/**
 * Used when a world does not describe its host: a small cloud server with 8 GB of RAM (7.765 GiB
 * as the kernel counts it), 2 vCPUs and no swap, as is usual there.
 */
export const DEFAULT_HOST: Host = {
  names: [],
  memory: 8_337_600_512,
  cpus: 2,
  swap: 0,
};

export const hostOf = (world: DockerWorld): Host => world.host ?? DEFAULT_HOST;

/** `HostConfig.MemorySwap`: with only a memory limit, the daemon allows as much swap again. */
export function memorySwapOf(container: Container): number {
  const { memoryLimit, memorySwap } = container.config;
  if (memorySwap !== undefined) return memorySwap;
  return memoryLimit > 0 ? memoryLimit * 2 : 0;
}

/**
 * The memory a container's process can use before the kernel kills it. Memory plus swap, but a
 * host without swap has nothing to swap to, so there the memory limit is the real ceiling.
 * Without a limit, the host's RAM.
 */
export function memoryCeiling(world: DockerWorld, container: Container): number {
  const host = hostOf(world);
  const limit = container.config.memoryLimit;
  if (limit <= 0) return host.memory;
  if (host.swap <= 0) return limit;
  const swap = memorySwapOf(container);
  return swap < 0 ? limit + host.swap : Math.min(swap, limit + host.swap);
}

/** The plan's value at `t` (linear between points). */
export function memoryAt(points: readonly MemoryPoint[], t: number): number {
  const first = points[0];
  if (!first) return 0;
  if (t <= first.at) return first.bytes;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as MemoryPoint;
    const b = points[i] as MemoryPoint;
    if (t <= b.at) {
      if (b.at === a.at) return b.bytes;
      return a.bytes + ((b.bytes - a.bytes) * (t - a.at)) / (b.at - a.at);
    }
  }
  return (points[points.length - 1] as MemoryPoint).bytes;
}

/**
 * The first whole millisecond after `after` at which the plan reaches `ceiling`, or undefined if
 * it never does.
 */
export function oomTime(
  points: readonly MemoryPoint[],
  ceiling: number,
  after: number,
): number | undefined {
  const first = points[0];
  if (!first || ceiling <= 0) return undefined;
  if (memoryAt(points, after + 1) >= ceiling) return after + 1;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as MemoryPoint;
    const b = points[i] as MemoryPoint;
    if (b.at <= after || b.bytes < ceiling || a.bytes >= ceiling) continue;
    const exact = a.at + ((ceiling - a.bytes) * (b.at - a.at)) / (b.bytes - a.bytes);
    // Rounded to the microsecond first, so a crossing computed as 5499.99999 is 5500.
    const t = Math.ceil(Math.round(exact * 1000) / 1000);
    if (t > after) return t;
  }
  return undefined;
}

/** When the running container's process passes its ceiling, after `after`. */
export function nextOom(world: DockerWorld, c: Container, after: number): number | undefined {
  const plan = c.process?.memory;
  if (!plan || c.state.status !== 'running') return undefined;
  return oomTime(plan, memoryCeiling(world, c), after);
}

/** go-units `RAMInBytes`: `512m`, `1g`, `4M`, `1024k`, `100b`, `2048`. */
export function parseRam(text: string): number | undefined {
  const m = /^(\d+(?:\.\d+)?)\s*([kmgtp]?)(i?b)?$/i.exec(text.trim());
  if (!m) return undefined;
  const units: Record<string, number> = {
    '': 1,
    k: 1024,
    m: MIB,
    g: 1024 * MIB,
    t: 1024 ** 4,
    p: 1024 ** 5,
  };
  const unit = units[(m[2] ?? '').toLowerCase()];
  if (unit === undefined) return undefined;
  return Math.floor(Number(m[1]) * unit);
}
