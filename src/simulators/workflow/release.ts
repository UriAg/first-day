/** The changes of a `Release`. Each one gives the new state, and what others can hear of. */
import { diffProject, type Project, type ProjectDiff } from '../typescript/project';
import { ciSteps, deploySteps } from './pipeline';
import type {
  Commit,
  Moved,
  PlacedNote,
  PullRequest,
  Release,
  Review,
  ReviewNote,
  Run,
  StepResult,
  Verdict,
  WorkflowEvent,
} from './types';

/** How long the reviewer takes to read a change, and to go on after an answer. */
export const REVIEW_MS = 7_000;
export const FOLLOW_UP_MS = 3_000;

export function createRelease({
  repo,
  files,
  log,
  deployedAt,
  nextPull,
}: Pick<Release, 'repo' | 'log' | 'nextPull'> & {
  files: Project;
  deployedAt: number;
}): Release {
  return {
    repo,
    main: files,
    log,
    production: { files, sha: log[0]?.sha ?? sha('0'), at: deployedAt },
    branch: null,
    staged: {},
    pulls: [],
    nextPull,
    seq: 0,
  };
}

/** 40 hex digits that look like a commit's, and are always the same for the same text. */
export function sha(text: string): string {
  let out = '';
  for (let part = 0; out.length < 40; part++) {
    let hash = 0x811c9dc5 ^ (part * 0x9e3779b1);
    for (let i = 0; i < text.length; i++) {
      hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    }
    hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b);
    out += ((hash ^ (hash >>> 13)) >>> 0).toString(16).padStart(8, '0');
  }
  return out.slice(0, 40);
}
export const short = (full: string) => full.slice(0, 7);

// --- What is where ---

export function applyChanges(files: Project, changes: Commit['changes']): Project {
  const next = Object.entries({ ...files, ...changes });
  return Object.fromEntries(next.filter((entry): entry is [string, string] => entry[1] !== null));
}

/** The project as the last commit of the notebook left it. */
export const headOf = ({ main, branch }: Release): Project =>
  (branch?.commits ?? []).reduce((files, { changes }) => applyChanges(files, changes), main);

export const branchOf = ({ branch }: Release): string => branch?.name ?? 'main';

/** What is written and saved, and is in no commit yet. */
export const uncommitted = (release: Release, files: Project): ProjectDiff =>
  diffProject(headOf(release), files);

/** The commits that nobody else has. */
export const unpushed = ({ branch }: Release): readonly Commit[] =>
  branch?.commits.filter(({ pushedAt }) => pushedAt === null) ?? [];

/** The one that is open, if there is one. */
export const openPull = ({ pulls }: Release): PullRequest | undefined =>
  pulls.find(({ status }) => status === 'open');

/** The one to speak of: the open one, or the last one there was. */
export const lastPull = (release: Release): PullRequest | undefined =>
  openPull(release) ?? release.pulls.at(-1);

const changesOf = ({ files }: ProjectDiff, after: Project): Commit['changes'] =>
  Object.fromEntries(
    files.flatMap(({ path, from }): [string, string | null][] => [
      [path, after[path] ?? null],
      ...(from === undefined ? [] : [[from, null] as [string, null]]),
    ]),
  );

// --- The notebook ---

/** `api: El tope del cupón` becomes `api/el-tope-del-cupon`. */
export function branchFor(message: string): string {
  const [, area = 'api', rest = message] = /^([\w+-]+):\s*(.+)$/.exec(message.trim()) ?? [];
  const slug = rest
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .split('-')
    .slice(0, 5)
    .join('-');
  return `${area}/${slug || 'cambios'}`;
}

/** A name that git takes for a branch. */
export const isBranchName = (name: string): boolean =>
  /^[\w][\w./+-]*$/.test(name) && !/\.\.|\/\/|\/$|\.$|\.lock$/.test(name) && name !== 'main';

/** `git switch -c`. */
export const startBranch = (release: Release, name: string): Release => ({
  ...release,
  branch: { name, commits: release.branch?.commits ?? [] },
});

/** `git add`: these paths as they are now. */
export function stage(release: Release, files: Project, paths: readonly string[]): Release {
  const head = headOf(release);
  const staged = { ...release.staged };
  for (const path of paths) {
    if (files[path] === head[path]) Reflect.deleteProperty(staged, path);
    else staged[path] = files[path] ?? null;
  }
  return { ...release, staged };
}

/** Commits these changes, or null if there are none. A branch is started first, if it says one. */
export function commit(
  release: Release,
  changes: Commit['changes'],
  { message, author, now }: { message: string; author: string; now: number },
): { release: Release; commit: Commit } | null {
  if (Object.keys(changes).length === 0 || !release.branch) return null;
  const seq = release.seq + 1;
  const made: Commit = {
    sha: sha(`${seq} ${message} ${JSON.stringify(changes)}`),
    message: message.trim(),
    author,
    at: now,
    changes,
    pushedAt: null,
  };
  const { name, commits } = release.branch;
  return {
    commit: made,
    release: {
      ...release,
      seq,
      staged: {},
      branch: { name, commits: [...commits, made] },
    },
  };
}

/** Everything that is not in a commit, whether it was added or not. */
export const everyChange = (release: Release, files: Project): Commit['changes'] =>
  changesOf(uncommitted(release, files), files);

/** The branch goes to the repo. With its pull request open, the CI starts again. */
export function push(release: Release, now: number): Moved {
  const { branch } = release;
  const fresh = unpushed(release);
  const last = fresh.at(-1);
  if (!branch || !last) return { release, events: [] };
  const commits = branch.commits.map((one) => ({ ...one, pushedAt: one.pushedAt ?? now }));
  const next: Release = { ...release, branch: { ...branch, commits } };
  const files = [...new Set(fresh.flatMap(({ changes }) => Object.keys(changes)))];
  return {
    release: withOpen(next, (pull) => ({
      ...pull,
      commits,
      head: headOf(next),
      runs: [...pull.runs.map(cancelled), ciRun(last.sha, now)],
      next: null,
      canMerge: false,
    })),
    events: [{ type: 'commit.pushed', branch: branch.name, sha: last.sha, files }],
  };
}

const cancelled = (run: Run): Run =>
  run.result === 'running' ? { ...run, result: 'cancelled' } : run;

const ciRun = (of: string, now: number): Run => ({
  sha: of,
  startedAt: now,
  steps: ciSteps(),
  current: 0,
  since: now,
  result: 'running',
});

function withOpen(release: Release, change: (pull: PullRequest) => PullRequest): Release {
  return {
    ...release,
    pulls: release.pulls.map((pull) => (pull.status === 'open' ? change(pull) : pull)),
  };
}

// --- The pull request ---

/** There has to be something pushed, and no other one open. */
export const canOpenPull = (release: Release): boolean =>
  !openPull(release) &&
  (release.branch?.commits.some(({ pushedAt }) => pushedAt !== null) ?? false);

export function openPullRequest(
  release: Release,
  about: Pick<PullRequest, 'title' | 'description' | 'author' | 'reviewer'>,
  now: number,
): Moved {
  const { branch, nextPull: number } = release;
  const commits = branch?.commits.filter(({ pushedAt }) => pushedAt !== null) ?? [];
  const last = commits.at(-1);
  if (!branch || !last || !canOpenPull(release)) return { release, events: [] };
  const pull: PullRequest = {
    ...about,
    number,
    branch: branch.name,
    openedAt: now,
    status: 'open',
    endedAt: null,
    base: release.main,
    head: commits.reduce((files, { changes }) => applyChanges(files, changes), release.main),
    commits,
    runs: [ciRun(last.sha, now)],
    reviews: [],
    next: null,
    canMerge: false,
    mergedAs: null,
    mergedBy: null,
    deploy: null,
  };
  return {
    release: { ...release, pulls: [...release.pulls, pull], nextPull: number + 1 },
    events: [{ type: 'pr.opened', number }],
  };
}

/** The run of the open pull request whose results nobody has given yet. */
export function waitingRun(release: Release): { pull: PullRequest; run: Run } | null {
  const pull = openPull(release);
  const run = pull?.runs.at(-1);
  return pull && run?.result === 'running' && run.steps.some(({ ok }) => ok === null)
    ? { pull, run }
    : null;
}

/**
 * What the code of that commit gives in the CI, and what the reviewer will say of it. An answer
 * about a commit that is not the last one any more changes nothing.
 */
export function settleRun(
  release: Release,
  of: string,
  results: readonly StepResult[],
  verdict: Verdict,
  now: number,
): Release {
  if (waitingRun(release)?.run.sha !== of) return release;
  return withOpen(release, (pull) => ({
    ...pull,
    next: { verdict, at: null },
    runs: pull.runs.map((run, i): Run => {
      if (i < pull.runs.length - 1) return run;
      const steps = run.steps.map((step) => ({
        ...step,
        ...results.find(({ id }) => id === step.id),
      }));
      // The first step was in view meanwhile: it ends at its time, or now if that has passed.
      return { ...run, steps, since: Math.max(run.since, now - (steps[0]?.ms ?? 0)) };
    }),
  }));
}

/** An answer given in the pull request. A wrong one gets its reply, and the question stays. */
export function answerReview(release: Release, option: string, now: number): Moved {
  const pull = openPull(release);
  const question = pull?.reviews.at(-1)?.question;
  const chosen = question?.options?.find(({ id }) => id === option);
  if (!pull || !question || question.answered || !chosen) return { release, events: [] };
  return answered(release, { ...question, tried: [...question.tried, option] }, chosen, now);
}

/** The question that was asked in the chat got its answer there. */
export function answeredInChat(release: Release, id: string, now: number): Moved {
  const question = openPull(release)?.reviews.at(-1)?.question;
  if (!question || question.answered || question.options || question.id !== id)
    return { release, events: [] };
  return answered(release, question, { id: null, correct: true }, now);
}

function answered(
  release: Release,
  question: NonNullable<Review['question']>,
  { id, correct = false }: { id: string | null; correct?: boolean },
  now: number,
): Moved {
  let number = 0;
  const next = withOpen(release, (pull) => {
    number = pull.number;
    return {
      ...pull,
      next: correct && pull.next ? { ...pull.next, at: now + FOLLOW_UP_MS } : pull.next,
      reviews: pull.reviews.map((review, i) =>
        i < pull.reviews.length - 1
          ? review
          : { ...review, question: { ...question, answered: correct } },
      ),
    };
  });
  const event = { type: 'review.answered', number, question: question.id, option: id } as const;
  return { release: next, events: correct ? [event] : [] };
}

/** The reviewer looks again at the same commit, with nothing new to push. */
export const reviewAgain = (release: Release, now: number): Release =>
  withOpen(release, (pull) => {
    const last = pull.runs.at(-1);
    return last && last.result !== 'running' && !pull.next
      ? { ...pull, runs: [...pull.runs, ciRun(last.sha, now)] }
      : pull;
  });

/** The pull request is closed without merging, and the notebook goes back to `main`. */
export function discard(release: Release, now: number): Release {
  return {
    ...withOpen(release, (pull) => ({
      ...pull,
      status: 'closed',
      endedAt: now,
      next: null,
      runs: pull.runs.map(cancelled),
    })),
    branch: null,
    staged: {},
  };
}

/** Somebody else's change, already in production. */
export function landed(
  release: Release,
  changes: Commit['changes'],
  about: Pick<Commit, 'message' | 'author' | 'at'>,
): Release {
  const seq = release.seq + 1;
  const made = { ...about, sha: sha(`${seq} ${about.message}`), changes, pushedAt: about.at };
  return {
    ...release,
    seq,
    main: applyChanges(release.main, changes),
    log: [made, ...release.log],
    production: {
      files: applyChanges(release.production.files, changes),
      sha: made.sha,
      at: about.at,
    },
  };
}

// --- Time ---

/** Everything that was due by `now`, in order. The same release when nothing was. */
export function advance(release: Release, now: number): Moved {
  const events: WorkflowEvent[] = [];
  let state = release;
  for (;;) {
    const next = nextThing(state, now, events);
    if (!next) return { release: state, events };
    state = next;
  }
}

function nextThing(release: Release, now: number, events: WorkflowEvent[]): Release | null {
  const pull = release.pulls.find(
    ({ status, deploy }) => status === 'open' || deploy?.result === 'running',
  );
  if (!pull) return null;
  const change = (part: Partial<PullRequest>): Release => ({
    ...release,
    pulls: release.pulls.map((one) => (one === pull ? { ...pull, ...part } : one)),
  });

  const { deploy, number } = pull;
  if (deploy) {
    const run = nextStep(deploy, now);
    if (!run) return null;
    const next = change({ deploy: run });
    if (run.result !== 'passed') return next;
    events.push({ type: 'deployed', number, sha: deploy.sha });
    return { ...next, production: { files: pull.head, sha: deploy.sha, at: run.since } };
  }

  const last = pull.runs.at(-1);
  const run = last && nextStep(last, now);
  if (run) {
    const failed = run.result === 'failed' ? (run.steps[run.current]?.id ?? null) : null;
    if (run.result !== 'running')
      events.push({ type: 'ci.finished', number, ok: failed === null, failed });
    const reads = run.result === 'passed' && pull.next;
    return change({
      runs: [...pull.runs.slice(0, -1), run],
      next: reads ? { ...reads, at: run.since + REVIEW_MS } : failed ? null : pull.next,
    });
  }

  const { next } = pull;
  if (!next || next.at === null || now < next.at) return null;
  const { verdict, at } = next;
  const review = reviewOf(verdict, pull, at);
  const reviews = [...pull.reviews, review];
  if (verdict.kind === 'changes') {
    const notes = review.notes.flatMap(({ id }) => id ?? []);
    events.push({ type: 'review.changesRequested', number, notes });
    return change({ reviews, next: null });
  }
  if (verdict.kind === 'question') {
    const where = verdict.options ? 'pr' : 'chat';
    events.push({ type: 'review.asked', number, question: verdict.id, where });
    return change({ reviews, next: { verdict: verdict.then, at: null } });
  }
  events.push({ type: 'review.approved', number });
  const isTheirs = verdict.merges === 'author';
  const approved = change({ reviews, next: null, canMerge: isTheirs });
  return isTheirs ? approved : merged(approved, number, at, pull.reviewer);
}

/** «Mergear», once it is approved. */
export function mergePull(release: Release, now: number): Release {
  const pull = openPull(release);
  return pull?.canMerge ? merged(release, pull.number, now, pull.author) : release;
}

/** The run with its step in progress done, if its time has come. */
function nextStep(run: Run, now: number): Run | null {
  const step = run.steps[run.current];
  if (run.result !== 'running' || !step || step.ok === null || now < run.since + step.ms) {
    return null;
  }
  const since = run.since + step.ms;
  if (!step.ok) return { ...run, since, result: 'failed' };
  const current = run.current + 1;
  return { ...run, since, current, result: current < run.steps.length ? 'running' : 'passed' };
}

function reviewOf(verdict: Verdict, { head, runs }: PullRequest, at: number): Review {
  return {
    kind: verdict.kind,
    at,
    sha: runs.at(-1)?.sha ?? '',
    summary: verdict.summary,
    notes: (verdict.notes ?? []).map((note) => placed(note, head)),
    ...(verdict.kind === 'question'
      ? {
          question: {
            id: verdict.id,
            ...(verdict.options ? { options: verdict.options } : {}),
            tried: [],
            answered: false,
          },
        }
      : {}),
  };
}

const AROUND = 2;

function placed(note: ReviewNote, files: Project): PlacedNote {
  const text = (files[note.file] ?? '').split('\n');
  const line = Math.min(Math.max(1, note.line), text.length);
  const from = Math.max(1, line - AROUND);
  return {
    ...note,
    line,
    lines: text.slice(from - 1, line).map((one, i) => ({ number: from + i, text: one })),
  };
}

/** One commit in `main` with the whole branch, and the deploy starts. */
function merged(release: Release, number: number, now: number, by: string): Release {
  const pull = release.pulls.find((one) => one.number === number);
  if (!pull) return release;
  const seq = release.seq + 1;
  const { title, author, base, head, branch } = pull;
  const changes = changesOf(diffProject(base, head), head);
  const made: Commit = {
    sha: sha(`${seq} ${title} ${JSON.stringify(changes)}`),
    message: `${title} (#${number})`,
    author,
    at: now,
    changes,
    pushedAt: now,
  };
  const deploy: Run = {
    sha: made.sha,
    startedAt: now,
    steps: deploySteps(short(made.sha), release.repo),
    current: 0,
    since: now,
    result: 'running',
  };
  // What was committed and not pushed goes on, in a branch of its own.
  const left = release.branch?.name === branch ? unpushed(release) : [];
  return {
    ...release,
    seq,
    main: head,
    log: [made, ...release.log],
    branch: left.length > 0 ? { name: `${branch}-2`, commits: left } : null,
    pulls: release.pulls.map((one) =>
      one === pull
        ? {
            ...pull,
            canMerge: false,
            status: 'merged',
            endedAt: now,
            mergedAs: made.sha,
            mergedBy: by,
            deploy,
          }
        : one,
    ),
  };
}
