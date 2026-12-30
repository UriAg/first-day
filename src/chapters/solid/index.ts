/** The SOLID course: its missions, its world, its judge and the data of its windows. */
export { allActs, solidChapter, solidContent } from './chapter';
export * from './conditions';
export * from './content';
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
export { isNotWritten, MARKS, ORDER_TITLES, PAYMENT_WORDS, ROW_TITLES } from './orderTexts';
export { solidPlayground } from './playground';
export * from './project/monorepo';
export * from './publishing';
export * from './shop';
export { RED_CI } from './acts/reviewer';
export type { SentBack, WhatIf, WhatIfColumn } from './whatIf';
export { ORDERS_OF, SAMPLES, type Payment, type Sample } from './samples';
export type { Mismatch, MismatchCode, OrderRow, OrderView, RowId, Shown } from './views';
export * from './texts';
export { knowsUtc, WIKI_WELCOME_URL, wikiPages, type StoryPlace, type WikiPage } from './wiki';
export * from './world';
export { costOf } from '../../../reference/solid/harness/cost.ts';
