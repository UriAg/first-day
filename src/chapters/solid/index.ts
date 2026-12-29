/** The SOLID course: its world, its judge and the data of its windows. The missions come next. */
export * from './conditions';
export type * from './events';
export { createSolidJudge, judgeSource, type SolidJudge } from './judge';
export type * from './judge';
export * from './map';
export {
  baseOf,
  PULL_REQUESTS,
  solution,
  teamSolution,
  type ActId,
  type PullRequest,
  type SolutionId,
  type StepId,
} from './project';
export { ORDERS_OF, SAMPLES, type Payment, type Sample } from './samples';
export type { Mismatch, MismatchCode, OrderRow, OrderView, RowId, Shown } from './views';
export * from './world';
export { costOf } from '../../../reference/solid/harness/cost.ts';
