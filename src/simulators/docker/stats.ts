/**
 * `docker stats --no-stream` (Engine 29, reference/outputs/51 and act3-05/06): one snapshot of
 * what each container uses. Memory comes from the process's memory plan (or the app's `usage`),
 * the LIMIT from the container's limit or the host's RAM. A container without a process
 * (`restarting`, stopped, created) is a row of zeros.
 */
import { simulatorMessage } from '../shell';
import { flagBool, type CommandSpec } from './args';
import { discoverContainer, parseOrFail } from './commands';
import { bindContext } from './context';
import { bytesSize, hexId, humanSize, shortId, tabwrite } from './format';
import { MIB, hostOf, memoryAt } from './memory';
import type { DockerCommand } from './output';
import type { Behaviors, Container, DockerWorld, ResourceUsage } from './types';
import { findContainer } from './world';

const STATS_SPEC: CommandSpec = {
  path: 'docker stats',
  flags: [{ long: 'all', short: 'a' }, { long: 'no-stream' }, { long: 'no-trunc' }],
  unsupported: ['format'],
};

export interface StatsRow {
  memory: number;
  limit: number;
  cpu: number;
  pids: number;
  net: [number, number];
  block: [number, number];
}

const ZERO: StatsRow = { memory: 0, limit: 0, cpu: 0, pids: 0, net: [0, 0], block: [0, 0] };

/** What a running container uses now (zeros when it has no process). */
export function containerStats(world: DockerWorld, behaviors: Behaviors, c: Container): StatsRow {
  if (c.state.status !== 'running' && c.state.status !== 'paused') return ZERO;
  const behavior = c.behavior ? behaviors[c.behavior] : undefined;
  const usage: ResourceUsage = behavior?.usage
    ? behavior.usage(bindContext({ world }, behaviors, c, () => world.now).ctx)
    : { memory: 2 * MIB, cpu: 0, pids: 1 };
  const plan = c.process?.memory;
  const memory = plan ? memoryAt(plan, world.now) : usage.memory;
  const limit = c.config.memoryLimit > 0 ? c.config.memoryLimit : hostOf(world).memory;
  // Network and disk since the container started: plausible, growing with time (implementation
  // data, see docs/architecture/simplifications.md).
  const up = Math.max(0, (world.now - c.state.startedAt) / 1000);
  const seed = Number.parseInt(hexId(`stats/${c.id}`).slice(0, 6), 16);
  return {
    memory: Math.min(memory, limit),
    limit,
    cpu: usage.cpu,
    pids: usage.pids,
    net: [Math.round(1146 + (seed % 900) + up * 23), Math.round(126 + up * 9)],
    block: [Math.round((4 + (seed % 40)) * 1e6), Math.round(up * 512)],
  };
}

const percent = (value: number) => `${value.toFixed(2)}%`;

export const stats: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, STATS_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (!flagBool(flags, 'no-stream')) {
    out.err(
      simulatorMessage(
        'la vista en vivo de docker stats todavía no está disponible: probá docker stats --no-stream (una foto).',
      ),
    );
    return 2;
  }
  const { world } = env;
  let containers: Container[];
  const missing: string[] = [];
  if (flags.operands.length) {
    containers = [];
    for (const ref of flags.operands) {
      const found = findContainer(world, ref);
      if (found.ok) containers.push(found.value);
      else missing.push(found.error);
    }
  } else {
    const all = flagBool(flags, 'all');
    containers = world.containers
      .filter(
        (c) =>
          all ||
          c.state.status === 'running' ||
          c.state.status === 'restarting' ||
          c.state.status === 'paused',
      )
      .sort((a, b) => b.created - a.created);
  }
  if (missing.length) {
    // TODO(reference): `docker stats --no-stream` of a container that does not exist.
    out.err(missing.join('\n') + '\n');
    return 1;
  }
  const noTrunc = flagBool(flags, 'no-trunc');
  const rows = containers.map((c) => {
    const s = containerStats(world, env.behaviors, c);
    return [
      noTrunc ? c.id : shortId(c.id),
      c.name,
      percent(s.cpu),
      `${bytesSize(s.memory)} / ${bytesSize(s.limit)}`,
      percent(s.limit ? (s.memory / s.limit) * 100 : 0),
      `${humanSize(s.net[0])} / ${humanSize(s.net[1])}`,
      `${humanSize(s.block[0])} / ${humanSize(s.block[1])}`,
      String(s.pids),
    ];
  });
  out.out(
    tabwrite([
      [
        'CONTAINER ID',
        'NAME',
        'CPU %',
        'MEM USAGE / LIMIT',
        'MEM %',
        'NET I/O',
        'BLOCK I/O',
        'PIDS',
      ],
      ...rows,
    ]),
  );
  for (const c of containers) discoverContainer(out, c);
  return 0;
};
