/**
 * `df` (GNU coreutils 9.4) on the server: the root filesystem from the disk model, the mounts an
 * Ubuntu 24.04 cloud VM has, and Docker's per-container mounts (one `overlay` with the running
 * container's root filesystem, one `shm`), which are views of the same disk or small tmpfs.
 *
 * Sizes are counted in 4 KiB blocks; `-h` rounds up in powers of 1024 (one decimal under 10) and
 * `Use%` is used ÷ (used + available), rounded up. Column widths as GNU computes them.
 */
import { lookup, normalizePath, simulatorMessage, type ExternalCommand } from '../shell';
import { humanSize } from '../shell/builtins/ls';
import { diskStatus } from './disk';
import { hostOf } from './memory';
import type { DockerWorld, SimEvent } from './types';

interface Row {
  source: string;
  /** Bytes. */
  size: number;
  used: number;
  avail: number;
  target: string;
  root?: boolean;
}

const KIB = 1024;
const MIB = 1024 * KIB;

/** Rounds to whole 4 KiB blocks, as statfs reports them. */
const blocks = (bytes: number) => Math.floor(bytes / 4096) * 4096;

/**
 * Every mount `df` lists, in the mount table's order. TODO(reference): the exact set, order and
 * sizes on an Ubuntu 24.04 cloud VM running Docker (C8-01).
 */
function mounts(world: DockerWorld): Row[] {
  const status = diskStatus(world);
  if (!status) return [];
  const memory = hostOf(world).memory;
  const tenth = blocks(memory / 10);
  const half = blocks(memory / 2);
  const rootRow = (source: string, target: string): Row => ({
    source,
    size: blocks(status.disk.size),
    used: blocks(status.disk.size) - blocks(status.free),
    avail: blocks(status.free),
    target,
  });
  const rows: Row[] = [
    { source: 'tmpfs', size: tenth, used: 1_150_976, avail: tenth - 1_150_976, target: '/run' },
    { ...rootRow(status.disk.device, '/'), root: true },
    { source: 'tmpfs', size: half, used: 0, avail: half, target: '/dev/shm' },
    { source: 'tmpfs', size: 5 * MIB, used: 0, avail: 5 * MIB, target: '/run/lock' },
    {
      source: '/dev/vda16',
      size: 923_156_480,
      used: 122_191_872,
      avail: 736_772_096,
      target: '/boot',
    },
    {
      source: '/dev/vda15',
      size: 109_422_592,
      used: 6_369_280,
      avail: 103_053_312,
      target: '/boot/efi',
    },
  ];
  const running = world.containers
    .filter((c) => c.state.status === 'running')
    .sort((a, b) => a.state.startedAt - b.state.startedAt || (a.id < b.id ? -1 : 1));
  for (const c of running) {
    rows.push(rootRow('overlay', `/var/lib/docker/rootfs/overlayfs/${c.id}`));
    rows.push({
      source: 'shm',
      size: 64 * MIB,
      used: 0,
      avail: 64 * MIB,
      target: `/var/lib/docker/containers/${c.id}/mounts/shm`,
    });
  }
  rows.push({
    source: 'tmpfs',
    size: tenth,
    used: 12_288,
    avail: tenth - 12_288,
    target: '/run/user/1000',
  });
  return rows;
}

/** The mount a path is on: the longest mount target that contains it. */
function mountOf(rows: Row[], path: string): Row | undefined {
  let best: Row | undefined;
  for (const row of rows) {
    const inside = row.target === '/' || path === row.target || path.startsWith(row.target + '/');
    if (inside && (!best || row.target.length > best.target.length)) best = row;
  }
  return best;
}

const percent = (row: Row): string => {
  const total = row.used + row.avail;
  if (total === 0) return '-';
  return `${Math.ceil((row.used * 100) / total)}%`;
};

/** GNU df's table: each column as wide as its widest cell (with GNU's minimum widths). */
function table(rows: Row[], human: boolean): string {
  const num = (bytes: number) => (human ? humanSize(bytes) : String(Math.ceil(bytes / KIB)));
  const header = [
    'Filesystem',
    human ? 'Size' : '1K-blocks',
    'Used',
    human ? 'Avail' : 'Available',
    'Use%',
    'Mounted on',
  ];
  const cells = [
    header,
    ...rows.map((r) => [r.source, num(r.size), num(r.used), num(r.avail), percent(r), r.target]),
  ];
  const minimum = [14, 5, 5, 5, 4, 0];
  const widths = minimum.map((min, i) =>
    Math.max(min, ...cells.map((row) => (row[i] ?? '').length)),
  );
  return cells
    .map((row) =>
      row
        .map((cell, i) => {
          if (i === row.length - 1) return cell;
          const width = widths[i] ?? 0;
          return i === 0 ? cell.padEnd(width) : cell.padStart(width);
        })
        .join(' '),
    )
    .map((line) => `${line}\n`)
    .join('');
}

/**
 * `df [-h] [FILE…]`. `world` gives the disk now; `events` gets `disk.df` when the root
 * filesystem was printed.
 */
export function dfCommand(getWorld: () => DockerWorld, events: SimEvent[]): ExternalCommand {
  return (args, _stdin, state) => {
    const fail = (text: string, exitCode = 1) => ({ state, stdout: '', stderr: text, exitCode });
    const world = getWorld();
    const all = mounts(world);
    if (!all.length) {
      return fail(
        simulatorMessage(
          'df existe en un servidor real, pero no está disponible en esta terminal simulada. Escribí help para ver los comandos que podés usar',
        ),
        127,
      );
    }
    let human = false;
    const operands: string[] = [];
    let options = true;
    for (const arg of args) {
      if (options && arg === '--') options = false;
      else if (options && (arg === '-h' || arg === '--human-readable')) human = true;
      else if (options && (arg === '-k' || arg === '--portability')) human = false;
      else if (options && arg.startsWith('-') && arg !== '-') {
        if (/^-[hk]+$/.test(arg)) {
          human = arg.lastIndexOf('h') > arg.lastIndexOf('k');
          continue;
        }
        return fail(simulatorMessage(`df ${arg} todavía no está disponible: probá con df -h`), 1);
      } else operands.push(arg);
    }
    let rows: Row[] = all;
    let stderr = '';
    let exitCode = 0;
    if (operands.length) {
      rows = [];
      for (const operand of operands) {
        const found = lookup(state.fs, state.cwd, operand, state.user);
        if (!found.ok) {
          const why =
            found.error === 'ENOENT'
              ? 'No such file or directory'
              : found.error === 'ENOTDIR'
                ? 'Not a directory'
                : 'Permission denied';
          stderr += `df: ${operand}: ${why}\n`;
          exitCode = 1;
          continue;
        }
        const row = mountOf(all, normalizePath(found.path));
        if (row) rows.push(row);
      }
    }
    const stdout = rows.length ? table(rows, human) : '';
    const root = rows.find((r) => r.root);
    if (root) events.push({ type: 'disk.df', size: root.size, used: root.used, free: root.avail });
    return {
      state,
      stdout,
      stderr,
      exitCode,
      // GNU df reports the operands it cannot stat first, then prints the table.
      output: [
        ...(stderr ? [{ stream: 'stderr' as const, text: stderr }] : []),
        ...(stdout ? [{ stream: 'stdout' as const, text: stdout }] : []),
      ],
    };
  };
}
