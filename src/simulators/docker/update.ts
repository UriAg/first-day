/**
 * `docker update` (Engine 29, reference/outputs/52 and act3-17/18): changes, in place, the few
 * things of a container's configuration the daemon allows: its restart policy and its memory.
 * Same container (same ID, logs and `RestartCount`). The policy is used at the next decision
 * (a restart already scheduled still happens); the memory limit applies now to a running process
 * (the kernel kills it if it already uses more) and at the next start otherwise.
 */
import { simulatorMessage } from '../shell';
import { flagValue, type CommandSpec } from './args';
import { argsError, discoverContainer, parseOrFail } from './commands';
import { exitContainer } from './daemon';
import { containerMemory } from './hostmem';
import { recordOom } from './kernel';
import { memoryAt, memoryCeiling, memorySwapOf, parseRam } from './memory';
import type { DockerCommand, Out } from './output';
import { MIN_MEMORY, MIN_MEMORY_ERROR, parseRestart } from './run';
import type { Behaviors, Container, DockerWorld, SimEvent } from './types';
import { findContainer } from './world';

const UPDATE_SPEC = (path: string): CommandSpec => ({
  path,
  flags: [
    { long: 'restart', value: true },
    { long: 'memory', short: 'm', value: true },
    { long: 'memory-swap', value: true },
  ],
  unsupported: [
    'blkio-weight',
    'cpu-period',
    'cpu-quota',
    'cpu-rt-period',
    'cpu-rt-runtime',
    'cpu-shares',
    'cpus',
    'cpuset-cpus',
    'cpuset-mems',
    'kernel-memory',
    'memory-reservation',
    'pids-limit',
  ],
});

const badFlag = (out: Out, path: string, value: string, flag: string): number => {
  out.err(
    `invalid argument "${value}" for "${flag}" flag: invalid size: '${value}'\nSee '${path} --help'.\n`,
  );
  return 125;
};

export function updateCommand(path = 'docker update'): DockerCommand {
  return (args, _env, out) => {
    const spec = UPDATE_SPEC(path);
    // `-c` is `--cpu-shares`: real, not simulated.
    if (args.some((a) => /^-[a-z]*c/.test(a) && !a.startsWith('--'))) {
      out.err(simulatorMessage(`${path} -c todavía no está disponible en este escenario`));
      return 2;
    }
    const flags = parseOrFail(args, spec, out);
    if (typeof flags === 'number') return flags;
    if (flags.operands.length === 0) {
      return argsError(
        out,
        path,
        'at least 1 argument',
        `${path} [OPTIONS] CONTAINER [CONTAINER...]`,
      );
    }
    const restartText = flagValue(flags, 'restart');
    const memoryText = flagValue(flags, 'memory');
    const swapText = flagValue(flags, 'memory-swap');
    if (restartText === undefined && memoryText === undefined && swapText === undefined) {
      out.err('you must provide one or more flags when using this command\n');
      return 1;
    }
    const memory = memoryText === undefined ? 0 : parseRam(memoryText);
    if (memory === undefined) return badFlag(out, path, memoryText ?? '', '-m, --memory');
    const swap = swapText === undefined ? 0 : swapText === '-1' ? -1 : parseRam(swapText);
    if (swap === undefined) return badFlag(out, path, swapText ?? '', '--memory-swap');
    let policy: Container['config']['restartPolicy'] | undefined;
    if (restartText !== undefined) {
      const parsed = parseRestart(restartText);
      if (!parsed.ok) {
        out.err(`${parsed.error}\n`);
        return 1;
      }
      policy = parsed.policy;
    }

    const errors: string[] = [];
    for (const ref of flags.operands) {
      const found = findContainer(out.world, ref);
      if (!found.ok) {
        errors.push(found.error);
        continue;
      }
      const c = found.value;
      discoverContainer(out, c);
      // The daemon's checks, in its order: the settings first, then against the container.
      if (memory !== 0 && memory < MIN_MEMORY) {
        errors.push(`Error response from daemon: ${MIN_MEMORY_ERROR}`);
        continue;
      }
      if (memory > 0 && swap > 0 && swap < memory) {
        errors.push(
          'Error response from daemon: Minimum memoryswap limit should be larger than memory limit, see usage',
        );
        continue;
      }
      const cannot = (why: string) =>
        errors.push(`Error response from daemon: Cannot update container ${c.id}: ${why}`);
      if (policy && c.config.autoRemove && policy.name !== 'no') {
        // TODO(reference): capture an update of an `--rm` container's policy.
        cannot('Restart policy cannot be updated because AutoRemove is enabled for the container');
        continue;
      }
      // A container created without limits has MemorySwap 0, so `-m` alone conflicts too
      // (moby's UpdateContainer). TODO(reference): capture it on a container without limits.
      if (memory !== 0 && swap === 0 && memory > memorySwapOf(c) && memorySwapOf(c) !== -1) {
        cannot(
          'Memory limit should be smaller than already set memoryswap limit, update the memoryswap at the same time',
        );
        continue;
      }
      const applied = apply(out.world, _env.behaviors, c.id, policy, memory, swap);
      out.world = applied.world;
      out.events.push(...applied.events);
      out.out(`${ref}\n`);
    }
    if (errors.length) {
      out.err(errors.join('\n') + '\n');
      return 1;
    }
    return 0;
  };
}

function apply(
  world: DockerWorld,
  behaviors: Behaviors,
  id: string,
  policy: Container['config']['restartPolicy'] | undefined,
  memory: number,
  swap: number,
): { world: DockerWorld; events: SimEvent[] } {
  const next: DockerWorld = {
    ...world,
    containers: world.containers.map((c) => {
      if (c.id !== id) return c;
      const config = { ...c.config };
      if (policy) config.restartPolicy = policy;
      if (memory !== 0) {
        // The swap limit stays what it was (act3-17: `-m 512m` keeps 536870912).
        config.memorySwap = memorySwapOf(c);
        config.memoryLimit = memory;
      }
      if (swap !== 0) config.memorySwap = swap;
      return { ...c, config };
    }),
  };
  // A lower limit than what the process uses now: the kernel kills it (cgroup v2), at the
  // write of `memory.max`. On a host with a kernel log, what it uses is everything it uses
  // (its plan or its steady use), and the kill leaves its block in the log (D193).
  const c = next.containers.find((x) => x.id === id);
  const plan = c?.process?.memory;
  if (c && c.state.status === 'running' && next.kernel) {
    const old = world.containers.find((x) => x.id === id) ?? c;
    const using = containerMemory(next, behaviors, {
      ...old,
      config: { ...old.config, memoryLimit: 0 },
    });
    if (using >= memoryCeiling(next, c)) {
      const logged = recordOom(next, behaviors, c, 'update', next.now);
      return exitContainer(logged, id, 137, true, 'update');
    }
  } else if (c && plan && c.state.status === 'running') {
    if (memoryAt(plan, next.now) >= memoryCeiling(next, c)) {
      return exitContainer(next, id, 137, true);
    }
  }
  return { world: next, events: [] };
}
