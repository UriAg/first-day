/**
 * `docker stats --no-stream` (Engine 29, reference/outputs/51 and act3-05/06): one snapshot of
 * what each container uses. Memory comes from the process's memory plan (or the app's `usage`),
 * the LIMIT from the container's limit or the host's RAM. A container without a process
 * (`restarting`, stopped, created) is a row of zeros.
 */
import { simulatorMessage } from '../shell';
import { flagBool, flagValue, type CommandSpec } from './args';
import { discoverContainer, parseOrFail, renderFormat } from './commands';
import { bytesSize, hexId, humanSize, shortId, tabwrite } from './format';
import { hostOf } from './memory';
import type { DockerCommand } from './output';
import type { Behaviors, Container, DockerWorld } from './types';
import { appUsage, memoryNow } from './usage';
import { findContainer } from './world';

const STATS_SPEC: CommandSpec = {
  path: 'docker stats',
  flags: [
    { long: 'all', short: 'a' },
    { long: 'no-stream' },
    { long: 'no-trunc' },
    { long: 'format', value: true },
  ],
};

/** The headers `--format table …` prints for each field (Docker CLI's stats formatter). */
const HEADERS: Record<string, string> = {
  Container: 'CONTAINER',
  ID: 'CONTAINER ID',
  Name: 'NAME',
  CPUPerc: 'CPU %',
  MemUsage: 'MEM USAGE / LIMIT',
  MemPerc: 'MEM %',
  NetIO: 'NET I/O',
  BlockIO: 'BLOCK I/O',
  PIDs: 'PIDS',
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
  const usage = appUsage(world, behaviors, c);
  const memory = memoryNow(world, behaviors, c);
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
  const measured = containers.map((c, i) => ({
    c,
    s: containerStats(world, env.behaviors, c),
    // `.Container`: what the user named, or the ID. TODO(reference): `.Container` with no names.
    given: flags.operands[i] ?? shortId(c.id),
  }));
  out.events.push({
    type: 'memory.stats',
    at: world.now,
    rows: measured.map(({ c, s }) => ({
      id: c.id,
      name: c.name,
      memory: s.memory,
      limit: s.limit,
    })),
  });
  const fields = measured.map(({ c, s, given }) => ({
    Container: given,
    ID: noTrunc ? c.id : shortId(c.id),
    Name: c.name,
    CPUPerc: percent(s.cpu),
    MemUsage: `${bytesSize(s.memory)} / ${bytesSize(s.limit)}`,
    MemPerc: percent(s.limit ? (s.memory / s.limit) * 100 : 0),
    NetIO: `${humanSize(s.net[0])} / ${humanSize(s.net[1])}`,
    BlockIO: `${humanSize(s.block[0])} / ${humanSize(s.block[1])}`,
    PIDs: String(s.pids),
  }));
  const format = flagValue(flags, 'format');
  if (format !== undefined && format !== '' && format !== 'table') {
    if (!renderFormat(format, fields, HEADERS, out)) return 1;
    for (const c of containers) discoverContainer(out, c);
    return 0;
  }
  const rows = fields.map((f) => [
    f.ID,
    f.Name,
    f.CPUPerc,
    f.MemUsage,
    f.MemPerc,
    f.NetIO,
    f.BlockIO,
    f.PIDs,
  ]);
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
