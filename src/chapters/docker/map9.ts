/**
 * Act 9 on Lumen's Map. Source of truth: chapters/docker/script.md, "The Map in Act 9" (layer
 * `act9`, from the act's start). Memory is drawn from the user's measurements, never live (D179):
 * every number is the last `docker stats` or `free` output; between two of them nothing moves.
 *
 * - The host memory gauge on prod-01's frame ("Memoria · 8 GB"), by the first `free` or
 *   `docker stats`: one segment per container measured, "sistema" and "caché de disco" once
 *   `free` ran, a hatched "sin explicar" for what is used and not attributed, and the free part.
 * - Memory bars in the boxes: "657 MiB · sin límite" or "64 MiB / 512 MiB". Two snapshots of the
 *   same run leave a ghost tick and a chip ("+22 MiB en 1 min"); growth of 5 MiB or more over at
 *   least 30 s turns the box red.
 * - The 14:52 replay: the first output with `Out of memory: Killed process` plays the server-wide
 *   kill once, dimmed (the gauge full to the brim, the victim's box bursting); a "▶ 14:52" chip
 *   replays it.
 * - Local bursts: a cgroup OOM bursts in its box only; the gauge does not move.
 * - The ceilings line ("techos: 2.9 GB"): the sum of the limits in the user's file, once they are
 *   applied and seen (M9.4's handover), or with the layer `act9-ceilings`.
 */
import type { DockerWorld } from '../../simulators/docker';
import type { MapFrame, MapGauge, MapGaugeSegment, MapMeter, MapNode } from '../../engine';
import { printed } from './acts/resources';
import type { VirtualFS } from '../../simulators/shell';
import { M94_HANDOVER, ceilings, inGb, sumOfCeilings } from './acts/act9';
import type { LumenEvent } from './events';
import type { MapProgress } from './mapProgress';
import { COMPOSE_PATH, ENV_PATH, readFile } from './world/effects';

const MIB = 2 ** 20;
/** A box turns red on growth of this much between two snapshots of the same run… */
const RED_GROWTH = 5 * MIB;
/** …at least this far apart. */
const RED_SPAN = 30_000;
const KILL_LINE = 'Out of memory: Killed process';
const SERVER_BURST = 'OOM del server · SIGKILL';
const LOCAL_BURST = 'OOM · SIGKILL (137)';
/** Below this, "sin explicar" is only `docker stats`'s own jitter, not memory to find. */
const NOISE = 16 * MIB;

export interface Act9Input {
  world: DockerWorld;
  /** This host's events (`eventsOn`). */
  events: readonly LumenEvent[];
  layers: ReadonlySet<string>;
  /** The host's files: the limits are the file's (D242). */
  fs?: VirtualFS;
  progress?: MapProgress;
}

type Stats = Extract<LumenEvent, { type: 'memory.stats' }>;
type Free = Extract<LumenEvent, { type: 'memory.free' }>;
/** A `docker stats` row, with when it was printed and its place among the events. */
type Row = Stats['rows'][number] & { at: number; index: number };

const mib = (bytes: number) => Math.round(bytes / MIB);

/** "657 MiB" under a gibibyte, "6.4 GB" above (binary, as `free -h` counts; the script's wording). */
export const size = (bytes: number): string =>
  bytes >= 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(1)} GB` : `${mib(bytes)} MiB`;

/** "en 40 s" under a minute, "en 3 min" above. */
const span = (ms: number) =>
  ms < 60_000 ? `en ${Math.round(ms / 1000)} s` : `en ${Math.round(ms / 60_000)} min`;

/** The host's total memory, as `free` or an unlimited `docker stats` row gives it. */
function hostTotal(world: DockerWorld, frees: Free[], rows: Row[]): number {
  const fromFree = frees.at(-1)?.total;
  if (fromFree) return fromFree;
  return Math.max(world.host?.memory ?? 0, ...rows.map((r) => r.limit), 1);
}

/** Something emptied this container's measurement after `at`: it died, or it was replaced. */
function emptiedSince(
  events: readonly LumenEvent[],
  id: string,
  from: number,
  to = events.length,
): boolean {
  return events
    .slice(from + 1, to)
    .some(
      (e) =>
        (e.type === 'container.oom' && e.id === id) ||
        (e.type === 'container.recreated' && e.oldId === id),
    );
}

/** Each container's last two rows of the same run (the newest last), by name. */
function snapshots(events: readonly LumenEvent[]): Map<string, Row[]> {
  const byName = new Map<string, Row[]>();
  for (const [index, e] of events.entries()) {
    if (e.type !== 'memory.stats') continue;
    for (const row of e.rows) {
      const prev = byName.get(row.name) ?? [];
      const last = prev.at(-1);
      const sameRun =
        last !== undefined &&
        last.id === row.id &&
        !emptiedSince(events, row.id, last.index, index);
      byName.set(row.name, [...(sameRun ? prev.slice(-1) : []), { ...row, at: e.at, index }]);
    }
  }
  return byName;
}

/** Growth between two snapshots of the same run, and whether it is the red kind. */
function change(rows: Row[]): { chip: string; red: boolean } | undefined {
  const [before, now] = rows.length > 1 ? rows.slice(-2) : [];
  if (!before || !now) return undefined;
  const grew = now.memory - before.memory;
  const sign = grew >= 0 ? '+' : '−';
  return {
    chip: `${sign}${Math.abs(mib(grew))} MiB ${span(now.at - before.at)}`,
    red: grew >= RED_GROWTH && now.at - before.at >= RED_SPAN,
  };
}

/** The first output that showed a server-wide kill line, and what that line says. */
function killShown(events: readonly LumenEvent[]) {
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e?.type !== 'terminal.output') continue;
    const m = /Out of memory: Killed process (\d+) \(([^)]+)\).*?anon-rss:(\d+)kB/.exec(printed(e));
    if (m && printed(e).includes(KILL_LINE)) {
      return { seq: i + 1, pid: m[1] ?? '', rss: Number(m[3]) * 1024 };
    }
  }
  return undefined;
}

/** When the kernel logged the kill of `pid` (ms), from the host's kernel log. */
function killTime(world: DockerWorld, pid: string): number | undefined {
  const line = world.kernel?.messages.find(
    (m) => m.text.includes(KILL_LINE) && m.text.includes(`process ${pid} `),
  );
  return line ? Math.floor(line.us / 1000) : undefined;
}

const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/** The sum of the file's memory limits, whatever the user wrote. */
const ceilingsOf = (fs: VirtualFS | undefined): number =>
  fs ? sumOfCeilings(ceilings(readFile(fs, COMPOSE_PATH), readFile(fs, ENV_PATH))) : 0;

export function act9Pieces(
  { world, events, layers, fs, progress }: Act9Input,
  nodes: MapNode[],
  frames: MapFrame[],
): void {
  const frees = events.filter((e): e is Free => e.type === 'memory.free');
  const shots = snapshots(events);
  const allRows = [...shots.values()].flat();
  const total = hostTotal(world, frees, allRows);

  // --- The boxes: bars from the last measurement, bursts from the events ---
  const current = new Map<string, Row>();
  const red = new Set<string>();
  for (const c of world.containers) {
    const box = nodes.find((n) => n.id === c.name);
    if (!box) continue;
    delete box.meter;
    delete box.burst;
    const rows = shots.get(c.name) ?? [];
    const last = rows.at(-1);
    const ooms = events.filter((e) => e.type === 'container.oom' && e.id === c.id);
    const lastOom = ooms.at(-1);
    if (lastOom && lastOom.type === 'container.oom') {
      box.burst = {
        label: lastOom.cause === 'server' ? SERVER_BURST : LOCAL_BURST,
        seq: ooms.length,
      };
    }
    if (!last) continue;
    if (last.id !== c.id || emptiedSince(events, last.id, last.index)) {
      // Emptied by a death or a recreation: no number until the next snapshot. A local OOM
      // proves the ceiling, so its mark stays.
      const limit = c.config.memoryLimit;
      box.meter = {
        label: 'sin medir',
        value: 0,
        ...(lastOom && last.id === c.id && limit > 0 ? { max: limit } : { scale: total }),
      };
      continue;
    }
    current.set(c.name, last);
    const delta = change(rows);
    if (delta?.red) red.add(c.name);
    const limited = last.limit > 0 && last.limit < total;
    const meter: MapMeter = limited
      ? {
          label: `${mib(last.memory)} MiB / ${mib(last.limit)} MiB`,
          value: last.memory,
          max: last.limit,
        }
      : { label: `${mib(last.memory)} MiB · sin límite`, value: last.memory, scale: total };
    const before = rows.length > 1 ? rows.at(-2) : undefined;
    if (before) meter.ghost = before.memory;
    if (delta) meter.chip = delta.chip;
    if (delta?.red) {
      meter.tone = 'error';
      box.tone = 'error';
    }
    box.meter = meter;
  }

  // --- The 14:52 replay, once the user read the kill line ---
  const kill = killShown(events);
  let replay: MapGauge['replay'];
  if (kill) {
    const at = killTime(world, kill.pid);
    const victim =
      at === undefined
        ? undefined
        : world.containers.find((c) => Math.abs(c.state.finishedAt - at) < 2000);
    const name =
      victim?.config.labels['com.docker.compose.service'] ?? victim?.name ?? 'el proceso';
    replay = {
      seq: kill.seq,
      label: at === undefined ? 'el OOM' : clock(at),
      segments: [
        { label: name, value: kill.rss, text: size(kill.rss), tone: 'error' },
        {
          label: 'el resto',
          value: Math.max(0, total - kill.rss),
          text: size(total - kill.rss),
          tone: 'muted',
        },
      ],
      free: 'sin lugar',
    };
    const box = victim && nodes.find((n) => n.id === victim.name);
    if (box) box.burst = { label: SERVER_BURST, seq: kill.seq };
  }

  // --- The host's memory gauge, from the last measurements ---
  const free = frees.at(-1);
  if (!free && current.size === 0 && !replay) return;
  const segments: MapGaugeSegment[] = [];
  let attributed = 0;
  for (const [name, row] of current) {
    const c = world.containers.find((x) => x.name === name);
    const label = c?.config.labels['com.docker.compose.service'] ?? name.replace(/^lumen-/, '');
    segments.push({
      label,
      value: row.memory,
      text: size(row.memory),
      ...(red.has(name) ? { tone: 'error' as const } : {}),
    });
    attributed += row.memory;
  }
  if (free) {
    segments.push({ label: 'sistema', value: free.system, text: size(free.system), tone: 'muted' });
    segments.push({
      label: 'caché de disco',
      value: free.cache,
      text: size(free.cache),
      reclaimable: true,
    });
    const inUse = free.total - free.free - free.cache;
    const unexplained = inUse - free.system - attributed;
    if (unexplained > NOISE) {
      segments.push({
        label: 'sin explicar',
        value: unexplained,
        text: size(unexplained),
        tone: 'warn',
        hatched: true,
      });
    }
  }
  const shown = layers.has('act9-ceilings') || (progress?.fired.includes(M94_HANDOVER) ?? false);
  const sum = shown ? ceilingsOf(fs) : 0;
  const gauge: MapGauge = {
    label: `Memoria · ${Math.round(total / 2 ** 30)} GB`,
    total,
    segments,
    free: free ? `${size(free.free)} libres` : 'lo libre, sin medir',
    ...(replay ? { replay } : {}),
    ...(sum > 0 ? { marker: { value: sum, label: `techos: ${inGb(sum)} GB` } } : {}),
  };
  const host = frames.find((f) => f.kind === 'host');
  if (host) host.gauges = [gauge, ...(host.gauges ?? [])];
}
