/** Conditions for the missions, over what the last save gave. */
import type { Condition } from '../../engine';
import type { ExtraLine } from './content';
import type { CheckVerdict } from './judge/types';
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

/** A file was opened in the current mission. */
export const opened =
  (path: string): SolidCondition =>
  ({ missionEvents }) =>
    missionEvents.some((event) => event.type === 'project.opened' && event.path === path);
