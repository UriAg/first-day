/**
 * `truncate -s SIZE FILE…` (GNU coreutils 9.4): sets each file's size (`-s 0` empties it),
 * creating it unless `-c`. Shrinking keeps the first bytes; growing adds zeros (counted, not
 * shown).
 */
import { has, parseOpts, quoteAlways, simulatorMessage, type Builtin } from '../command';
import { byteLength, canAccess, lookup, normalizePath, parentPath, writeFile } from '../fs';
import type { ShellState } from '../types';

const TRY = "Try 'truncate --help' for more information.\n";

/** Sizes as coreutils reads them: a number with an optional unit (`K` = 1024, `KB` = 1000). */
function parseSize(text: string): number | undefined {
  const match = /^(\d+)([KMGT])?(B|iB)?$/i.exec(text);
  if (!match) return undefined;
  const power = ' KMGT'.indexOf((match[2] ?? ' ').toUpperCase());
  const base = match[3]?.toUpperCase() === 'B' ? 1000 : 1024;
  return Number(match[1]) * base ** Math.max(0, power);
}

const underReadOnly = (state: ShellState, path: string): boolean =>
  (state.readOnly ?? []).some((root) => path === root || path.startsWith(root + '/'));

export const truncate: Builtin = (args, ctx, io) => {
  const opts = parseOpts(
    args,
    { name: 'truncate', flags: 'c', withArg: 's', known: 'cors', usage: TRY, usageExit: 1 },
    io,
  );
  if (!opts.ok) return { exitCode: opts.exitCode };
  const sizeText = opts.parsed.opts.filter((o) => o.flag === 's').pop()?.value;
  if (sizeText === undefined) {
    io.err(`truncate: you must specify either '--size' or '--reference'\n${TRY}`);
    return { exitCode: 1 };
  }
  const size = parseSize(sizeText);
  if (size === undefined) {
    io.err(`truncate: Invalid number: ${quoteAlways(sizeText)}\n`);
    return { exitCode: 1 };
  }
  if (opts.parsed.operands.length === 0) {
    io.err(`truncate: missing file operand\n${TRY}`);
    return { exitCode: 1 };
  }
  const noCreate = has(opts.parsed, 'c');
  let state = ctx.state;
  let exitCode = 0;
  for (const name of opts.parsed.operands) {
    const cannot = (why: string) => {
      io.err(`truncate: cannot open ${quoteAlways(name)} for writing: ${why}\n`);
      exitCode = 1;
    };
    const mtime = state.now !== undefined ? { mtime: state.now } : {};
    const found = lookup(state.fs, state.cwd, name, state.user);
    if (!found.ok) {
      if (found.error !== 'ENOENT') {
        cannot(found.error === 'ENOTDIR' ? 'Not a directory' : 'Permission denied');
        continue;
      }
      if (noCreate) continue;
      const path = normalizePath(name, state.cwd);
      const parent = lookup(state.fs, state.cwd, parentPath(path), state.user);
      if (!parent.ok || parent.node.kind !== 'dir') {
        cannot(
          !parent.ok && parent.error === 'EACCES'
            ? 'Permission denied'
            : 'No such file or directory',
        );
        continue;
      }
      if (underReadOnly(state, path)) {
        cannot('Read-only file system');
        continue;
      }
      if (!canAccess(parent.node, state.user, 'w')) {
        cannot('Permission denied');
        continue;
      }
      if (parent.node.managed !== undefined) {
        io.err(simulatorMessage(parent.node.managed));
        exitCode = 1;
        continue;
      }
      const meta = { mode: '644', owner: state.user, group: state.user, ...mtime };
      state = { ...state, fs: writeFile(state.fs, path, '', meta, {}, size || undefined) };
      continue;
    }
    const node = found.node;
    if (node.kind === 'dir') {
      cannot('Is a directory');
      continue;
    }
    if (node.managed !== undefined) {
      io.err(simulatorMessage(node.managed));
      exitCode = 1;
      continue;
    }
    if (underReadOnly(state, found.path)) {
      cannot('Read-only file system');
      continue;
    }
    if (!canAccess(node, state.user, 'w')) {
      cannot('Permission denied');
      continue;
    }
    const kept = new TextDecoder().decode(new TextEncoder().encode(node.content).slice(0, size));
    const exact = size === byteLength(kept) && node.size === undefined;
    const stated = exact || size === 0 ? undefined : size;
    state = { ...state, fs: writeFile(state.fs, found.path, kept, mtime, {}, stated) };
  }
  return { exitCode, state };
};
