/**
 * What a running container's process uses right now: memory, CPU and PIDs. The process's memory
 * plan covers the phases of a run (a start-up, a batch); after its last point, or without one,
 * the app's steady `usage` says it. Shared by `docker stats` and the kernel's OOM check.
 */
import { bindContext } from './context';
import { MIB, memoryAt, memoryCeiling } from './memory';
import type { Behaviors, Container, DockerWorld, ResourceUsage } from './types';

/** An app that says nothing: a few MiB, no CPU, one process. */
const QUIET: ResourceUsage = { memory: 2 * MIB, cpu: 0, pids: 1 };

/** The app's steady usage (or a quiet default). */
export function appUsage(world: DockerWorld, behaviors: Behaviors, c: Container): ResourceUsage {
  const behavior = c.behavior ? behaviors[c.behavior] : undefined;
  if (!behavior?.usage) return QUIET;
  return behavior.usage(bindContext({ world }, behaviors, c, () => world.now).ctx);
}

/** Whether the process's memory plan still describes `t` (it has a point at or after it). */
function planCovers(c: Container, t: number): boolean {
  const plan = c.process?.memory;
  const last = plan?.[plan.length - 1];
  return last !== undefined && t <= last.at;
}

/**
 * Bytes the process uses now: its plan while it lasts, then the app's steady usage. `smooth`:
 * without the app's jitter (`ResourceUsage.steady`), as the host's memory model counts it.
 */
export function memoryNow(
  world: DockerWorld,
  behaviors: Behaviors,
  c: Container,
  smooth = false,
): number {
  const plan = c.process?.memory;
  if (plan && planCovers(c, world.now)) return memoryAt(plan, world.now);
  const behavior = c.behavior ? behaviors[c.behavior] : undefined;
  if (plan && !behavior?.usage) return memoryAt(plan, world.now);
  const usage = appUsage(world, behaviors, c);
  return smooth ? (usage.steady ?? usage.memory) : usage.memory;
}

/**
 * The kernel's check outside the plan: a running process whose steady usage is at or above its
 * ceiling (a limit lower than what the app needs, from `run -m` or `update -m`) is killed at
 * once. Returns the time of that kill after `from`, if any.
 */
export function steadyOom(
  world: DockerWorld,
  behaviors: Behaviors,
  c: Container,
  from: number,
): number | undefined {
  if (c.state.status !== 'running' || c.config.memoryLimit <= 0) return undefined;
  if (planCovers(c, from + 1)) return undefined;
  const at = { ...world, now: from + 1 };
  return memoryNow(at, behaviors, c) >= memoryCeiling(at, c) ? from + 1 : undefined;
}
