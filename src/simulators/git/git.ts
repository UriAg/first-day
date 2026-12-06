/**
 * `git` on a host with working copies (`GitWorld`): `pull` (fast-forward), `log`, `status`,
 * `rev-parse` and `show --stat`, with git's own layouts. Everything else answers that it is not
 * simulated. Pure: the command returns the new filesystem and the new git world.
 *
 * TODO(reference): capture C4-08 (`git pull`, `git log`, `git status` on prod-01's git); the
 * layouts follow git 2.43 (Ubuntu 24.04) as the script writes them.
 */
import { lookup, normalizePath, removeNode, simulatorMessage, writeFile } from '../shell';
import type { OutputChunk, ShellState, VirtualFS } from '../shell';
import type { GitCommit, GitRepo, GitStat, GitWorld } from './types';

export interface GitResult {
  fs: VirtualFS;
  git: GitWorld | undefined;
  output: OutputChunk[];
  exitCode: number;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** git's default date: `Thu Dec 11 08:40:12 2025 +0000`. */
export function gitDate(ms: number): string {
  const d = new Date(ms);
  const time = [d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${time} ${d.getUTCFullYear()} +0000`;
}

const NOT_A_REPO = 'fatal: not a git repository (or any of the parent directories): .git\n';

/** The working copy that contains `cwd`, if any. */
export function repoAt(git: GitWorld | undefined, cwd: string): GitRepo | undefined {
  return git?.repos
    .filter((r) => cwd === r.path || cwd.startsWith(r.path + '/'))
    .sort((a, b) => b.path.length - a.path.length)[0];
}

/** Commits from `tip` back to (not including) `stop`, newest first. */
function ancestry(git: GitWorld, tip: string, stop?: string): GitCommit[] {
  const list: GitCommit[] = [];
  let sha: string | undefined = tip;
  while (sha && sha !== stop) {
    const commit: GitCommit | undefined = git.commits[sha];
    if (!commit) break;
    list.push(commit);
    sha = commit.parent;
  }
  return list;
}

const short = (sha: string) => sha.slice(0, 7);

/** `user@host:path.git` → `host:path`, as `From …` shows it. */
function remoteDisplay(url: string): string {
  return url.replace(/^[^@]+@/, '').replace(/\.git$/, '');
}

/** Lines added and removed between two texts (a line diff by longest common subsequence). */
export function lineChanges(
  before: string,
  after: string,
): { insertions: number; deletions: number } {
  const split = (t: string) => (t === '' ? [] : t.replace(/\n$/, '').split('\n'));
  const a = split(before);
  const b = split(after);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const row = dp[i] as number[];
      row[j] =
        a[i] === b[j]
          ? (dp[i + 1]?.[j + 1] ?? 0) + 1
          : Math.max(dp[i + 1]?.[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const common = dp[0]?.[0] ?? 0;
  return { insertions: b.length - common, deletions: a.length - common };
}

/** git's `--stat` block: one line per file, the summary, then the mode lines. */
export function formatStat(stat: GitStat): string {
  const files = [...stat.files].sort((x, y) => (x.path < y.path ? -1 : 1));
  const nameWidth = Math.max(0, ...files.map((f) => f.path.length));
  const totals = files.map((f) => f.insertions + f.deletions);
  const countWidth = String(Math.max(0, ...totals)).length;
  // git scales the bars to fit 80 columns.
  const room = Math.max(10, 80 - nameWidth - countWidth - 6);
  const max = Math.max(0, ...totals);
  const scale = max > room ? room / max : 1;
  let text = '';
  for (const f of files) {
    const total = f.insertions + f.deletions;
    const plus = Math.round(f.insertions * scale);
    const minus = Math.round(f.deletions * scale);
    text += ` ${f.path.padEnd(nameWidth)} | ${String(total).padStart(countWidth)} ${'+'.repeat(plus)}${'-'.repeat(minus)}\n`;
  }
  const ins = files.reduce((n, f) => n + f.insertions, 0);
  const del = files.reduce((n, f) => n + f.deletions, 0);
  const parts = [`${files.length} file${files.length === 1 ? '' : 's'} changed`];
  if (ins > 0 || del === 0) parts.push(`${ins} insertion${ins === 1 ? '' : 's'}(+)`);
  if (del > 0) parts.push(`${del} deletion${del === 1 ? '' : 's'}(-)`);
  text += ` ${parts.join(', ')}\n`;
  for (const m of stat.modes) text += ` ${m}\n`;
  return text;
}

// --- colors (git's defaults when stdout is a terminal) ---

const ESC = '\x1b';
const yellow = (t: string, on: boolean) => (on ? `${ESC}[33m${t}${ESC}[m` : t);

function decoration(repo: GitRepo, sha: string, color: boolean): string {
  const parts: string[] = [];
  const head = repo.head === sha;
  if (head) {
    parts.push(
      color
        ? `${ESC}[1;36mHEAD -> ${ESC}[m${ESC}[1;32m${repo.branch}${ESC}[m`
        : `HEAD -> ${repo.branch}`,
    );
  }
  if (repo.fetched === sha) {
    const name = `origin/${repo.branch}`;
    parts.push(color ? `${ESC}[1;31m${name}${ESC}[m` : name);
  }
  if (parts.length === 0) return '';
  if (!color) return ` (${parts.join(', ')})`;
  return ` ${ESC}[33m(${ESC}[m${parts.join(`${ESC}[33m, ${ESC}[m`)}${ESC}[33m)${ESC}[m`;
}

function fullEntry(repo: GitRepo, c: GitCommit, color: boolean): string {
  const [subject = '', ...body] = c.message.split('\n');
  const lines = [subject, ...body].map((l) => (l ? `    ${l}` : ''));
  return (
    `${yellow(`commit ${c.sha}`, color)}${decoration(repo, c.sha, color)}\n` +
    `Author: ${c.author.name} <${c.author.email}>\n` +
    `Date:   ${gitDate(c.date)}\n\n` +
    lines.join('\n') +
    '\n'
  );
}

// --- subcommands ---

interface Ctx {
  git: GitWorld;
  repo: GitRepo;
  fs: VirtualFS;
  now: number;
  color: boolean;
  out: OutputChunk[];
}

const write = (ctx: Ctx, stream: 'stdout' | 'stderr', text: string) => {
  const last = ctx.out[ctx.out.length - 1];
  if (last?.stream === stream) last.text += text;
  else ctx.out.push({ stream, text });
};

/** `-n 5`, `-n5`, `-5`, `--max-count=5`, `--max-count 5`. */
function parseCount(args: string[], i: number): { count: number; next: number } | undefined {
  const arg = args[i] ?? '';
  let value: string | undefined;
  let next = i;
  if (/^-\d+$/.test(arg)) value = arg.slice(1);
  else if (arg === '-n' || arg === '--max-count') value = args[(next = i + 1)];
  else if (/^-n\d+$/.test(arg)) value = arg.slice(2);
  else if (arg.startsWith('--max-count=')) value = arg.slice(12);
  else return undefined;
  if (value === undefined || !/^\d+$/.test(value)) return undefined;
  return { count: Number(value), next };
}

function log(ctx: Ctx, args: string[]): number {
  let oneline = false;
  let count = Infinity;
  let rev = 'HEAD';
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--oneline') {
      oneline = true;
      continue;
    }
    const parsed = parseCount(args, i);
    if (parsed) {
      count = parsed.count;
      i = parsed.next;
      continue;
    }
    if (arg.startsWith('-')) {
      write(ctx, 'stderr', simulatorMessage(`git log ${arg} todavía no está disponible`));
      return 1;
    }
    rev = arg;
  }
  const tip = resolveRev(ctx, rev);
  if (!tip) {
    write(
      ctx,
      'stderr',
      `fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'\n`,
    );
    return 128;
  }
  const commits = ancestry(ctx.git, tip).slice(0, count);
  if (oneline) {
    for (const c of commits) {
      const subject = c.message.split('\n')[0] ?? '';
      write(
        ctx,
        'stdout',
        `${yellow(short(c.sha), ctx.color)}${decoration(ctx.repo, c.sha, ctx.color)} ${subject}\n`,
      );
    }
    return 0;
  }
  write(ctx, 'stdout', commits.map((c) => fullEntry(ctx.repo, c, ctx.color)).join('\n'));
  return 0;
}

function resolveRev(ctx: Ctx, rev: string): string | undefined {
  if (rev === 'HEAD' || rev === ctx.repo.branch) return ctx.repo.head;
  if (rev === `origin/${ctx.repo.branch}`) return ctx.repo.fetched;
  if (/^[0-9a-f]{4,40}$/.test(rev)) {
    const known = ancestry(ctx.git, ctx.repo.fetched).concat(ancestry(ctx.git, ctx.repo.head));
    return known.find((c) => c.sha.startsWith(rev))?.sha;
  }
  return undefined;
}

function revParse(ctx: Ctx, args: string[]): number {
  let shortened = false;
  const revs: string[] = [];
  for (const arg of args) {
    if (arg === '--short') shortened = true;
    else if (arg.startsWith('-')) {
      write(ctx, 'stderr', simulatorMessage(`git rev-parse ${arg} todavía no está disponible`));
      return 1;
    } else revs.push(arg);
  }
  for (const rev of revs) {
    const sha = resolveRev(ctx, rev);
    if (!sha) {
      write(ctx, 'stdout', `${rev}\n`);
      write(
        ctx,
        'stderr',
        `fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'\n`,
      );
      return 128;
    }
    write(ctx, 'stdout', `${shortened ? short(sha) : sha}\n`);
  }
  return 0;
}

function status(ctx: Ctx, args: string[]): number {
  if (args.length) {
    write(
      ctx,
      'stderr',
      simulatorMessage(`git status ${args.join(' ')} todavía no está disponible`),
    );
    return 1;
  }
  const { repo } = ctx;
  const behind = ancestry(ctx.git, repo.fetched, repo.head).length;
  let text = `On branch ${repo.branch}\n`;
  if (behind === 0) text += `Your branch is up to date with 'origin/${repo.branch}'.\n`;
  else {
    text += `Your branch is behind 'origin/${repo.branch}' by ${behind} commit${behind === 1 ? '' : 's'}, and can be fast-forwarded.\n  (use "git pull" to update your local branch)\n`;
  }
  text += '\nnothing to commit, working tree clean\n';
  write(ctx, 'stdout', text);
  return 0;
}

function readAt(fs: VirtualFS, path: string): string | null {
  const found = lookup(fs, '/', path, 'root');
  return found.ok && found.node.kind === 'file' ? found.node.content : null;
}

function pull(ctx: Ctx, args: string[]): number {
  if (args.length) {
    write(ctx, 'stderr', simulatorMessage(`git pull ${args.join(' ')} todavía no está disponible`));
    return 1;
  }
  const { repo } = ctx;
  const remote = ctx.git.remotes.find((r) => r.url === repo.remoteUrl);
  if (!remote) {
    write(
      ctx,
      'stderr',
      simulatorMessage(`el remoto ${repo.remoteUrl} no existe en este escenario`),
    );
    return 1;
  }
  if (remote.tip !== repo.fetched) {
    write(
      ctx,
      'stderr',
      `From ${remoteDisplay(remote.url)}\n   ${short(repo.fetched)}..${short(remote.tip)}  ${remote.branch.padEnd(10)} -> origin/${repo.branch}\n`,
    );
  }
  const fetched = remote.tip;
  const incoming = ancestry(ctx.git, fetched, repo.head).reverse();
  if (incoming.length === 0) {
    ctx.git = replaceRepo(ctx.git, { ...repo, fetched });
    write(ctx, 'stdout', 'Already up to date.\n');
    return 0;
  }
  // Fast-forward: write each commit's files in order; the stat covers the whole range.
  const totals = new Map<string, { before: string | null; after: string | null; mode: string }>();
  let fs = ctx.fs;
  const commits = { ...ctx.git.commits };
  for (const commit of incoming) {
    const stat: GitStat = { files: [], modes: [] };
    for (const [rel, change] of Object.entries(commit.changes)) {
      const abs = `${repo.path}/${rel}`;
      const before = readAt(fs, abs);
      const mode = change.mode ?? '100644';
      const prior = totals.get(rel);
      totals.set(rel, { before: prior ? prior.before : before, after: change.content, mode });
      const counted = lineChanges(before ?? '', change.content ?? '');
      stat.files.push({ path: rel, ...counted });
      if (before === null && change.content !== null) stat.modes.push(`create mode ${mode} ${rel}`);
      if (before !== null && change.content === null) stat.modes.push(`delete mode ${mode} ${rel}`);
      fs =
        change.content === null
          ? removeNode(fs, abs)
          : writeFile(
              fs,
              abs,
              change.content,
              {
                mtime: ctx.now,
                owner: repo.owner,
                group: repo.owner,
                mode: mode.slice(-3),
              },
              { mtime: ctx.now, owner: repo.owner, group: repo.owner },
            );
    }
    commits[commit.sha] = { ...commit, stat: commit.stat ?? stat };
  }
  const stat: GitStat = { files: [], modes: [] };
  for (const [rel, t] of totals) {
    stat.files.push({ path: rel, ...lineChanges(t.before ?? '', t.after ?? '') });
    if (t.before === null && t.after !== null) stat.modes.push(`create mode ${t.mode} ${rel}`);
    if (t.before !== null && t.after === null) stat.modes.push(`delete mode ${t.mode} ${rel}`);
  }
  stat.modes.sort((a, b) => (a.split(' ')[3] ?? '').localeCompare(b.split(' ')[3] ?? ''));
  write(
    ctx,
    'stdout',
    `Updating ${short(repo.head)}..${short(fetched)}\nFast-forward\n${formatStat(stat)}`,
  );
  ctx.fs = fs;
  ctx.git = replaceRepo({ ...ctx.git, commits }, { ...repo, head: fetched, fetched });
  return 0;
}

function replaceRepo(git: GitWorld, repo: GitRepo): GitWorld {
  return { ...git, repos: git.repos.map((r) => (r.path === repo.path ? repo : r)) };
}

function show(ctx: Ctx, args: string[]): number {
  let stat = false;
  let rev = 'HEAD';
  for (const arg of args) {
    if (arg === '--stat') stat = true;
    else if (arg.startsWith('-')) {
      write(ctx, 'stderr', simulatorMessage(`git show ${arg} todavía no está disponible`));
      return 1;
    } else rev = arg;
  }
  if (!stat) {
    write(
      ctx,
      'stderr',
      simulatorMessage('git show sin --stat todavía no está disponible: probá git show --stat'),
    );
    return 1;
  }
  if (rev.includes(':')) {
    write(
      ctx,
      'stderr',
      simulatorMessage(`git show ${rev} (un archivo de otro commit) todavía no está disponible`),
    );
    return 1;
  }
  const sha = resolveRev(ctx, rev);
  const commit = sha ? ctx.git.commits[sha] : undefined;
  if (!commit) {
    write(
      ctx,
      'stderr',
      `fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'\n`,
    );
    return 128;
  }
  if (!commit.stat) {
    write(
      ctx,
      'stderr',
      simulatorMessage(`los cambios del commit ${short(commit.sha)} no están en este escenario`),
    );
    return 1;
  }
  write(ctx, 'stdout', `${fullEntry(ctx.repo, commit, ctx.color)}\n${formatStat(commit.stat)}`);
  return 0;
}

const SUBCOMMANDS: Record<string, (ctx: Ctx, args: string[]) => number> = {
  log,
  'rev-parse': revParse,
  status,
  pull,
  show,
};

/**
 * Runs `git <args>` in `state.cwd`. `stdoutIsTTY` turns on git's colors.
 */
export function git(
  args: string[],
  state: ShellState,
  world: GitWorld | undefined,
  now: number,
  stdoutIsTTY: boolean,
): GitResult {
  const out: OutputChunk[] = [];
  const done = (exitCode: number, ctx?: Ctx): GitResult => ({
    fs: ctx?.fs ?? state.fs,
    git: ctx?.git ?? world,
    output: ctx?.out ?? out,
    exitCode,
  });
  const [sub, ...rest] = args;
  if (sub === undefined || sub === '--help' || sub === 'help') {
    out.push({
      stream: 'stdout',
      text: simulatorMessage(
        'la ayuda de git todavía no está disponible. En este escenario podés usar git log, git status, git pull, git rev-parse y git show --stat',
      ),
    });
    return done(sub === undefined ? 1 : 0);
  }
  if (sub === '--version' || sub === 'version') {
    out.push({ stream: 'stdout', text: 'git version 2.43.0\n' });
    return done(0);
  }
  const repo = repoAt(world, normalizePath(state.cwd));
  if (!world || !repo) {
    out.push({ stream: 'stderr', text: NOT_A_REPO });
    return done(128);
  }
  const command = SUBCOMMANDS[sub];
  if (!command) {
    out.push({
      stream: 'stderr',
      text: simulatorMessage(`git ${sub} todavía no está disponible.`),
    });
    return done(1);
  }
  const ctx: Ctx = { git: world, repo, fs: state.fs, now, color: stdoutIsTTY, out };
  return done(command(ctx, rest), ctx);
}

/** The remote got `sha` pushed to its branch (a world effect: someone else's push). */
export function pushCommit(world: GitWorld, url: string, sha: string): GitWorld {
  return {
    ...world,
    remotes: world.remotes.map((r) => (r.url === url ? { ...r, tip: sha } : r)),
  };
}

/** The commit `HEAD` is at in the working copy that contains `path`. */
export function headAt(world: GitWorld | undefined, path: string): string | undefined {
  return repoAt(world, path)?.head;
}
