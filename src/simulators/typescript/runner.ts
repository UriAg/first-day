import type { Compiled } from './compiler/types';
import { DEFAULT_NOW } from './runtime/clock';
import { decodeValue, encodeValue } from './runtime/codec';
import type {
  Attempt,
  CallOutcome,
  ConsoleLine,
  RunError,
  RunEvent,
  RunRequest,
  RuntimeInput,
  TestResult,
} from './runtime/protocol';

export const DEFAULT_TIME_LIMIT = 2000;

export interface TestFileResult {
  file: string;
  tests: TestResult[];
  /** What failed outside any test: loading the file, a `describe` body, a file with no tests. */
  errors: RunError[];
}

export interface RunResult {
  /** `timeout`: stopped at the time limit. `crashed`: the sandbox died, for example, out of memory. */
  status: 'done' | 'timeout' | 'crashed';
  /** Everything finished, and nothing failed. */
  ok: boolean;
  /** Where it was when it was stopped. */
  stoppedAt?: { file: string; test?: string[] } | { call: number };
  files: TestFileResult[];
  /** By position in the request; what never ran is missing. */
  calls: CallOutcome[];
  /** Each time the code tried to use the network or a timer. */
  attempts: Attempt[];
  console: ConsoleLine[];
  /** Rejected promises nobody handled. Vitest fails the run for them, and so does `ok`. */
  unhandled: RunError[];
  crash?: string;
}

export interface RunOptions {
  /** Real ms, from the moment the code starts. */
  timeLimit?: number;
  signal?: AbortSignal;
}

export interface Runner {
  run(compiled: Compiled, request: RunRequest, options?: RunOptions): Promise<RunResult>;
}

/** A way to run the runtime somewhere it can be killed. */
export interface Sandbox {
  /** Starts it. Each text `post`ed inside comes to `onMessage`; `onCrash`, if it dies alone. */
  open(
    payload: { runtime: string; input: string },
    onMessage: (text: string) => void,
    onCrash: (reason: string) => void,
  ): OpenSandbox;
}

export interface OpenSandbox {
  /** To the runtime's `onMessage`. */
  send(text: string): void;
  kill(): void;
}

/** Starting the sandbox is not the player's fault: it gets its own, longer limit. */
export const START_LIMIT = 15_000;

export function createRunner(sandbox: Sandbox): Runner {
  return {
    run: (compiled, request, { timeLimit = DEFAULT_TIME_LIMIT, signal } = {}) =>
      new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        const recorder = createRecorder(request);
        const finish = (settle: () => void) => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', abort);
          opened.kill();
          settle();
        };
        const stop = (status: RunResult['status'], crash?: string) => {
          finish(() => {
            resolve(recorder.result(status, crash));
          });
        };
        const abort = () => {
          finish(() => {
            reject(signal?.reason as Error);
          });
        };
        let timer = setTimeout(() => {
          finish(() => {
            reject(new Error('The sandbox did not start'));
          });
        }, START_LIMIT);
        signal?.addEventListener('abort', abort);
        const opened = sandbox.open(
          { runtime: compiled.runtime, input: JSON.stringify(toInput(compiled, request)) },
          (text) => {
            const event = readEvent(text);
            if (event?.type === 'ready') {
              clearTimeout(timer);
              timer = setTimeout(() => {
                stop('timeout');
              }, timeLimit);
            } else if (event?.type === 'done') stop('done');
            else if (event?.type === 'crash') stop('crashed', event.message);
            else if (event) recorder.add(event);
          },
          (reason) => {
            stop('crashed', reason);
          },
        );
      }),
  };
}

function toInput({ project }: Compiled, request: RunRequest): RuntimeInput {
  const now = request.now === undefined ? DEFAULT_NOW : new Date(request.now).getTime();
  if (request.kind === 'tests') return { project, now, tests: request.files };
  const calls = request.calls.map((call) => ({
    module: call.module,
    export: call.export,
    args: encodeValue(call.args ?? []),
  }));
  return { project, now, calls };
}

/** The player's code shares the sandbox with the runtime: what comes out is data, and is checked. */
function readEvent(text: unknown): RunEvent | undefined {
  try {
    const event = JSON.parse(String(text)) as RunEvent | null;
    return typeof event?.type === 'string' ? event : undefined;
  } catch {
    return undefined;
  }
}

/** Puts the events of a run together. */
export function createRecorder(request: Pick<RunRequest, 'kind'>) {
  const files = new Map<string, TestFileResult>();
  const calls: CallOutcome[] = [];
  const attempts: Attempt[] = [];
  const console: ConsoleLine[] = [];
  const unhandled: RunError[] = [];
  let running: RunResult['stoppedAt'];

  const add = (event: RunEvent) => {
    switch (event.type) {
      case 'file-start':
        files.set(event.file, { file: event.file, tests: [], errors: [] });
        running = { file: event.file };
        break;
      case 'test-start':
        running = { file: event.file, test: event.name };
        break;
      case 'test-end':
        files.get(event.file)?.tests.push(event.result);
        running = { file: event.file };
        break;
      case 'file-error':
        files.get(event.file)?.errors.push(event.error);
        break;
      case 'call-start':
        running = { call: event.index };
        break;
      case 'call-end':
        calls[event.index] = { ok: true, value: decodeValue(event.value) };
        break;
      case 'call-failed':
        calls[event.index] = { ok: false, reason: event.reason, error: event.error };
        break;
      case 'attempt':
        attempts.push(event.attempt);
        break;
      case 'console':
        console.push(event.line);
        break;
      case 'unhandled':
        unhandled.push(event.error);
        break;
    }
  };

  const result = (status: RunResult['status'], crash?: string): RunResult => {
    const all = [...files.values()];
    const passed =
      request.kind === 'tests'
        ? all.length > 0 &&
          all.every((file) => !file.errors.length && file.tests.every((t) => t.status === 'passed'))
        : calls.every((call) => call.ok);
    return {
      status,
      ok: status === 'done' && passed && unhandled.length === 0,
      ...(status !== 'done' && running ? { stoppedAt: running } : {}),
      files: all,
      calls,
      attempts,
      console,
      unhandled,
      ...(crash === undefined ? {} : { crash }),
    };
  };

  return { add, result };
}
