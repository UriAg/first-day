import { connectProjectClient, type ProjectClient } from './client';
import { createWorkerCompiler } from './compiler/worker-client';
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

export * from './graph';
export * from './project';
export type { CheckOptions, ProjectClient } from './client';
export { COMPILER_OPTIONS } from './compiler/options';
export type { CheckResult, Diagnostic, TypeEscape } from './compiler/types';
export { DEFAULT_TIME_LIMIT, type RunResult, type TestFileResult } from './runner';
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
