import type { CheckResult, Compiler } from './compiler/types';
import type { Project } from './project';
import type { RunRequest } from './runtime/protocol';
import type { Runner, RunResult } from './runner';

export interface CheckOptions {
  /** Where the player started: only the `any`, `as` and `@ts-ignore` added since then are told. */
  baseline?: Project;
  /** Overrides the client's wait. 0 for a check the player asked for. */
  debounceMs?: number;
}

export interface ProjectClient {
  /** Gets the compiler ready before it is needed. Rejects if it cannot load. */
  load(): Promise<void>;
  /** Null when a later `check` replaced it. Checks and runs do not cancel each other. */
  check(project: Project, options?: CheckOptions): Promise<CheckResult | null>;
  /** Null when a later `run` replaced it. Type errors do not stop it, as in Vitest. */
  run(
    project: Project,
    request: RunRequest,
    options?: { timeLimit?: number },
  ): Promise<RunResult | null>;
  /** Cancels what is running and frees the compiler. */
  dispose(): void;
}

export interface ClientParts {
  compiler: Compiler & { dispose?(): void };
  runner: Runner;
  /** How long a check waits for the next keystroke. */
  debounceMs?: number;
}

export function connectProjectClient({
  compiler,
  runner,
  debounceMs = 150,
}: ClientParts): ProjectClient {
  const checks = latestOnly();
  const runs = latestOnly();
  // The compiler does one thing at a time: a check that is no longer wanted never gets to it.
  let busy: Promise<unknown> = Promise.resolve();
  const compile = <T>(signal: AbortSignal, job: () => Promise<T>): Promise<T> => {
    const next = busy.then(() => {
      signal.throwIfAborted();
      return job();
    });
    busy = next.catch(() => undefined);
    return next;
  };

  return {
    load: async () => {
      await compiler.compile({});
    },
    check: (project, options = {}) =>
      checks.run(async (signal) => {
        await wait(options.debounceMs ?? debounceMs, signal);
        return compile(signal, () => compiler.check(project, options.baseline));
      }),
    run: (project, request, { timeLimit } = {}) =>
      runs.run(async (signal) => {
        const compiled = await compile(signal, () => compiler.compile(project));
        signal.throwIfAborted();
        return runner.run(compiled, request, {
          signal,
          ...(timeLimit === undefined ? {} : { timeLimit }),
        });
      }),
    dispose() {
      checks.cancel();
      runs.cancel();
      compiler.dispose?.();
    },
  };
}

/** Runs jobs where the last one wins: the one before resolves to null at once. */
export function latestOnly() {
  let current: AbortController | undefined;
  const cancel = () => current?.abort();
  const run = async <T>(job: (signal: AbortSignal) => Promise<T>): Promise<T | null> => {
    cancel();
    const mine = new AbortController();
    current = mine;
    const replaced = new Promise<null>((resolve) => {
      mine.signal.addEventListener('abort', () => {
        resolve(null);
      });
    });
    const result = job(mine.signal).catch((error: unknown) => {
      if (mine.signal.aborted) return null;
      throw error;
    });
    return Promise.race([replaced, result]);
  };
  return { run, cancel };
}

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    });
  });
}
