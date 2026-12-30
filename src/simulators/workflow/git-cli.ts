/**
 * `git` on the notebook, over a `Release`: what somebody types to see what they changed and to take
 * it to the repo. The rest says that it is not simulated. The layouts are git 2.43's.
 */
import type { FileChange, Project } from '../typescript/project';
import { diffProject } from '../typescript/project';
import type { LineOp } from '../typescript/runtime/line-diff';
import {
  applyChanges,
  branchFor,
  branchOf,
  canOpenPull,
  commit,
  everyChange,
  headOf,
  isBranchName,
  push,
  sha,
  short,
  stage,
  startBranch,
  unpushed,
} from './release';
import type { Commit, Release, WorkflowEvent } from './types';

export interface GitCall {
  release: Release;
  /** The files that can change, as they are on the disk, by their path in the repo. */
  files: Project;
  /** Where the command runs, from the root of the repo: `` or `api/src`. */
  cwd: string;
  author: { name: string; email: string };
  /** Authors of older commits, by the name that the commit has. */
  emails?: Readonly<Record<string, string>>;
  now: number;
  /** It goes to a terminal, and not to a pipe. */
  color: boolean;
}

export interface GitAnswer {
  output: string;
  exitCode: number;
  /** When something changed. */
  release?: Release;
  events?: WorkflowEvent[];
}

const say = (output: string, exitCode = 0): GitAnswer => ({ output, exitCode });
const notHere = (what: string): GitAnswer =>
  say(
    `simulador: \`git ${what}\` no está en este curso. Hay status, diff, log, branch, switch -c, add, commit y push.\n`,
    1,
  );

export function git(args: readonly string[], call: GitCall): GitAnswer {
  const [command = '', ...rest] = args;
  switch (command) {
    case '':
    case 'help':
    case '--help':
      return say(HELP);
    case '--version':
      return say('git version 2.43.0\n');
    case 'status':
      return status(rest, call);
    case 'diff':
      return diff(rest, call);
    case 'log':
      return log(rest, call);
    case 'branch':
      return branch(rest, call);
    case 'switch':
    case 'checkout':
      return start(command, rest, call);
    case 'add':
      return add(rest, call);
    case 'commit':
      return makeCommit(rest, call);
    case 'push':
      return pushBranch(rest, call);
    case 'pull':
    case 'fetch':
      return rest.length > 0 ? notHere(args.join(' ')) : upToDate(command, call);
    default:
      return notHere(args.join(' '));
  }
}

const HELP = `Lo que hay de git en este curso:

  git status              qué cambiaste
  git diff                qué líneas cambiaron
  git log --oneline       los últimos commits
  git branch              en qué rama estás
  git switch -c api/algo  crea una rama
  git add .               prepara los cambios
  git commit -m "api: …"  los guarda en tu rama
  git push                la sube al repo
`;

// --- Paths ---

/** `api/src/a.ts` as it is seen from `api`: `src/a.ts`. */
function relative(path: string, cwd: string): string {
  const [to, from] = [path.split('/'), cwd === '' ? [] : cwd.split('/')];
  let same = 0;
  while (same < from.length && from[same] === to[same]) same++;
  return [...from.slice(same).map(() => '..'), ...to.slice(same)].join('/');
}

function absolute(path: string, cwd: string): string {
  const parts = cwd === '' ? [] : cwd.split('/');
  for (const part of path.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}

/** The changed paths that these arguments name, or the one that names nothing. */
function select(
  args: readonly string[],
  paths: readonly string[],
  known: readonly string[],
  cwd: string,
): { paths: string[] } | { missing: string } {
  const found = new Set<string>();
  for (const arg of args) {
    const at = absolute(arg, cwd);
    const inside = (path: string) => at === '' || path === at || path.startsWith(`${at}/`);
    if (![...paths, ...known].some(inside)) return { missing: arg };
    paths.filter(inside).forEach((path) => found.add(path));
  }
  return { paths: [...found] };
}

const paint = (on: boolean, code: number) => (text: string) =>
  on ? `\x1b[${code}m${text}\x1b[m` : text;

// --- status ---

const KIND = {
  added: 'new file:   ',
  changed: 'modified:   ',
  removed: 'deleted:    ',
  renamed: 'renamed:    ',
};

/** The index, against the last commit; and the disk, against the index. */
function changesNow({ release, files }: GitCall) {
  const head = headOf(release);
  const index = applyChanges(head, release.staged);
  const work = diffProject(index, files).files.flatMap(
    (file): Pick<FileChange, 'path' | 'status' | 'lines'>[] =>
      // Git only sees a rename once both halves are in the index.
      file.status === 'renamed' && file.from
        ? [
            { path: file.from, status: 'removed', lines: [] },
            { path: file.path, status: 'added', lines: [] },
          ]
        : [file],
  );
  return {
    index,
    staged: diffProject(head, index).files,
    tracked: work.filter(({ status }) => status !== 'added'),
    untracked: work.filter(({ status }) => status === 'added').map(({ path }) => path),
  };
}

/** A folder where everything is new is one line, as in git. */
function folded(untracked: readonly string[], index: Project): string[] {
  const known = Object.keys(index);
  const names = untracked.map((path) => {
    const parts = path.split('/');
    for (let depth = 1; depth < parts.length; depth++) {
      const folder = `${parts.slice(0, depth).join('/')}/`;
      if (!known.some((one) => one.startsWith(folder))) return folder;
    }
    return path;
  });
  return [...new Set(names)];
}

function status(args: readonly string[], call: GitCall): GitAnswer {
  const { release, cwd, color } = call;
  const isShort = args.some((arg) => arg === '-s' || arg === '--short');
  if (args.some((arg) => !['-s', '--short'].includes(arg)))
    return notHere('status ' + args.join(' '));
  const { staged, tracked, untracked, index } = changesNow(call);
  const [green, red] = [paint(color, 32), paint(color, 31)];
  const news = folded(untracked, index).map((path) => relative(path, cwd));
  if (isShort) {
    const letter = { added: 'A', changed: 'M', removed: 'D', renamed: 'R' };
    const paths = [...new Set([...staged, ...tracked].map(({ path }) => path))].sort();
    const mark = (list: readonly { path: string; status: keyof typeof letter }[], path: string) => {
      const found = list.find((one) => one.path === path);
      return found ? letter[found.status] : ' ';
    };
    const lines = paths.map(
      (path) => `${green(mark(staged, path))}${red(mark(tracked, path))} ${relative(path, cwd)}`,
    );
    return say([...lines, ...news.map((path) => `${red('??')} ${path}`)].map(ended).join(''));
  }

  const ahead = unpushed(release).length;
  const { branch } = release;
  const isTracked = !branch || branch.commits.length > ahead;
  const name = branchOf(release);
  const parts = [`On branch ${name}\n`];
  if (isTracked && ahead > 0) {
    parts.push(
      `Your branch is ahead of 'origin/${name}' by ${ahead} commit${ahead === 1 ? '' : 's'}.\n  (use "git push" to publish your local commits)\n`,
    );
  } else if (isTracked) parts.push(`Your branch is up to date with 'origin/${name}'.\n`);
  if (staged.length > 0) {
    parts.push(
      '\nChanges to be committed:\n  (use "git restore --staged <file>..." to unstage)\n',
      ...staged.map(({ path, from, status: kind }) => {
        const names = from
          ? `${relative(from, cwd)} -> ${relative(path, cwd)}`
          : relative(path, cwd);
        return `\t${green(KIND[kind] + names)}\n`;
      }),
    );
  }
  if (tracked.length > 0) {
    parts.push(
      '\nChanges not staged for commit:\n  (use "git add <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)\n',
      ...tracked.map(({ path, status: kind }) => `\t${red(KIND[kind] + relative(path, cwd))}\n`),
    );
  }
  if (news.length > 0) {
    parts.push(
      '\nUntracked files:\n  (use "git add <file>..." to include in what will be committed)\n',
      ...news.map((path) => `\t${red(path)}\n`),
    );
  }
  if (staged.length === 0) {
    parts.push(
      tracked.length > 0
        ? '\nno changes added to commit (use "git add" and/or "git commit -a")\n'
        : news.length > 0
          ? '\nnothing added to commit but untracked files present (use "git add" to track)\n'
          : `${isTracked ? '\n' : ''}nothing to commit, working tree clean\n`,
    );
  }
  return say(parts.join(''));
}

const ended = (line: string) => `${line}\n`;

// --- diff ---

function diff(args: readonly string[], call: GitCall): GitAnswer {
  const { release, files, cwd, color } = call;
  const flags = args.filter((arg) => arg.startsWith('-') && arg !== '--');
  const rest = args.filter((arg) => !arg.startsWith('-'));
  const known = ['--staged', '--cached', '--stat'];
  if (flags.some((flag) => !known.includes(flag))) return notHere('diff ' + args.join(' '));
  const { index } = changesNow(call);
  const head = headOf(release);
  const [ref] = rest;
  const from =
    ref === 'main' || ref === 'origin/main' ? release.main : ref === 'HEAD' ? head : undefined;
  const paths = from ? rest.slice(1) : rest;
  const isStaged = flags.some((flag) => flag !== '--stat');
  const [before, after] = isStaged ? [from ?? head, index] : [from ?? index, files];
  const shown = diffProject(before, after).files.filter(
    // Untracked files are not in a diff of the disk.
    ({ path, status: kind }) => isStaged || kind !== 'added' || path in index,
  );
  const chosen =
    paths.length === 0
      ? { paths: shown.map(({ path }) => path) }
      : select(
          paths,
          shown.map(({ path }) => path),
          Object.keys(files),
          cwd,
        );
  if ('missing' in chosen)
    return say(
      `fatal: ambiguous argument '${chosen.missing}': unknown revision or path not in the working tree.\n`,
      128,
    );
  const picked = shown.filter(({ path }) => chosen.paths.includes(path));
  if (flags.includes('--stat')) return say(statOf(picked));
  return say(picked.map((file) => patch(file, before, after, color)).join(''));
}

function statOf(files: readonly FileChange[]): string {
  if (files.length === 0) return '';
  const width = Math.max(...files.map(({ path }) => path.length));
  const lines = files.map(
    ({ path, added, removed }) =>
      ` ${path.padEnd(width)} | ${added + removed} ${'+'.repeat(Math.min(added, 30))}${'-'.repeat(Math.min(removed, 30))}\n`,
  );
  return lines.join('') + totals(files);
}

function totals(files: readonly FileChange[]): string {
  const [added, removed] = [
    files.reduce((sum, file) => sum + file.added, 0),
    files.reduce((sum, file) => sum + file.removed, 0),
  ];
  const parts = [
    `${files.length} file${files.length === 1 ? '' : 's'} changed`,
    ...(added > 0 ? [`${added} insertion${added === 1 ? '' : 's'}(+)`] : []),
    ...(removed > 0 ? [`${removed} deletion${removed === 1 ? '' : 's'}(-)`] : []),
  ];
  return ` ${parts.join(', ')}\n`;
}

const CONTEXT = 3;

function patch(file: FileChange, before: Project, after: Project, color: boolean): string {
  const { path, from = path, status: kind, lines } = file;
  const [bold, cyan] = [paint(color, 1), paint(color, 36)];
  const id = (text: string | undefined) => (text === undefined ? '0000000' : short(sha(text)));
  const header = [
    `diff --git a/${from} b/${path}`,
    ...(kind === 'added' ? ['new file mode 100644'] : []),
    ...(kind === 'removed' ? ['deleted file mode 100644'] : []),
    ...(kind === 'renamed'
      ? ['similarity index 100%', `rename from ${from}`, `rename to ${path}`]
      : [
          `index ${id(before[from])}..${id(after[path])}${kind === 'changed' ? ' 100644' : ''}`,
          `--- ${kind === 'added' ? '/dev/null' : `a/${from}`}`,
          `+++ ${kind === 'removed' ? '/dev/null' : `b/${path}`}`,
        ]),
  ];
  const paintLine = ({ kind: op, text }: LineOp) =>
    op === 'added'
      ? paint(color, 32)(`+${text}`)
      : op === 'removed'
        ? paint(color, 31)(`-${text}`)
        : ` ${text}`;
  const body = hunks(lines).flatMap(({ title, ops }) => [cyan(title), ...ops.map(paintLine)]);
  return [...header.map(bold), ...body].map(ended).join('');
}

function hunks(lines: readonly LineOp[]): { title: string; ops: LineOp[] }[] {
  const near = lines.map((_, i) =>
    lines.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some(({ kind }) => kind !== 'same'),
  );
  const found: { title: string; ops: LineOp[] }[] = [];
  let [old, now] = [1, 1];
  let open: { old: number; now: number; ops: LineOp[] } | null = null;
  const close = () => {
    if (!open) return;
    const count = (without: LineOp['kind']) =>
      open?.ops.filter(({ kind }) => kind !== without).length ?? 0;
    const side = (from: number, size: number) =>
      size === 1 ? `${from}` : `${size === 0 ? from - 1 : from},${size}`;
    found.push({
      title: `@@ -${side(open.old, count('added'))} +${side(open.now, count('removed'))} @@`,
      ops: open.ops,
    });
    open = null;
  };
  lines.forEach((op, i) => {
    if (near[i]) {
      open ??= { old, now, ops: [] };
      open.ops.push(op);
    } else close();
    if (op.kind !== 'added') old++;
    if (op.kind !== 'removed') now++;
  });
  close();
  return found;
}

// --- log and branch ---

function log(args: readonly string[], call: GitCall): GitAnswer {
  const { release, author, emails = {}, color } = call;
  let max = Infinity;
  let isShort = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    const count = /^-(?:n\s*)?(\d+)$/.exec(arg)?.[1] ?? (arg === '-n' ? args[++i] : undefined);
    if (arg === '--oneline') isShort = true;
    else if (count !== undefined && /^\d+$/.test(count)) max = Number(count);
    else return notHere('log ' + args.join(' '));
  }
  const yellow = paint(color, 33);
  const own = [...(release.branch?.commits ?? [])].reverse();
  const all: Commit[] = [...own, ...release.log];
  const pushed = own.find(({ pushedAt }) => pushedAt !== null);
  const refs = (one: Commit): string => {
    const names = [
      ...(one === all[0] ? [`HEAD -> ${branchOf(release)}`] : []),
      ...(one === pushed ? [`origin/${branchOf(release)}`] : []),
      ...(one === release.log[0] ? ['origin/main', ...(own.length > 0 ? ['main'] : [])] : []),
    ];
    return names.length > 0 ? yellow(` (${names.join(', ')})`) : '';
  };
  const lines = all.slice(0, max).map((one) => {
    const [subject = ''] = one.message.split('\n');
    if (isShort) return `${yellow(short(one.sha))}${refs(one)} ${subject}\n`;
    const name = one.author === author.name ? author.name : one.author;
    const email = one.author === author.name ? author.email : (emails[one.author] ?? '');
    return [
      `${yellow(`commit ${one.sha}`)}${refs(one)}`,
      `Author: ${name} <${email}>`,
      `Date:   ${dateOf(one.at)}`,
      '',
      ...one.message.split('\n').map((line) => `    ${line}`),
      '',
    ]
      .map(ended)
      .join('');
  });
  return say(lines.join(isShort ? '' : '\n').replace(/\n\n$/, '\n'));
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The story's time is the one of the office, written as if it were UTC. */
function dateOf(ms: number): string {
  const date = new Date(ms);
  const time = date.toISOString().slice(11, 19);
  return `${DAYS[date.getUTCDay()]} ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()} ${time} ${date.getUTCFullYear()} -0300`;
}

function branch(args: readonly string[], { release, color }: GitCall): GitAnswer {
  const name = branchOf(release);
  if (args.length === 1 && args[0] === '--show-current') return say(`${name}\n`);
  if (args.length > 0) return notHere('branch ' + args.join(' '));
  const green = paint(color, 32);
  return say(name === 'main' ? `* ${green('main')}\n` : `* ${green(name)}\n  main\n`);
}

// --- What changes something ---

function start(command: string, args: readonly string[], { release }: GitCall): GitAnswer {
  const [flag = '', name = '', ...more] = args;
  const creates = flag === (command === 'switch' ? '-c' : '-b');
  if (!creates || more.length > 0) return notHere([command, ...args].join(' '));
  if (!isBranchName(name))
    return name === 'main'
      ? say("fatal: a branch named 'main' already exists\n", 128)
      : say(`fatal: '${name}' is not a valid branch name\n`, 128);
  if (release.branch)
    return say(
      `simulador: ya estás en \`${release.branch.name}\`. En este curso se trabaja en una rama por vez.\n`,
      1,
    );
  return {
    ...say(`Switched to a new branch '${name}'\n`),
    release: startBranch(release, name),
  };
}

function add(args: readonly string[], call: GitCall): GitAnswer {
  const { release, files, cwd } = call;
  const all = args.some((arg) => ['-A', '--all'].includes(arg));
  const paths = args.filter((arg) => !arg.startsWith('-'));
  if (args.some((arg) => arg.startsWith('-') && !['-A', '--all'].includes(arg)))
    return notHere('add ' + args.join(' '));
  if (!all && paths.length === 0)
    return say("Nothing specified, nothing added.\nhint: Maybe you wanted to say 'git add .'?\n");
  const changed = Object.keys(everyChange(release, files));
  const known = [...Object.keys(files), ...Object.keys(headOf(release))];
  const chosen = all ? { paths: changed } : select(paths, changed, known, cwd);
  if ('missing' in chosen)
    return say(`fatal: pathspec '${chosen.missing}' did not match any files\n`, 128);
  return { ...say(''), release: stage(release, files, chosen.paths) };
}

function makeCommit(args: readonly string[], call: GitCall): GitAnswer {
  const { release, files, author, now } = call;
  let all = false;
  const messages: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '-a' || arg === '--all') all = true;
    else if (arg === '-m' || arg === '-am' || arg === '--message') {
      all ||= arg === '-am';
      const next = args[++i];
      if (next === undefined) return say("error: switch `m' requires a value\n", 129);
      messages.push(next);
    } else return notHere('commit ' + args.join(' '));
  }
  if (messages.length === 0)
    return say(
      'simulador: acá no se abre el editor del mensaje. Escribilo en la línea: git commit -m "api: qué cambia"\n',
      1,
    );
  const message = messages.join('\n\n').trim();
  if (message === '') return say('Aborting commit due to empty commit message.\n', 1);

  const { staged, tracked, untracked } = changesNow(call);
  const taken = all
    ? stage(
        release,
        files,
        tracked.map(({ path }) => path),
      ).staged
    : {};
  const changes = { ...release.staged, ...taken };
  if (staged.length === 0 && Object.keys(changes).length === 0) {
    if (tracked.length + untracked.length === 0)
      return say(`On branch ${branchOf(release)}\nnothing to commit, working tree clean\n`, 1);
    return { ...status([], call), exitCode: 1 };
  }
  if (!release.branch)
    return say(
      `pre-commit: en Lumen no se commitea en main. Creá tu rama y probá de nuevo:\n  git switch -c ${branchFor(message)}\n`,
      1,
    );
  const head = headOf(release);
  const made = commit({ ...release, branch: release.branch }, changes, {
    message,
    author: author.name,
    now,
  });
  if (!made) return say('nothing to commit, working tree clean\n', 1);
  const { files: diffs } = diffProject(head, applyChanges(head, changes));
  const [subject = ''] = message.split('\n');
  const modes = diffs.flatMap(({ path, status: kind }) =>
    kind === 'added'
      ? [` create mode 100644 ${path}\n`]
      : kind === 'removed'
        ? [` delete mode 100644 ${path}\n`]
        : [],
  );
  return {
    ...say(
      `[${release.branch.name} ${short(made.commit.sha)}] ${subject}\n${totals(diffs)}${modes.join('')}`,
    ),
    release: made.release,
  };
}

function pushBranch(args: readonly string[], { release, now }: GitCall): GitAnswer {
  const name = branchOf(release);
  const rest = args.filter(
    (arg) => !['-u', '--set-upstream', 'origin', name, 'HEAD'].includes(arg),
  );
  if (rest.length > 0) return notHere('push ' + args.join(' '));
  if (!release.branch || release.branch.commits.length === 0 || unpushed(release).length === 0)
    return say('Everything up-to-date\n');
  const { branch: own } = release;
  const before = own.commits.findLast(({ pushedAt }) => pushedAt !== null);
  const next = push(release, now);
  const last = next.release.branch?.commits.at(-1)?.sha ?? '';
  const objects = 3 + 4 * unpushed(release).length;
  const { url, name: repo } = release.repo;
  const remote = canOpenPull(next.release)
    ? `remote: \nremote: Para abrir la pull request:\nremote:   ${url}/${repo}/pulls/nueva\nremote: \n`
    : '';
  const ref = before
    ? `   ${short(before.sha)}..${short(last)}  ${name} -> ${name}\n`
    : ` * [new branch]      ${name} -> ${name}\nbranch '${name}' set up to track 'origin/${name}'.\n`;
  return {
    ...next,
    ...say(
      `Enumerating objects: ${objects}, done.\nWriting objects: 100% (${objects}/${objects}), done.\n${remote}To ${url.replace('https://', 'git@')}:${repo}.git\n${ref}`,
    ),
  };
}

function upToDate(command: string, { release }: GitCall): GitAnswer {
  if (command === 'fetch') return say('');
  return release.branch && release.branch.commits.length === unpushed(release).length
    ? say(
        `There is no tracking information for the current branch.\nPlease specify which branch you want to merge with.\n`,
        1,
      )
    : say('Already up to date.\n');
}
