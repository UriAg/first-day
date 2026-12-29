/** Conditions for the missions, over what the last save gave. */
import type { Condition } from '../../engine';
import type { ExtraLine } from './content';
import type { CheckVerdict } from './judge/types';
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
