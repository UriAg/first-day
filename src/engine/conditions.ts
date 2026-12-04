/**
 * Generic condition helpers (technical design §3.2). Docker-specific predicates live in
 * src/simulators/docker/predicates.ts and are pure functions over the world.
 */
import type { Condition, Ctx, EngineEvent } from './types';

export const all =
  <W, E extends EngineEvent>(...conditions: Condition<W, E>[]): Condition<W, E> =>
  (ctx) =>
    conditions.every((c) => c(ctx));

export const any =
  <W, E extends EngineEvent>(...conditions: Condition<W, E>[]): Condition<W, E> =>
  (ctx) =>
    conditions.some((c) => c(ctx));

export const not =
  <W, E extends EngineEvent>(condition: Condition<W, E>): Condition<W, E> =>
  (ctx) =>
    !condition(ctx);

/** The question got that option (or any option, without `optionId`). */
export const answered =
  <W, E extends EngineEvent>(questionId: string, optionId?: string): Condition<W, E> =>
  (ctx) =>
    optionId === undefined ? questionId in ctx.answers : ctx.answers[questionId] === optionId;

/** Some event of the act (or of the mission, with `scope: 'mission'`) matches. */
export const happened =
  <W, E extends EngineEvent>(
    match: (event: E, ctx: Ctx<W, E>) => boolean,
    scope: 'act' | 'mission' = 'act',
  ): Condition<W, E> =>
  (ctx) =>
    (scope === 'act' ? ctx.events : ctx.missionEvents).some((e) => match(e, ctx));

/** The world satisfies a pure predicate. */
export const world =
  <W, E extends EngineEvent>(predicate: (world: W) => boolean): Condition<W, E> =>
  (ctx) =>
    predicate(ctx.world);
