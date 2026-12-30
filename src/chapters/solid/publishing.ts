/**
 * The player's change on its way to production, over the course's world: what the panel, the
 * terminal and the pull request do. The mechanics are in `src/simulators/workflow`; here is what the
 * judge says of a version, and what the reviewer answers.
 */
import type { JudgeResult, Project } from '../../simulators/typescript';
import {
  answerReview,
  answeredInChat,
  branchFor,
  ciResults,
  commit,
  everyChange,
  openPull,
  openPullRequest,
  push,
  settleRun,
  startBranch,
  waitingRun,
  type Release,
  type ReviewNote,
  type Verdict,
} from '../../simulators/workflow';
import type { LumenProjectEvent } from './events';
import type { JudgeRequest, Judgement } from './judge/types';
import { fromRepo, repoPath, toRepo } from './project/monorepo';
import { alsoAsked, sentBackBy, whatIfOf } from './whatIf';
import { judgeRequest, type SolidWorld } from './world';

type Moved = { world: SolidWorld; events: LumenProjectEvent[] };

/** What the reviewer has in front of her. She only reads what passed the CI. */
export interface ReviewContext {
  world: SolidWorld;
  /** The version of the pull request, with paths as the judge's: `src/…`. */
  files: Project;
  /** What that version gives: its checks, and its remarks on the design. */
  judged: Judgement;
  /** The `id` of every note of this mission so far, each one as many times as it was written. */
  said: readonly string[];
  /** The option that the player chose, by the question's id: hers, or one of the chat. */
  answers: Readonly<Record<string, string>>;
  /** What its author wrote in the pull request. */
  description: string;
  /** What she wrote in every review of the act so far. */
  summaries: readonly string[];
  /** The reactions of the act that already spoke, by id. */
  fired: readonly string[];
}

/**
 * The verdict of a version: a function of what is in the context, with no memory of its own. Its
 * notes may name a file as the judge does (`src/…`).
 */
export type Reviewer = (context: ReviewContext) => Verdict;

// --- The notebook ---

/** Everything that is saved and is in no commit. */
export const pendingChanges = ({ release, files }: SolidWorld) =>
  everyChange(release, toRepo(files));

const NO_EVENTS: LumenProjectEvent[] = [];
const withRelease = (world: SolidWorld, release: Release): SolidWorld => ({ ...world, release });

/** «Commit y push»: a branch if there is none, one commit with everything, and out. */
export function publish(
  world: SolidWorld,
  { message, branch, author }: { message: string; branch?: string; author: string },
): Moved {
  const { now } = world;
  const start = world.release.branch
    ? world.release
    : startBranch(world.release, branch ?? branchFor(message));
  const made = commit(start, everyChange(start, toRepo(world.files)), { message, author, now });
  const { release, events } = push(made?.release ?? world.release, now);
  return { world: withRelease(world, release), events };
}

/** «Abrir PR». */
export function openPr(
  world: SolidWorld,
  about: { title: string; description: string; author: string; reviewer: string },
): Moved {
  const { release, events } = openPullRequest(world.release, about, world.now);
  return { world: withRelease(world, release), events };
}

// --- The CI and the reviewer ---

/** What to ask the judge about the version that the CI is trying. Null when there is none. */
export function ciRequest(world: SolidWorld): { sha: string; request: JudgeRequest } | null {
  const waiting = waitingRun(world.release);
  if (!waiting) return null;
  const files = fromRepo(waiting.pull.head);
  const request = {
    ...judgeRequest(world),
    files,
    orders: [],
    ...alsoAsked(world.step, world.before),
  };
  return { sha: waiting.run.sha, request };
}

/** The judge answered about that version: the CI has its results, and the reviewer, her verdict. */
export function applyCi(
  world: SolidWorld,
  sha: string,
  result: JudgeResult<Judgement>,
  review: Reviewer,
  answers: Readonly<Record<string, string>> = {},
  fired: readonly string[] = [],
): SolidWorld {
  const { release, now, pullsBefore } = world;
  const pull = openPull(release);
  if (!pull || waitingRun(release)?.run.sha !== sha) return world;
  if (result.status !== 'done') {
    const results = ciResults({ status: result.status });
    return withRelease(world, settleRun(release, sha, results, NOTHING, now));
  }
  const judged = result.answer;
  const results = ciResults({
    status: 'done',
    inside: 'api/',
    errors: judged.errors,
    tests: judged.tests.files,
  });
  const reviews = release.pulls.slice(pullsBefore).flatMap((one) => one.reviews);
  const own = reviews.flatMap(({ question }): [string, string][] =>
    question?.answered ? [[question.id, question.tried.at(-1) ?? '']] : [],
  );
  const verdict = review({
    world,
    files: fromRepo(pull.head),
    judged,
    said: reviews.flatMap(({ notes }) => notes.flatMap(({ id }) => id ?? [])),
    answers: { ...answers, ...Object.fromEntries(own) },
    description: pull.description,
    summaries: release.pulls.flatMap((one) => one.reviews.map(({ summary }) => summary)),
    fired,
  });
  const settled = settleRun(release, sha, results, inRepo(verdict), now);
  const whatIf = judged.passes ? whatIfOf(world.step, judged, world.sentBack) : null;
  return {
    ...world,
    release: settled,
    reviewed: judged,
    sentBack:
      world.sentBack ??
      (judged.passes ? null : sentBackBy(world.step, judged, reviews.length === 0)),
    whatIfs: whatIf ? { ...world.whatIfs, [pull.number]: whatIf } : world.whatIfs,
  };
}

/** Never said: the CI stops before. */
const NOTHING: Verdict = { kind: 'changes', summary: '' };

function inRepo(verdict: Verdict): Verdict {
  const notes = (verdict.notes ?? []).map((one): ReviewNote => ({
    ...one,
    file: repoPath(one.file),
  }));
  return verdict.kind === 'question'
    ? { ...verdict, notes, then: inRepo(verdict.then) }
    : { ...verdict, notes };
}

/** An option of the question that the reviewer left in the pull request. */
export function answerPr(world: SolidWorld, option: string): Moved {
  const { release, events } = answerReview(world.release, option, world.now);
  return { world: withRelease(world, release), events };
}

/** The question that she asked in the chat was answered there: she goes on. */
export function hearAnswers(world: SolidWorld, answers: Readonly<Record<string, string>>): Moved {
  const question = openPull(world.release)?.reviews.at(-1)?.question;
  if (!question || question.answered || answers[question.id] === undefined)
    return { world, events: NO_EVENTS };
  const { release, events } = answeredInChat(world.release, question.id, world.now);
  return { world: withRelease(world, release), events };
}

/**
 * For a mission that asks for no change. The pull request waits: nothing that nobody asked for gets
 * to production.
 */
export const notAskedFor: Reviewer = () => ({
  kind: 'changes',
  summary:
    'Todavía no llegamos a cambiar código. Dejala abierta: cuando el pedido lo necesite, la vemos.',
});
