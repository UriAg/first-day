/**
 * `rm`, `wc` and `date`: what Act 6 needs to check and clean up a backup (GNU coreutils 9.4,
 * Ubuntu 24.04).
 */
import { has, parseOpts, quoteAlways, simulatorMessage, type Builtin } from '../command';
import {
  byteLength,
  canAccess,
  lookup,
  modeBits,
  ownerOf,
  parentPath,
  removeNode,
  sizeOf,
} from '../fs';
import type { FsNode, ShellState } from '../types';
import { keyboardStdinMessage } from './cat';

/** The path is under a read-only mount (a container's `:ro` bind). */
function readOnly(state: ShellState, path: string): boolean {
  return (state.readOnly ?? []).some((root) => path === root || path.startsWith(root + '/'));
}

/**
 * `rm [-f] FILE…`: files only (`-r` is not simulated). Removing needs write permission on the
 * folder, and in a sticky one (`/tmp`) owning the file.
 */
export const rm: Builtin = (args, ctx, io) => {
  const opts = parseOpts(
    args,
    {
      name: 'rm',
      flags: 'fv',
      known: 'dfiIrRv',
      usage: "Try 'rm --help' for more information.\n",
      usageExit: 1,
    },
    io,
  );
  if (!opts.ok) return { exitCode: opts.exitCode };
  const force = has(opts.parsed, 'f');
  const verbose = has(opts.parsed, 'v');
  const { operands } = opts.parsed;
  if (operands.length === 0) {
    if (force) return { exitCode: 0 };
    io.err("rm: missing operand\nTry 'rm --help' for more information.\n");
    return { exitCode: 1 };
  }
  let state = ctx.state;
  let exitCode = 0;
  for (const name of operands) {
    const cannot = (why: string) => {
      io.err(`rm: cannot remove ${quoteAlways(name)}: ${why}\n`);
      exitCode = 1;
    };
    const found = lookup(state.fs, state.cwd, name, state.user);
    if (!found.ok) {
      if (!(force && found.error === 'ENOENT')) {
        cannot(
          found.error === 'ENOENT'
            ? 'No such file or directory'
            : found.error === 'ENOTDIR'
              ? 'Not a directory'
              : 'Permission denied',
        );
      }
      continue;
    }
    if (found.node.kind === 'dir') {
      cannot('Is a directory');
      continue;
    }
    if (found.node.managed !== undefined) {
      io.err(simulatorMessage(found.node.managed));
      exitCode = 1;
      continue;
    }
    const parent = lookup(state.fs, '/', parentPath(found.path), 'root');
    const folder = parent.ok ? parent.node : undefined;
    if (readOnly(state, found.path)) {
      cannot('Read-only file system');
      continue;
    }
    if (
      (state.managed ?? []).some((root) => found.path === root || found.path.startsWith(root + '/'))
    ) {
      io.err(
        simulatorMessage(
          'los archivos de datos de MySQL los maneja el servidor: el simulador no deja escribirlos ni borrarlos a mano',
        ),
      );
      exitCode = 1;
      continue;
    }
    const sticky = folder !== undefined && (modeBits(folder) & 0o1000) !== 0;
    const allowed =
      state.user === 'root' ||
      (folder !== undefined &&
        canAccess(folder, state.user, 'w') &&
        (!sticky || ownerOf(found.node) === state.user || ownerOf(folder) === state.user));
    if (!allowed) {
      cannot('Permission denied');
      continue;
    }
    state = { ...state, fs: removeNode(state.fs, found.path) };
    if (verbose) io.out(`removed ${quoteAlways(name)}\n`);
  }
  return { exitCode, state };
};

interface Counts {
  lines: number;
  words: number;
  bytes: number;
}

function count(text: string, bytes?: number): Counts {
  const lines = (text.match(/\n/g) ?? []).length;
  const words = text.split(/\s+/).filter((w) => w !== '').length;
  return { lines, words, bytes: bytes ?? byteLength(text) };
}

/**
 * `wc [-l] [-w] [-c] [FILE…]`, with GNU's column widths: a single count of a single input is
 * printed as is; otherwise every column is as wide as the digits of the files' total size (at
 * least 7 when one input is not a regular file).
 */
export const wc: Builtin = (args, ctx, io) => {
  const opts = parseOpts(
    args,
    {
      name: 'wc',
      flags: 'lwc',
      known: 'clLmw',
      usage: "Try 'wc --help' for more information.\n",
      usageExit: 1,
    },
    io,
  );
  if (!opts.ok) return { exitCode: opts.exitCode };
  const { parsed } = opts;
  let wanted = (['l', 'w', 'c'] as const).filter((f) => has(parsed, f));
  if (wanted.length === 0) wanted = ['l', 'w', 'c'];
  const files = parsed.operands.length > 0 ? parsed.operands : ['-'];
  const rows: { counts: Counts; label: string }[] = [];
  let exitCode = 0;
  let stdinUsed = false;
  let total = 0;
  for (const file of files) {
    if (file === '-') {
      if (ctx.stdin === null) {
        io.err(keyboardStdinMessage('wc', 'wc -l archivo'));
        return { exitCode: 2 };
      }
      stdinUsed = true;
      rows.push({ counts: count(ctx.stdin), label: parsed.operands.length ? '-' : '' });
      continue;
    }
    const found = lookup(ctx.state.fs, ctx.state.cwd, file, ctx.state.user);
    if (!found.ok) {
      io.err(
        `wc: ${file}: ${found.error === 'ENOENT' ? 'No such file or directory' : found.error === 'ENOTDIR' ? 'Not a directory' : 'Permission denied'}\n`,
      );
      exitCode = 1;
      continue;
    }
    const node: FsNode = found.node;
    if (node.kind === 'dir') {
      io.err(`wc: ${file}: Is a directory\n`);
      rows.push({ counts: { lines: 0, words: 0, bytes: 0 }, label: file });
      exitCode = 1;
      continue;
    }
    if (!canAccess(node, ctx.state.user, 'r')) {
      io.err(`wc: ${file}: Permission denied\n`);
      exitCode = 1;
      continue;
    }
    total += sizeOf(node);
    rows.push({ counts: count(node.content, node.size), label: file });
  }
  if (rows.length > 1) {
    const sum = rows.reduce(
      (a, r) => ({
        lines: a.lines + r.counts.lines,
        words: a.words + r.counts.words,
        bytes: a.bytes + r.counts.bytes,
      }),
      { lines: 0, words: 0, bytes: 0 },
    );
    rows.push({ counts: sum, label: 'total' });
  }
  const single = wanted.length === 1 && files.length === 1;
  const width = single ? 1 : Math.max(String(total).length, stdinUsed ? 7 : 1);
  const key = { l: 'lines', w: 'words', c: 'bytes' } as const;
  for (const row of rows) {
    const cols = wanted.map((f) => String(row.counts[key[f]]).padStart(width));
    io.out(`${cols.join(' ')}${row.label ? ` ${row.label}` : ''}\n`);
  }
  return { exitCode };
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

/** `date [-u] [+FORMAT]` in UTC (the servers' zone). */
export const date: Builtin = (args, ctx, io) => {
  const now = ctx.state.now;
  const operands = args.filter((a) => a !== '-u' && a !== '--utc');
  const option = operands.find((a) => a.startsWith('-'));
  if (option !== undefined) {
    io.err(
      simulatorMessage(`date ${option} todavía no está disponible: probá con date o date +%F`),
    );
    return { exitCode: 1 };
  }
  if (now === undefined) {
    io.err(simulatorMessage('date no sabe la hora en esta terminal'));
    return { exitCode: 1 };
  }
  const d = new Date(now);
  const fields: Record<string, string> = {
    Y: String(d.getUTCFullYear()),
    m: two(d.getUTCMonth() + 1),
    d: two(d.getUTCDate()),
    e: String(d.getUTCDate()).padStart(2, ' '),
    H: two(d.getUTCHours()),
    M: two(d.getUTCMinutes()),
    S: two(d.getUTCSeconds()),
    a: DAYS[d.getUTCDay()] ?? '',
    b: MONTHS[d.getUTCMonth()] ?? '',
    s: String(Math.floor(now / 1000)),
    Z: 'UTC',
    '%': '%',
  };
  fields.F = `${fields.Y}-${fields.m}-${fields.d}`;
  fields.T = `${fields.H}:${fields.M}:${fields.S}`;
  const [format, ...extra] = operands;
  if (extra.length) {
    io.err(
      `date: extra operand ${quoteAlways(extra[0] ?? '')}\nTry 'date --help' for more information.\n`,
    );
    return { exitCode: 1 };
  }
  if (format === undefined) {
    io.out(`${fields.a} ${fields.b} ${fields.e} ${fields.T} UTC ${fields.Y}\n`);
    return { exitCode: 0 };
  }
  if (!format.startsWith('+')) {
    io.err(
      simulatorMessage(`cambiar la hora con date todavía no está disponible: probá con date +%F`),
    );
    return { exitCode: 1 };
  }
  let out = '';
  const spec = format.slice(1);
  for (let i = 0; i < spec.length; i++) {
    const ch = spec[i] ?? '';
    if (ch !== '%') {
      out += ch;
      continue;
    }
    const letter = spec[++i] ?? '';
    const value = fields[letter];
    if (value === undefined) {
      io.err(
        simulatorMessage(
          `date: el formato %${letter} todavía no está disponible: probá con %F, %Y, %m, %d, %H, %M, %S o %T`,
        ),
      );
      return { exitCode: 1 };
    }
    out += value;
  }
  io.out(`${out}\n`);
  return { exitCode: 0 };
};
