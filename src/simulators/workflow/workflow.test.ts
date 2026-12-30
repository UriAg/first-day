import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advance,
  answeredInChat,
  answerReview,
  ciResults,
  commit,
  createRelease,
  DevTerminal,
  discard,
  everyChange,
  git,
  headOf,
  mergePull,
  openPull,
  openPullRequest,
  push,
  reviewAgain,
  settleRun,
  startBranch,
  type Checked,
  type DevHost,
  type Release,
  type Verdict,
} from '.';
import type { Project } from '../typescript/project';

const START: Project = { 'api/src/a.ts': 'one\ntwo\nthree\n', 'api/src/b.ts': 'b\n' };
const CHANGED: Project = { ...START, 'api/src/a.ts': 'one\n2\nthree\n' };
const NEW: Project = { ...CHANGED, 'api/src/rules/cap.ts': 'cap\n' };
const T0 = Date.UTC(2027, 0, 14, 9);
const PASSES: Checked = { status: 'done', inside: 'api/', errors: [], tests: [] };
const APPROVED: Verdict = { kind: 'approved', summary: 'Va.' };

const fresh = (): Release =>
  createRelease({
    repo: { name: 'lumen/lumen', url: 'https://git.x', site: 'https://x', service: 'api' },
    files: START,
    log: [
      {
        sha: 'a'.repeat(40),
        message: 'api: antes',
        author: 'Nico',
        at: 0,
        changes: {},
        pushedAt: 0,
      },
    ],
    deployedAt: 0,
    nextPull: 7,
  });

function pushed(from: Release, files: Project, now: number): Release {
  const branch = from.branch ? from : startBranch(from, 'api/x');
  const made = commit(branch, everyChange(branch, files), {
    message: 'api: x',
    author: 'dev',
    now,
  });
  if (!made) throw new Error('Nothing to commit');
  return push(made.release, now).release;
}
const opened = () =>
  openPullRequest(
    pushed(fresh(), CHANGED, T0),
    { title: 'api: x', description: '', author: 'dev', reviewer: 'Marina' },
    T0,
  ).release;
const settled = (release: Release, verdict: Verdict, checked = PASSES, now = T0): Release => {
  const sha = openPull(release)?.runs.at(-1)?.sha ?? '';
  return settleRun(release, sha, ciResults(checked), verdict, now);
};
const reloaded = (release: Release) => JSON.parse(JSON.stringify(release)) as Release;

describe('a pull request', () => {
  it('goes step by step to production, and any point of it can be saved', () => {
    let release = settled(opened(), APPROVED);
    const seen: string[] = [];
    for (let now = T0; now < T0 + 60_000; now += 1_000) {
      const next = advance(reloaded(release), now);
      release = next.release;
      seen.push(...next.events.map(({ type }) => type));
      const isDeployed = seen.includes('deployed');
      expect(release.production.files).toEqual(isDeployed ? CHANGED : START);
    }
    expect(seen).toEqual(['ci.finished', 'review.approved', 'deployed']);
    expect(release).toMatchObject({ branch: null, main: CHANGED });
    expect(release.log[0]?.message).toBe('api: x (#7)');
  });

  it('waits for what the code gives, and gives the same at once as second by second', () => {
    const waiting = opened();
    expect(advance(waiting, T0 + 60_000)).toEqual({ release: waiting, events: [] });
    const { events } = advance(settled(waiting, APPROVED), T0 + 60_000);
    expect(events.map(({ type }) => type)).toEqual(['ci.finished', 'review.approved', 'deployed']);
  });

  it('with an error stops in the CI, and nobody reads it', () => {
    const error = { file: 'src/a.ts', line: 2, column: 1, endLine: 2, endColumn: 2, code: 2304 };
    const broken: Checked = { ...PASSES, errors: [{ ...error, message: 'No name' }] };
    const { release, events } = advance(settled(opened(), APPROVED, broken), T0 + 60_000);
    expect(events).toEqual([{ type: 'ci.finished', number: 7, ok: false, failed: 'types' }]);
    const [run] = openPull(release)?.runs ?? [];
    expect(run?.steps[0]?.log).toContain('api/src/a.ts(2,1): error TS2304: No name');
    expect(openPull(release)?.reviews).toEqual([]);
  });

  it('keeps the notes with their lines when another push changes them', () => {
    const notes = [{ id: 'n', file: 'api/src/a.ts', line: 2, text: 'Mm.' }];
    const verdict: Verdict = { kind: 'changes', summary: 'No.', notes };
    const rejected = advance(settled(opened(), verdict), T0 + 30_000).release;
    const again = pushed(rejected, NEW, T0 + 40_000);
    const pull = openPull(again);
    expect(pull?.reviews[0]?.notes[0]?.lines).toEqual([
      { number: 1, text: 'one' },
      { number: 2, text: '2' },
    ]);
    expect(pull).toMatchObject({ head: NEW, commits: [{}, {}], runs: [{}, { result: 'running' }] });
    // The answer about the version before is late.
    expect(settleRun(again, pull?.runs[0]?.sha ?? '', [], APPROVED, T0)).toBe(again);
    expect(openPull(reviewAgain(rejected, T0 + 40_000))?.runs).toHaveLength(2);
  });

  it('a push in the middle of a run cancels it', () => {
    const pull = openPull(pushed(opened(), NEW, T0 + 1_000));
    expect(pull?.runs.map(({ result }) => result)).toEqual(['cancelled', 'running']);
  });

  it('a question holds the approval until it has its answer, there or in the chat', () => {
    const options = [
      { id: 'no', text: 'No' },
      { id: 'yes', text: 'Sí', correct: true },
    ];
    const chat: Verdict = { kind: 'question', id: 'b', summary: '¿B?', then: APPROVED };
    const verdict: Verdict = { kind: 'question', id: 'a', summary: '¿A?', options, then: chat };
    let { release } = advance(settled(opened(), verdict), T0 + 60_000);
    expect(openPull(release)?.reviews).toHaveLength(1);
    const wrong = answerReview(release, 'no', T0 + 61_000);
    expect(wrong.events).toEqual([]);
    expect(advance(wrong.release, T0 + 90_000).events).toEqual([]);
    ({ release } = answerReview(wrong.release, 'yes', T0 + 91_000));
    ({ release } = advance(release, T0 + 99_000));
    expect(advance(release, T0 + 200_000).events).toEqual([]);
    ({ release } = answeredInChat(release, 'b', T0 + 201_000));
    expect(advance(release, T0 + 300_000).events.at(-1)?.type).toBe('deployed');
  });

  it('its author merges it, if the reviewer leaves it to them', () => {
    const { release } = advance(settled(opened(), { ...APPROVED, merges: 'author' }), T0 + 60_000);
    expect(openPull(release)?.canMerge).toBe(true);
    const merged = mergePull(release, T0 + 61_000);
    expect(merged.pulls[0]).toMatchObject({ status: 'merged', mergedBy: 'dev' });
    expect(advance(merged, T0 + 80_000).events).toMatchObject([{ type: 'deployed' }]);
  });

  it('is closed with its branch when the mission starts again', () => {
    const release = discard(opened(), T0);
    expect(release).toMatchObject({ branch: null, pulls: [{ status: 'closed' }] });
    expect(headOf(release)).toEqual(START);
    expect(advance(release, T0 + 60_000).events).toEqual([]);
  });
});

const COLORS = new RegExp(`${String.fromCharCode(27)}\\[\\d*m`, 'g');

/** The notebook, with no judge and no course. */
function notebook(files: Project = NEW) {
  let release = fresh();
  let running = false;
  const host: DevHost = {
    disk: () => ({ 'README.md': '# lumen\n', ...files }),
    own: () => files,
    release: () => release,
    apply: (next) => (release = next),
    now: () => T0,
    check: () => Promise.resolve(PASSES),
    isRunning: () => running,
    setRunning: (next) => (running = next),
    author: { name: 'dev', email: 'dev@x' },
    emails: { Nico: 'nico@x' },
  };
  const terminal = new DevTerminal(host);
  return {
    host,
    terminal,
    type: (line: string, from = terminal) => from.run(line, 80).output.replace(COLORS, ''),
    get release() {
      return release;
    },
    get running() {
      return running;
    },
  };
}

describe('git in the terminal', () => {
  it('tells what changed as git does', () => {
    const { type } = notebook();
    expect(type('git status')).toBe(`On branch main
Your branch is up to date with 'origin/main'.

Changes not staged for commit:
  (use "git add <file>..." to update what will be committed)
  (use "git restore <file>..." to discard changes in working directory)
\tmodified:   api/src/a.ts

Untracked files:
  (use "git add <file>..." to include in what will be committed)
\tapi/src/rules/

no changes added to commit (use "git add" and/or "git commit -a")
`);
    type('cd api/src');
    expect(type('git status -s')).toBe(' M a.ts\n?? rules/\n');
    expect(type('git diff').split('\n').slice(2)).toEqual([
      '--- a/api/src/a.ts',
      '+++ b/api/src/a.ts',
      '@@ -1,3 +1,3 @@',
      ' one',
      '-two',
      '+2',
      ' three',
      '',
    ]);
    expect(type('git log --oneline')).toBe('aaaaaaa (HEAD -> main, origin/main) api: antes\n');
  });

  it('takes a change from main to the repo, in a branch', () => {
    const book = notebook();
    const { type } = book;
    expect(type('git commit -m "api: x"')).toContain('no changes added to commit');
    type('git add .');
    expect(type('git commit -m "api: el tope"')).toContain('git switch -c api/el-tope');
    expect(type('git switch -c api/tope')).toBe("Switched to a new branch 'api/tope'\n");
    expect(type('git commit -m "api: el tope"')).toMatch(
      /^\[api\/tope [0-9a-f]{7}\] api: el tope\n 2 files changed, 2 insertions\(\+\), 1 deletion\(-\)\n create mode 100644 api\/src\/rules\/cap\.ts\n$/,
    );
    expect(type('git status')).toBe('On branch api/tope\nnothing to commit, working tree clean\n');
    expect(type('git push')).toContain('https://git.x/lumen/lumen/pulls/nueva');
    expect(type('git push')).toBe('Everything up-to-date\n');
    expect(headOf(book.release)).toEqual(NEW);
    expect(type('git branch')).toBe('* api/tope\n  main\n');
  });

  it('commits only what was added, and says what it does not have', () => {
    const { type, release } = notebook();
    type('git switch -c api/x');
    type('git add api/src/a.ts');
    type('git commit -m x');
    expect(type('git status -s')).toBe('?? api/src/rules/\n');
    expect(type('git rebase -i main')).toContain('simulador: `git rebase -i main` no está');
    expect(type('git add nada.ts')).toBe("fatal: pathspec 'nada.ts' did not match any files\n");
    const call = { release, files: NEW, cwd: '', author: { name: 'dev', email: '' } };
    expect(git(['stash'], { ...call, now: T0, color: false }).exitCode).toBe(1);
  });
});

describe('the terminal of the project', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('looks around the whole repo, and is honest about the rest', () => {
    const { type, terminal } = notebook();
    expect(terminal.prompt()).toBe('dev@lumen-nb:~/lumen$ ');
    expect(type('ls')).toBe('README.md  api\n');
    expect(type('cat README.md')).toBe('# lumen\n');
    expect(type('cd api/src && pwd')).toBe('/home/dev/lumen/api/src\n');
    expect(type('help')).toContain('npm run dev');
    expect(type('rm a.ts')).toContain('simulador: `rm` no está en esta terminal');
    expect(type('echo x > a.ts')).toContain('no se escriben archivos');
    expect(type('npm install')).toContain('simulador: `npm install` no está');
    expect(type('npm dev')).toContain('simulador');
  });

  it('starts the store, keeps it through a reload, and Ctrl+C stops it', async () => {
    const book = notebook();
    const written: string[] = [];
    book.terminal.subscribe((text) => written.push(text));
    expect(book.type('npm run dev')).toBe('');
    expect(book.terminal.busy()).toBe(true);
    expect(book.running).toBe(false);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(book.running).toBe(true);
    expect(written.join('')).toContain('http://localhost:3000/');

    const other = new DevTerminal(book.host);
    book.type('npm run dev', other);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(other.shown).toContain('EADDRINUSE');
    expect(other.busy()).toBe(false);

    const back = new DevTerminal(book.host, JSON.parse(JSON.stringify(book.terminal.save())));
    expect(back.shown).toContain('http://localhost:3000/');
    expect(back.busy()).toBe(true);
    back.interrupt();
    expect(book.running).toBe(false);
    expect(back.prompt()).toMatch(/\$ $/);
  });

  it('runs the tests, and a cut run writes nothing', async () => {
    const { type, terminal } = notebook();
    type('npm test');
    await vi.advanceTimersByTimeAsync(0);
    expect(terminal.shown).toContain('No test files found');
    type('npm test');
    terminal.interrupt();
    await vi.advanceTimersByTimeAsync(0);
    expect(terminal.shown.match(/No test files/g)).toHaveLength(1);
  });
});
