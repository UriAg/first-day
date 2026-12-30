import { connectProjectClient, type ProjectClient } from './client';
import { createWorkerCompiler } from './compiler/worker-client';
import { connectJudge, type Judge } from './judge/client';
import { createRunner } from './runner';
import { browserSandbox } from './sandbox-browser';

/**
 * A TypeScript project that is really checked and run in the browser. Nothing here loads the
 * compiler: it comes in its own worker, with the first `load`, `check` or `run`.
 */
export function createProjectClient(options: { debounceMs?: number } = {}): ProjectClient {
  return connectProjectClient({
    compiler: createWorkerCompiler(),
    runner: createRunner(browserSandbox),
    ...options,
  });
}

/**
 * A judge: the compiler, the runtime and what the course asks, together in one sandbox, so that the
 * course's code can run the project and compile variants of it at once. `source` is the course's
 * entry: `() => import('./inside.ts?sandboxed').then((module) => module.default)`.
 */
export function createJudge<Request, Answer>(
  source: () => Promise<string>,
  options: { timeLimit?: number; debounceMs?: number } = {},
): Judge<Request, Answer> {
  return connectJudge({ sandbox: browserSandbox, source, ...options });
}

export * from './graph';
export * from './project';
export type { CheckOptions, ProjectClient } from './client';
export { COMPILER_OPTIONS } from './compiler/options';
export type { CheckResult, Diagnostic, TypeEscape } from './compiler/types';
export { DEFAULT_TIME_LIMIT, type RunResult, type TestFileResult } from './runner';
export type { OutsideUse } from './compiler/outside';
export type { Bench, LoadedModule, Surroundings, TestSurroundings } from './judge/bench';
export type { Judge, JudgeResult } from './judge/client';
export type { JudgeCourse } from './judge/inside';
export { DEFAULT_NOW } from './runtime/clock';
export { splitLines, type LineOp } from './runtime/line-diff';
export type {
  Attempt,
  CallOutcome,
  CallSpec,
  ConsoleLine,
  Place,
  RunError,
  RunRequest,
  TestResult,
} from './runtime/protocol';
