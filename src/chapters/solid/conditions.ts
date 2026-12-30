/** Conditions for the missions, over what the last save gave. */
import type { Condition } from '../../engine';
import type { ExtraLine } from './content';
import type { CheckVerdict, Cost } from './judge/types';
import type { OrderRow, RowId } from './views';
import type { LumenProjectEvent } from './events';
import { isJudged, type SolidWorld } from './world';
import type { StepId } from './project';

export type SolidCondition = Condition<SolidWorld, LumenProjectEvent>;

/** The verdict of a check about the files as they are now. */
export function verdictOf(world: SolidWorld, id: string): CheckVerdict | undefined {
  const { judged } = world;
  if (judged?.status !== 'done' || !isJudged(world)) return undefined;
  return judged.checks.find((check) => check.id === id);
}

/**
 * Every required check of this step passes. It names the step because, when a mission closes and the
 * next one opens, the last answer in the world still is about the one that closed.
 */
export const stepPasses =
  (step: StepId): SolidCondition =>
  ({ world }) =>
    isJudged(world) &&
    world.judged?.status === 'done' &&
    world.judged.step === step &&
    world.judged.passes;

/** The extra line of the mission holds for the files as they are now. It goes with `stepPasses`. */
export const lineHolds =
  ({ holds }: ExtraLine): SolidCondition =>
  ({ world }) =>
    isJudged(world) && world.judged?.status === 'done' && holds(world.judged);

export const checkFails =
  (id: string): SolidCondition =>
  ({ world }) =>
    verdictOf(world, id)?.passed === false;

export const checkPasses =
  (id: string): SolidCondition =>
  ({ world }) =>
    verdictOf(world, id)?.passed === true;

/**
 * A change that the reviewer approved in this mission is in production. It is the `complete` of a
 * mission whose desk has a `review`: what the change has to do is what she asks for.
 */
export const deployed =
  (): SolidCondition =>
  ({ missionEvents }) =>
    missionEvents.some(({ type }) => type === 'deployed');

/** A page of the store came into view in this mission. Without `env`, in any of the two. */
export const visited =
  (path: string, env?: 'production' | 'local'): SolidCondition =>
  ({ missionEvents }) =>
    missionEvents.some(
      (event) =>
        event.type === 'page.opened' &&
        event.path === path &&
        (env === undefined || event.env === env),
    );

/** The checks that only the reviewer speaks of: how the change was made, and not what it does. */
const ON_DESIGN = ['rule-in-one-place', 'each-text-apart', 'invoice-remembers'];

/** What was saved compiles and does what the mission asks, however it was done. */
export const doesWhatIsAsked = (event: LumenProjectEvent): boolean =>
  event.type === 'project.saved' &&
  event.status === 'done' &&
  event.step !== null &&
  event.errors.length === 0 &&
  event.failed.every(({ id, level }) => level !== 'required' || ON_DESIGN.includes(id));

/** So does the last thing that was saved in this mission. */
export const lastSaveIsRight: SolidCondition = ({ missionEvents }) => {
  const last = missionEvents.findLast(({ type }) => type === 'project.saved');
  return last !== undefined && doesWhatIsAsked(last);
};

/** With code that does what is asked, that page was looked at in the notebook. */
export const seenRight =
  (path: string): SolidCondition =>
  ({ missionEvents }) => {
    let isRight = false;
    return missionEvents.some((event) => {
      if (event.type === 'project.saved') isRight = doesWhatIsAsked(event);
      return (
        isRight && event.type === 'page.opened' && event.env === 'local' && event.path === path
      );
    });
  };

/** Something of this kind happened in the mission: `pr.opened`, `review.approved`… */
export const inMission =
  (type: LumenProjectEvent['type']): SolidCondition =>
  ({ missionEvents }) =>
    missionEvents.some((event) => event.type === type);

/** A pull request of this mission is in `main`. */
export const merged: SolidCondition = ({ world: { release, pullsBefore } }) =>
  release.pulls.slice(pullsBefore).some(({ status }) => status === 'merged');

/** The store is up in the notebook. */
export const localIsUp: SolidCondition = ({ world }) => world.isLocalUp;

// --- What a check got: they choose what somebody says, and never block ---

/** What a check compared: `the cart: expected [5000,45000], got [10000,40000]`. */
export interface Answer {
  /** Of which cart, moment or document. */
  what: string;
  expected: unknown;
  got: unknown;
}

const read = (json: string): unknown => {
  try {
    return JSON.parse(json);
  } catch {
    // What JSON does not have: `undefined`.
    return undefined;
  }
};

/** Null when it passes, or when its reason compares nothing. */
export function answerOf(world: SolidWorld, id: string): Answer | null {
  const reason = verdictOf(world, id)?.reason ?? '';
  const [found, what = '', expected = '', got = ''] =
    /^(.*?): expected (.+), got (.+)$/s.exec(reason) ?? [];
  return found === undefined ? null : { what, expected: read(expected), got: read(got) };
}

/**
 * The check fails because the code answers something else, and not because it breaks: a code that
 * breaks is probably half written, and nobody speaks of it (script, section 1). With `like`, only
 * for that answer: a line that names an amount must not be said of another one.
 */
export const answersWrong =
  (id: string, like?: (answer: Answer) => boolean) =>
  ({ world }: { world: SolidWorld }): boolean => {
    const reason = verdictOf(world, id)?.reason;
    if (!reason || reason.startsWith('it breaks:')) return false;
    if (!like) return true;
    const answer = answerOf(world, id);
    return answer !== null && like(answer);
  };

/** It is the only required check that fails, and not because the code breaks. */
export const onlyFails =
  (id: string): SolidCondition =>
  ({ world }) =>
    answersWrong(id)({ world }) &&
    world.judged?.status === 'done' &&
    world.judged.checks.every(
      (check) => check.passed || check.level !== 'required' || check.id === id,
    );

/** The reason of a check that fails, unless the code breaks. */
export function reasonOf(world: SolidWorld, id: string): string | null {
  const reason = verdictOf(world, id)?.reason;
  return reason && !reason.startsWith('it breaks:') ? reason : null;
}

/**
 * What the code says of a shipping type that nobody wrote (the `*-is-watched` checks): it answers
 * something (`says`; `undefined`, when it finds nothing), or it stops when an order comes. Null when
 * the compiler asks for it.
 */
export function answerToUnknown(
  world: SolidWorld,
  id: string,
): { says: string } | { breaks: true } | null {
  const reason = reasonOf(world, id) ?? '';
  const [, says] = /^it compiles, and it answers "(.*)"$/s.exec(reason) ?? [];
  if (says !== undefined) return { says };
  return reason.startsWith('it compiles, and then it breaks') ? { breaks: true } : null;
}

/** What the change cost since the mission began, tests apart. */
export const costNow = ({ judged }: SolidWorld): Cost =>
  judged?.status === 'done' ? judged.cost : { files: 0, places: 0, added: 0, touched: 0, tests: 0 };

/** What «Pedidos» shows of an order. */
export function rowOf({ judged }: SolidWorld, order: string, row: RowId): OrderRow | undefined {
  if (judged?.status !== 'done') return undefined;
  return judged.orders.find(({ id }) => id === order)?.rows.find(({ id }) => id === row);
}

/** A file was opened in the current mission. */
export const opened =
  (path: string): SolidCondition =>
  ({ missionEvents }) =>
    missionEvents.some((event) => event.type === 'project.opened' && event.path === path);
