/**
 * `du` (GNU coreutils 9.4, Ubuntu 24.04): disk usage of files and folders, in 1 KiB blocks of an
 * ext4 filesystem with 4 KiB blocks (a file of 1 byte takes 4.0K). `-h` rounds up in powers of
 * 1024 like `ls -h`. A folder it cannot read still counts itself and the command exits 1; `-x`
 * does not go into other filesystems mounted below (a container's root filesystem).
 */
import { parseOpts, quoteAlways, simulatorMessage, type Builtin } from '../command';
import { canAccess, lookup, sizeOf } from '../fs';
import type { DirNode, FsNode } from '../types';
import { humanSize } from './ls';

const BLOCK = 4096;

/** Bytes `du` counts for the node itself (blocks used), not what is below it. */
export function ownBytes(node: FsNode): number {
  if (node.kind === 'file') return Math.ceil(sizeOf(node) / BLOCK) * BLOCK;
  // A tmpfs mount point (a container's /dev/shm) uses no blocks.
  if (node.mount === 'shm' || node.mount === 'tmpfs') return 0;
  return BLOCK + Math.ceil((node.hiddenBytes ?? 0) / BLOCK) * BLOCK;
}

/**
 * Bytes a whole tree takes on its own filesystem (what `du -sx` adds up), with no permission
 * checks: for the simulators (a disk's used space).
 */
export function treeBytes(node: FsNode, oneFileSystem = true): number {
  if (node.kind === 'file') return ownBytes(node);
  let total = ownBytes(node);
  for (const child of Object.values(node.children)) {
    if (oneFileSystem && child.kind === 'dir' && child.mount !== undefined) continue;
    total += treeBytes(child, oneFileSystem);
  }
  return total;
}

/** GNU's long options, as the short ones the parser knows. */
function shortOptions(args: string[]): string[] | string {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--') {
      out.push(...args.slice(i));
      break;
    }
    if (!arg.startsWith('--')) {
      out.push(arg);
      continue;
    }
    const [name = '', value] = arg.slice(2).split(/=(.*)/s);
    if (name === 'max-depth') {
      const v = value ?? args[++i];
      if (v === undefined) return "du: option '--max-depth' requires an argument\n";
      out.push('-d', v);
    } else if (name === 'summarize') out.push('-s');
    else if (name === 'human-readable') out.push('-h');
    else if (name === 'one-file-system') out.push('-x');
    else if (name === 'total') out.push('-c');
    else if (name === 'all') out.push('-a');
    else return simulatorMessage(`du ${arg} todavía no está disponible`);
  }
  return out;
}

/**
 * `du --help` (GNU coreutils 9.4, Ubuntu 24.04), cut to the options the simulator runs: the real
 * one lists about thirty (playtest 2026-12-19: `-a` was only findable by guessing).
 * TODO(reference): the wording, against a real Ubuntu 24.04 `du --help`.
 */
const DU_HELP = `Usage: du [OPTION]... [FILE]...
  or:  du [OPTION]... --files0-from=F
Summarize device usage of the set of FILEs, recursively for directories.

Mandatory arguments to long options are mandatory for short options too.
  -a, --all             write counts for all files, not just directories
  -c, --total           produce a grand total
  -d, --max-depth=N     print the total for a directory (or file, with --all)
                          only if it is N or fewer levels below the command
                          line argument;  --max-depth=0 is the same as
                          --summarize
  -h, --human-readable  print sizes in human readable format (e.g., 1K 234M 2G)
  -k                    like --block-size=1K
  -s, --summarize       display only a total for each argument
  -x, --one-file-system    skip directories on different file systems
      --help        display this help and exit
`;

export const du: Builtin = (args, ctx, io) => {
  if (args.includes('--help')) {
    io.out(DU_HELP);
    io.err(simulatorMessage('ayuda resumida: solo las opciones que hay en esta terminal'));
    return { exitCode: 0 };
  }
  const translated = shortOptions(args);
  if (typeof translated === 'string') {
    io.err(translated);
    return { exitCode: 1 };
  }
  const parsed = parseOpts(
    translated,
    {
      name: 'du',
      flags: 'shxcak',
      withArg: 'd',
      known: '0abBcdDhHkLlmPsStxX',
      usage: "Try 'du --help' for more information.\n",
      usageExit: 1,
    },
    io,
  );
  if (!parsed.ok) return { exitCode: parsed.exitCode };
  const p = parsed.parsed;
  const flag = (f: string) => p.opts.some((o) => o.flag === f);
  const human = p.opts.reduce(
    (h, o) => (o.flag === 'h' ? true : o.flag === 'k' ? false : h),
    false,
  );
  const depthText = p.opts.filter((o) => o.flag === 'd').pop()?.value;
  let maxDepth = Infinity;
  if (depthText !== undefined) {
    if (!/^\d+$/.test(depthText)) {
      io.err(`du: invalid maximum depth ${quoteAlways(depthText)}\n`);
      io.err("Try 'du --help' for more information.\n");
      return { exitCode: 1 };
    }
    maxDepth = Number(depthText);
  }
  if (flag('s')) {
    if (depthText !== undefined && maxDepth !== 0) {
      io.err(`du: warning: summarizing conflicts with --max-depth=${maxDepth}\n`);
      io.err("Try 'du --help' for more information.\n");
      return { exitCode: 1 };
    }
    maxDepth = 0;
  }
  if (flag('a') && flag('s')) {
    io.err('du: cannot both summarize and show all entries\n');
    io.err("Try 'du --help' for more information.\n");
    return { exitCode: 1 };
  }
  const all = flag('a');
  const oneFs = flag('x');
  const { state } = ctx;
  const format = (bytes: number) => (human ? humanSize(bytes) : String(Math.ceil(bytes / 1024)));
  let exitCode = 0;
  let grand = 0;

  // Every line names what it measured by its absolute path too (see `MeasuredLine`).
  const print = (bytes: number, path: string, absolute: string) => {
    const line = `${format(bytes)}\t${path}`;
    io.out(`${line}\n`);
    ctx.measured?.push({ path: absolute, line });
  };
  const child = (parent: string, name: string) =>
    parent === '/' ? `/${name}` : `${parent}/${name}`;

  const visit = (node: FsNode, path: string, absolute: string, depth: number): number => {
    if (node.kind === 'file') {
      const bytes = ownBytes(node);
      if (all && depth <= maxDepth && depth > 0) print(bytes, path, absolute);
      return bytes;
    }
    let total = ownBytes(node);
    if (!canAccess(node, state.user, 'r') || !canAccess(node, state.user, 'x')) {
      io.err(`du: cannot read directory ${quoteAlways(path)}: Permission denied\n`);
      exitCode = 1;
    } else {
      for (const name of Object.keys(node.children).sort()) {
        const below = (node as DirNode).children[name] as FsNode;
        if (oneFs && below.kind === 'dir' && below.mount !== undefined) continue;
        total += visit(below, child(path, name), child(absolute, name), depth + 1);
      }
    }
    if (depth <= maxDepth) print(total, path, absolute);
    return total;
  };

  const operands = p.operands.length ? p.operands : ['.'];
  for (const operand of operands) {
    const found = lookup(state.fs, state.cwd, operand, state.user);
    if (!found.ok) {
      const why =
        found.error === 'ENOENT'
          ? 'No such file or directory'
          : found.error === 'ENOTDIR'
            ? 'Not a directory'
            : 'Permission denied';
      io.err(`du: cannot access ${quoteAlways(operand)}: ${why}\n`);
      exitCode = 1;
      continue;
    }
    const shown = operand.length > 1 ? operand.replace(/\/+$/, '') || '/' : operand;
    if (found.node.kind === 'file') {
      const bytes = ownBytes(found.node);
      print(bytes, operand, found.path);
      grand += bytes;
      continue;
    }
    grand += visit(found.node, shown, found.path, 0);
  }
  if (flag('c')) io.out(`${format(grand)}\ttotal\n`);
  return { exitCode };
};
