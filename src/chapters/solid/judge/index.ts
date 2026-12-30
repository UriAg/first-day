import { createJudge, type Judge } from '../../../simulators/typescript';
import type { JudgeRequest, Judgement } from './types';

/** The code of the sandbox: the compiler, the runtime and the checks. It loads when it is needed. */
export const judgeSource = (): Promise<string> =>
  import('./inside.ts?sandboxed').then((module) => module.default);

export type SolidJudge = Judge<JudgeRequest, Judgement>;

export const createSolidJudge = (): SolidJudge => createJudge(judgeSource);

export type * from './types';
