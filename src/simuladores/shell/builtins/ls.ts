import { has, parseOpts, quoteAlways, type Builtin } from '../command';
import {
  blocksOf,
  canAccess,
  groupOf,
  lookup,
  modeBits,
  mtimeOf,
  ownerOf,
  sizeOf,
  type FsError,
} from '../fs';
import type { FsNode, ShellState } from '../types';

interface Entry {
  name: string;
  node: FsNode;
}

interface Options {
  all: boolean;
  almostAll: boolean;
  long: boolean;
  oneColumn: boolean;
  human: boolean;
  reverse: boolean;
  directory: boolean;
  sort: 'name' | 'time' | 'size';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Fecha de `ls -l` para archivos recientes, en UTC: `Dec  3 10:15`. */
export function formatDate(ms: number): string {
  const d = new Date(ms);
  const day = String(d.getUTCDate()).padStart(2, ' ');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${MONTHS[d.getUTCMonth()] ?? '???'} ${day} ${hh}:${mm}`;
}

/** Permisos como `drwxr-xr-x`, incluidos setuid, setgid y sticky. */
export function modeString(node: FsNode): string {
  const bits = modeBits(node);
  const triplet = (shift: number, special: boolean, specialChar: string) => {
    const r = bits & (4 << shift) ? 'r' : '-';
    const w = bits & (2 << shift) ? 'w' : '-';
    const xBit = (bits & (1 << shift)) !== 0;
    const x = special ? (xBit ? specialChar : specialChar.toUpperCase()) : xBit ? 'x' : '-';
    return r + w + x;
  };
  return (
    (node.kind === 'dir' ? 'd' : '-') +
    triplet(6, (bits & 0o4000) !== 0, 's') +
    triplet(3, (bits & 0o2000) !== 0, 's') +
    triplet(0, (bits & 0o1000) !== 0, 't')
  );
}

/** Tamaño con `-h`, como coreutils: base 1024, redondeo hacia arriba, un decimal si es < 10. */
export function humanSize(bytes: number): string {
  if (bytes < 1024) return String(bytes);
  const units = ['K', 'M', 'G', 'T', 'P'];
  let value = bytes;
  let unit = -1;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  if (value < 10) {
    const rounded = Math.ceil(value * 10) / 10;
    if (rounded < 10) return `${rounded.toFixed(1)}${units[unit] ?? ''}`;
  }
  const rounded = Math.ceil(value);
  if (rounded >= 1024 && unit < units.length - 1) return `1.0${units[unit + 1] ?? ''}`;
  return `${rounded}${units[unit] ?? ''}`;
}

function nlinkOf(node: FsNode): number {
  if (node.kind === 'file') return 1;
  return 2 + Object.values(node.children).filter((c) => c.kind === 'dir').length;
}

function sortEntries<T extends Entry>(entries: T[], opts: Options): T[] {
  const byName = (a: T, b: T) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const sorted = [...entries].sort((a, b) => {
    if (opts.sort === 'time') return mtimeOf(b.node) - mtimeOf(a.node) || byName(a, b);
    if (opts.sort === 'size') return sizeOf(b.node) - sizeOf(a.node) || byName(a, b);
    return byName(a, b);
  });
  return opts.reverse ? sorted.reverse() : sorted;
}

// TODO(referencia): capturar `ls`, `ls -la` y `ls -lh` reales en /srv/lumen para comparar columnas,
// orden (depende del locale) y la línea `total`.
/**
 * Columnas como GNU ls en una terminal: llena por columnas, con dos espacios de separación, y
 * elige la mayor cantidad de columnas cuyo ancho total sea menor que el de la terminal.
 */
export function formatColumns(names: string[], width: number): string {
  const n = names.length;
  if (n === 0) return '';
  const maxCols = Math.max(1, Math.min(Math.floor(width / 3), n));
  let bestCols = 1;
  let bestWidths: number[] = [Math.max(...names.map((s) => s.length))];
  for (let cols = 2; cols <= maxCols; cols++) {
    const rows = Math.ceil(n / cols);
    const widths = new Array<number>(cols).fill(0);
    names.forEach((name, i) => {
      const col = Math.floor(i / rows);
      const len = name.length + (col === cols - 1 ? 0 : 2);
      widths[col] = Math.max(widths[col] ?? 0, len);
    });
    if (widths.reduce((a, b) => a + b, 0) < width) {
      bestCols = cols;
      bestWidths = widths;
    }
  }
  const rows = Math.ceil(n / bestCols);
  let out = '';
  for (let row = 0; row < rows; row++) {
    for (let col = 0, idx = row; idx < n; col++, idx += rows) {
      const name = names[idx] ?? '';
      const last = idx + rows >= n;
      out += last ? name : name.padEnd(bestWidths[col] ?? name.length);
    }
    out += '\n';
  }
  return out;
}

function formatLong(entries: Entry[], opts: Options): string {
  const rows = entries.map(({ name, node }) => ({
    mode: modeString(node),
    links: String(nlinkOf(node)),
    owner: ownerOf(node),
    group: groupOf(node),
    size: opts.human ? humanSize(sizeOf(node)) : String(sizeOf(node)),
    date: formatDate(mtimeOf(node)),
    name,
  }));
  const w = (key: 'links' | 'owner' | 'group' | 'size') =>
    Math.max(0, ...rows.map((r) => r[key].length));
  const [links, owner, group, size] = [w('links'), w('owner'), w('group'), w('size')];
  return rows
    .map(
      (r) =>
        `${r.mode} ${r.links.padStart(links)} ${r.owner.padEnd(owner)} ${r.group.padEnd(group)} ${r.size.padStart(size)} ${r.date} ${r.name}\n`,
    )
    .join('');
}

function formatEntries(entries: Entry[], opts: Options, ctx: { tty: boolean; width: number }) {
  if (opts.long) return formatLong(entries, opts);
  const names = entries.map((e) => e.name);
  if (opts.oneColumn || !ctx.tty) return names.map((n) => n + '\n').join('');
  return formatColumns(names, ctx.width);
}

function dirEntries(state: ShellState, path: string, node: FsNode, opts: Options): Entry[] {
  if (node.kind !== 'dir') return [];
  const entries: Entry[] = Object.entries(node.children)
    .filter(([name]) => opts.all || opts.almostAll || !name.startsWith('.'))
    .map(([name, child]) => ({ name, node: child }));
  if (opts.all) {
    const parent = lookup(state.fs, '/', path + '/..', 'root');
    entries.push({ name: '.', node }, { name: '..', node: parent.ok ? parent.node : node });
  }
  return entries;
}

const ACCESS_ERROR: Record<FsError, string> = {
  ENOENT: 'No such file or directory',
  ENOTDIR: 'Not a directory',
  EACCES: 'Permission denied',
};

export const ls: Builtin = (args, ctx, io) => {
  const parsed = parseOpts(
    args,
    {
      name: 'ls',
      flags: 'aAdhlrStC1',
      known: 'aAbBcCdDfFgGhHiIklLmnNopqQrRsStTuUvwxXZ1',
      usage: "Try 'ls --help' for more information.\n",
      usageExit: 2,
    },
    io,
  );
  if (!parsed.ok) return { exitCode: parsed.exitCode };
  const p = parsed.parsed;

  const opts: Options = {
    all: has(p, 'a'),
    almostAll: has(p, 'A'),
    long: false,
    oneColumn: false,
    human: has(p, 'h'),
    reverse: has(p, 'r'),
    directory: has(p, 'd'),
    sort: 'name',
  };
  // El formato lo define la última opción que aparece (-l, -1 o -C), como en GNU.
  for (const { flag } of p.opts) {
    if (flag === 'l') [opts.long, opts.oneColumn] = [true, false];
    if (flag === '1') [opts.long, opts.oneColumn] = [false, true];
    if (flag === 'C') [opts.long, opts.oneColumn] = [false, false];
  }
  if (has(p, 'S')) opts.sort = 'size';
  else if (has(p, 't')) opts.sort = 'time';

  const state = ctx.state;
  const columns = Number.parseInt(state.env['COLUMNS'] ?? '', 10);
  const fmt = {
    tty: ctx.stdoutIsTTY,
    width: Number.isFinite(columns) && columns > 0 ? columns : 80,
  };
  const operands = p.operands.length > 0 ? p.operands : ['.'];

  let exitCode = 0;
  const files: Entry[] = [];
  const dirs: (Entry & { path: string })[] = [];
  for (const operand of operands) {
    const found = lookup(state.fs, state.cwd, operand, state.user);
    if (!found.ok) {
      io.err(`ls: cannot access ${quoteAlways(operand)}: ${ACCESS_ERROR[found.error]}\n`);
      exitCode = 2;
      continue;
    }
    if (found.node.kind === 'dir' && !opts.directory) {
      dirs.push({ name: operand, path: found.path, node: found.node });
    } else {
      files.push({ name: operand, node: found.node });
    }
  }

  let printed = false;
  if (files.length > 0) {
    io.out(formatEntries(sortEntries(files, opts), opts, fmt));
    printed = true;
  }

  const showHeaders = operands.length > 1 || files.length > 0;
  for (const dir of sortEntries(dirs, opts)) {
    if (!canAccess(dir.node, state.user, 'r')) {
      io.err(`ls: cannot open directory ${quoteAlways(dir.name)}: Permission denied\n`);
      exitCode = 2;
      continue;
    }
    if (showHeaders) {
      io.out(`${printed ? '\n' : ''}${dir.name}:\n`);
    }
    printed = true;
    const entries = sortEntries(dirEntries(state, dir.path, dir.node, opts), opts);
    if (opts.long) {
      const total = entries.reduce((sum, e) => sum + blocksOf(e.node), 0);
      io.out(`total ${opts.human && total > 0 ? humanSize(total * 1024) : total}\n`);
    }
    io.out(formatEntries(entries, opts, fmt));
  }
  return { exitCode };
};
