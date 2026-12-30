/**
 * The state of the course: plain data that can be saved, and pure functions that move it. The judge
 * is asked with `judgeRequest`, and what it answers comes back through `applyJudged`.
 */
import { MONDAY } from '../../../reference/solid/checks/lumen.ts';
import { diffProject, type JudgeResult, type Project } from '../../simulators/typescript';
import type { LumenProjectEvent } from './events';
import { advance, createRelease, discard, landed, type Release } from '../../simulators/workflow';
import type { JudgeRequest, Judgement } from './judge/types';
import {
  addedBy,
  baseOf,
  solution,
  solutionRed,
  type ActId,
  type SolutionId,
  type StepId,
} from './project';
import { FIRST_PULL, fromRepo, HISTORY, REPO, toRepo } from './project/monorepo';
import { NEXT_ORDER, ORDERS_OF, type AnyOrder } from './samples';
import type { SentBack, WhatIf } from './whatIf';

export type Judged = { save: number } & (
  | ({ status: 'done' } & Judgement)
  /** The code never came back. `at`: the check, the order or the test where it was. */
  | { status: 'timeout' | 'crashed'; step: StepId | null; at: string }
);

export type PullRequestState = 'open' | 'merged' | 'closed';

export interface SolidWorld {
  /** Simulated time, in ms. */
  now: number;
  act: ActId;
  /** What the mission asks, as a step of `reference/solid/checks`. */
  step: StepId | null;
  /** The project as it was last saved. */
  files: Project;
  /** What is written and not saved, by file. */
  drafts: Project;
  /** The project when the act began. */
  actBase: Project;
  /** The project when the mission began: changes are counted from here. */
  before: Project;
  /** Goes up each time the files change, so that an answer about older ones is ignored. */
  save: number;
  /** The last answer. It is about these files only if `isJudged`. */
  judged: Judged | null;
  /**
   * The last version whose test failed for the right reason, with the bug still there. In M2.2 its
   * tests also name a date (`testsNameADate`).
   */
  red: { files: Project; tests: string[] } | null;
  /** The last version that compiled and passed its own tests. */
  lastGood: Project;
  /** What the last restore replaced, to undo it. */
  replaced: Project | null;
  /** The commits, the pull request and production as they were then, if it touched them. */
  replacedRelease: Release | null;
  /** What was committed, reviewed and deployed. Its paths are the repo's: `api/src/…`. */
  release: Release;
  /** How many pull requests there were when the mission began. */
  pullsBefore: number;
  /** The store runs in the notebook, with the last saved files that compile. */
  isLocalUp: boolean;
  /** Those files, and the save that they are of. */
  served: { files: Project; save: number };
  /** What was bought in the notebook since the store is up. Its database is a copy of last night's. */
  placed: readonly AnyOrder[];
  /** What the last version that the reviewer got gives. */
  reviewed: Judgement | null;
  /** The first version of this mission that was sent back, and that a new request would have hurt. */
  sentBack: SentBack | null;
  /** The store ran in the notebook at some point of the act. */
  hasRunLocal: boolean;
  /** «¿Y si…?», by the number of the pull request. */
  whatIfs: Readonly<Record<number, WhatIf>>;
  /** The step of the mission was already done when it began. */
  isAhead: boolean;
  /** The orders in view, by their id in `SAMPLES`. */
  orders: readonly string[];
  pullRequests: Readonly<Record<StepId, PullRequestState>>;
}

/** What a save tells the missions. The rest is in the world. */
export interface SavedSummary {
  step: StepId | null;
  status: Judged['status'];
  /** Every required check passes. */
  passes: boolean;
  /** Codes of the compiler errors: 2322 for TS2322. */
  errors: number[];
  /** `file > describe > test`. */
  failedTests: string[];
  failed: { id: string; level: 'required' | 'shown'; reason: string }[];
  /** How many `any`, `as` and `@ts-ignore` were added in the mission. */
  escapes: number;
  /** Files changed since the mission began. */
  touched: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function createWorld(act: ActId, { now = MONDAY, files = baseOf(act) } = {}): SolidWorld {
  const time = new Date(now).getTime();
  return {
    now: time,
    act,
    step: null,
    files,
    drafts: {},
    actBase: files,
    before: files,
    save: 0,
    judged: null,
    red: null,
    lastGood: files,
    replaced: null,
    replacedRelease: null,
    release: createRelease({
      repo: REPO,
      files: toRepo(files),
      log: HISTORY,
      deployedAt: Math.min(HISTORY[0]?.at ?? time, time - DAY_MS),
      nextPull: FIRST_PULL,
    }),
    pullsBefore: 0,
    isLocalUp: false,
    served: { files, save: 0 },
    placed: [],
    reviewed: null,
    sentBack: null,
    hasRunLocal: false,
    whatIfs: {},
    isAhead: false,
    orders: ORDERS_OF[act],
    pullRequests: {},
  };
}

// --- Writing ---

/** Writes without saving. Writing what is already saved leaves nothing to save. */
export function edit(world: SolidWorld, path: string, text: string): SolidWorld {
  const drafts = { ...world.drafts };
  if (world.files[path] === text) Reflect.deleteProperty(drafts, path);
  else drafts[path] = text;
  return { ...world, drafts };
}

/** Every draft goes to the files. Then the judge is asked (`judgeRequest`). */
export const save = (world: SolidWorld): SolidWorld =>
  setFiles(world, { ...world.files, ...world.drafts });

/** Another set of files: one was created, renamed or deleted. It drops the drafts of those gone. */
export function setFiles(world: SolidWorld, files: Project): SolidWorld {
  const drafts = Object.entries(world.drafts).filter(
    ([path, text]) => path in files && files[path] !== text,
  );
  return { ...world, files, drafts: Object.fromEntries(drafts), save: world.save + 1 };
}

/** Nobody has written yet in the project that the act began with. The story may have added files. */
export const isUntouched = ({ files, drafts, actBase }: SolidWorld): boolean =>
  Object.keys(drafts).length === 0 &&
  Object.entries(actBase).every(([path, text]) => files[path] === text);

export const hasDrafts = (world: SolidWorld): boolean => Object.keys(world.drafts).length > 0;

/** The files changed since the mission began, tests included. */
export const touchedFiles = ({ before, files }: SolidWorld): string[] =>
  diffProject(before, files).files.map(({ path }) => path);

// --- Judging ---

export function judgeRequest(world: SolidWorld): JudgeRequest {
  const { files, act, step, before, red, orders } = world;
  return { files, act, step, before, red: red?.files ?? null, orders };
}

/** The last answer is about the files as they are now. */
export const isJudged = ({ judged, save }: SolidWorld): boolean => judged?.save === save;

/**
 * Takes the answer about the save number `save`. Null, or about files that changed since then: the
 * world stays as it is, with no event.
 */
export function applyJudged(
  world: SolidWorld,
  save: number,
  result: JudgeResult<Judgement> | null,
): { world: SolidWorld; events: LumenProjectEvent[] } {
  if (!result || save !== world.save) return { world, events: [] };
  const { files, step } = world;
  const judged: Judged =
    result.status === 'done'
      ? { save, status: 'done', ...result.answer }
      : { save, status: result.status, step, at: result.at };
  const next: SolidWorld = { ...world, judged };
  if (judged.status === 'done') {
    if (judged.errors.length === 0) next.served = { files, save };
    if (judged.works) next.lastGood = files;
    const tests = failedForItsReason(judged);
    if (asksForARed(judged) && tests.length > 0 && isStillBroken(judged) && saysWhen(step, files))
      next.red = { files, tests };
  }
  return { world: next, events: [{ type: 'project.saved', ...summaryOf(next, judged) }] };
}

/** Checks about the tests, not about what the code does. */
const ABOUT_TESTS = [
  'compiles',
  'tests-pass',
  'tests-pass-any-day',
  'test-seen-failing-then-passing',
];

/** Elsewhere, a test that fails is only a test that fails. */
const asksForARed = ({ checks }: Judgement) =>
  checks.some(({ id }) => id === 'test-seen-failing-then-passing');

/** After the fix, a test that fails proves nothing about the bug: it must not replace the red. */
const isStillBroken = ({ checks }: Judgement) =>
  checks.some(
    ({ id, level, passed }) => !passed && level === 'required' && !ABOUT_TESTS.includes(id),
  );

/**
 * The tests say what day it is: `new Date(…)` with something inside, `setSystemTime`, or a moment
 * written in any other way (a clock of their own). It reads the text.
 */
export const testsNameADate = (files: Project): boolean =>
  Object.entries(files).some(
    ([path, text]) =>
      path.endsWith('.test.ts') &&
      /new Date\(\s*[^)\s]|setSystemTime|['"`]\d{4}-\d\d-\d\d[T ]\d\d/.test(text),
  );

/** In M2.2 a test that runs with today's date fails on any Monday: it did not see the bug. */
const saysWhen = (step: StepId | null, files: Project) =>
  step !== 'act2/incident' || testsNameADate(files);

/** An `AssertionError`, in code that compiles. */
const failedForItsReason = ({ errors, tests }: Judgement): string[] =>
  errors.length > 0
    ? []
    : tests.files.flatMap(({ file, tests }) =>
        tests
          .filter(({ error }) => error?.name === 'AssertionError')
          .map(({ name }) => [file, ...name].join(' > ')),
      );

function summaryOf(world: SolidWorld, judged: Judged): SavedSummary {
  const touched = touchedFiles(world);
  const { status, step } = judged;
  if (judged.status !== 'done') {
    const nothing = { errors: [], failedTests: [], failed: [], escapes: 0 };
    return { step, status, passes: false, ...nothing, touched };
  }
  const { passes, errors, tests, checks, escapes } = judged;
  return {
    step,
    status,
    passes,
    errors: errors.map(({ code }) => code),
    failedTests: tests.files.flatMap(({ file, tests, errors }) => [
      ...errors.map(() => file),
      ...tests.filter((t) => t.status === 'failed').map(({ name }) => [file, ...name].join(' > ')),
    ]),
    failed: checks.flatMap(({ id, level, reason }) =>
      reason === null ? [] : [{ id, level, reason }],
    ),
    escapes: escapes.length,
    touched,
  };
}

// --- Missions ---

/** A mission begins: the story adds its files, and the counts start from here. */
export function startMission(world: SolidWorld, step: StepId | null): SolidWorld {
  const added = step === null ? {} : addedBy(step);
  const files = { ...added, ...world.files };
  const changes = Object.keys(files).length > Object.keys(world.files).length;
  return {
    ...world,
    // Somebody else wrote them, and they are already in production.
    release: changes
      ? landed(world.release, toRepo(added), {
          message: 'api: archivos para lo que sigue',
          author: 'Nico',
          at: world.now,
        })
      : world.release,
    // One that is still open is of this mission too.
    pullsBefore: world.release.pulls.filter(({ status }) => status !== 'open').length,
    step,
    files,
    before: files,
    save: world.save + (changes ? 1 : 0),
    ...(changes ? { served: { files, save: world.save + 1 } } : {}),
    sentBack: null,
    isAhead: isDone(world, step),
    // The answer to the mission before says nothing about this one.
    judged: null,
    red: null,
    lastGood: files,
    replaced: null,
    replacedRelease: null,
  };
}

/** What the reviewer approved last also does this step: nobody had to ask for it. */
const isDone = ({ reviewed }: SolidWorld, step: StepId | null): boolean =>
  reviewed?.ahead?.step === step && reviewed?.ahead?.passes === true;

/**
 * The step was done before its mission. It is asked also when the mission is about to begin, to
 * choose what is said.
 */
export const isAlreadyDone = (world: SolidWorld, step: StepId): boolean =>
  world.step === step ? world.isAhead : isDone(world, step);

// --- The store in the notebook ---

/** The store goes up, or down. Its database starts again from the copy. */
export const turnLocal = (world: SolidWorld, isLocalUp: boolean): SolidWorld => ({
  ...world,
  isLocalUp,
  hasRunLocal: world.hasRunLocal || isLocalUp,
  placed: [],
});

/** Something is bought in the notebook. The code of the player says how much it is. */
export function buy(
  world: SolidWorld,
  purchase: Omit<AnyOrder, 'id' | 'placedAt'>,
): { world: SolidWorld; id: number } {
  const id = NEXT_ORDER + world.placed.length;
  const placedAt = new Date(world.now).toISOString().slice(0, 10);
  return { id, world: { ...world, placed: [...world.placed, { ...purchase, id, placedAt }] } };
}

// --- Ways out ---

type Restored = { world: SolidWorld; events: LumenProjectEvent[] };

const replaceWith = (world: SolidWorld, files: Project): SolidWorld => ({
  ...world,
  files,
  drafts: {},
  save: world.save + 1,
  replaced: { ...world.files, ...world.drafts },
  replacedRelease: null,
});

/** The whole project becomes the solution's, which may use other names than the player. */
export function applySolution(world: SolidWorld, id: SolutionId): Restored {
  const next = replaceWith(world, solution(id));
  // Its test was seen failing by us; without this, the last check could never pass.
  const red = solutionRed(id);
  return {
    world: red ? { ...next, red: { files: red, tests: [] } } : next,
    events: [{ type: 'project.restored', to: 'solution', solution: id }],
  };
}

/** The project with only the test of a solution, still failing: half of its way. */
export function applyRed(world: SolidWorld, id: SolutionId): Restored {
  const red = solutionRed(id);
  if (!red) throw new Error(`${id} has no test to see failing`);
  return {
    world: replaceWith(world, red),
    events: [{ type: 'project.restored', to: 'solution', solution: `${id}/red` }],
  };
}

export const restoreLastGood = (world: SolidWorld): Restored => ({
  world: replaceWith(world, world.lastGood),
  events: [{ type: 'project.restored', to: 'last-good' }],
});

/**
 * The mission from the start: its files, and nothing seen failing yet. What was published and not
 * merged is closed. What is already in `main` stays there, and the notebook goes on from it.
 */
export function restartMission(world: SolidWorld): Restored {
  const { release, pullsBefore, now } = world;
  const isMerged = release.pulls.slice(pullsBefore).some(({ status }) => status === 'merged');
  const files = isMerged ? fromRepo(release.main) : world.before;
  const isPublished = release.branch !== null;
  return {
    world: {
      ...replaceWith(world, files),
      red: null,
      lastGood: files,
      judged: null,
      ...(isPublished ? { release: discard(release, now), replacedRelease: release } : {}),
    },
    events: [{ type: 'project.restored', to: 'mission' }],
  };
}

/** Takes back the last of these. Null when there is nothing to take back. */
export function undoRestore(world: SolidWorld): Restored | null {
  if (!world.replaced) return null;
  return {
    world: {
      ...replaceWith(world, world.replaced),
      replaced: null,
      release: world.replacedRelease ?? world.release,
    },
    events: [{ type: 'project.restored', to: 'undone' }],
  };
}

// --- Time ---

/** The clock is at `now`: the CI, the reviewer and the deploy go on. */
export function passTime(world: SolidWorld, now: number): Restored {
  const { release, events } = advance(world.release, now);
  return { world: { ...world, now, release }, events };
}

// --- What the story does ---

/**
 * The effects that a mission can declare (`Mission.effects`): `step:act1/incident` begins a mission
 * that asks for that step, `step:none` one that asks for nothing, and `orders:gift,normal` chooses
 * the orders in view.
 */
export function applyEffect(world: SolidWorld, effect: string): SolidWorld {
  const [kind, value = ''] = [effect.split(':')[0], effect.slice(effect.indexOf(':') + 1)];
  if (kind === 'step') return startMission(world, value === 'none' ? null : value);
  if (kind === 'orders') return { ...world, orders: value.split(',') };
  throw new Error(`Unknown effect ${effect}`);
}

// --- Pull requests: they never change the player's project, only what was decided ---

export function openPullRequest(world: SolidWorld, id: StepId): Restored {
  if (world.pullRequests[id]) return { world, events: [] };
  return { world: decide(world, id, 'open'), events: [{ type: 'story.prOpened', id }] };
}

export const decidePullRequest = (
  world: SolidWorld,
  id: StepId,
  decision: 'merged' | 'closed',
): Restored => ({
  world: decide(world, id, decision),
  events: [{ type: 'pr.decided', id, decision }],
});

const decide = (world: SolidWorld, id: StepId, state: PullRequestState): SolidWorld => ({
  ...world,
  pullRequests: { ...world.pullRequests, [id]: state },
});
