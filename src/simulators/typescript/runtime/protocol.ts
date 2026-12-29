/** What goes in and out of the sandbox. Everything travels as JSON text. */

export interface Place {
  file: string;
  line: number;
  column: number;
}

export interface CompiledModule {
  /** CommonJS. */
  code: string;
  /** The `mappings` field of its source map. */
  mappings: string;
  /** What each specifier resolves to; null when nothing does. */
  imports: Record<string, string | null>;
  /** The file could not be parsed: importing it fails with this. */
  syntaxError?: { message: string; line: number; column: number };
}

export type CompiledProject = Record<string, CompiledModule>;

export interface CallSpec {
  module: string;
  export: string;
  /** Plain values: JSON plus `undefined`, `Date`, `Map`, `Set`, `bigint`, `NaN` and infinities. */
  args?: unknown[];
}

export type RunRequest = {
  /** Simulated time the code sees, in ms or ISO. Default: `DEFAULT_NOW`. */
  now?: number | string;
} & (
  | { kind: 'tests'; files: string[] }
  /** In order, over the same loaded modules: what one call leaves in memory, the next one sees. */
  | { kind: 'calls'; calls: CallSpec[] }
);

export interface RunError {
  /** `error.name`, as Vitest prints it; "Unknown Error" for a thrown value that is not an error. */
  name: string;
  message: string;
  /** The name of the class the thrown value belongs to, if any. */
  type?: string;
  /** Vitest's "- Expected + Received" block, without colors. */
  diff?: string;
  /** The first line of the project in the stack, in the TypeScript file. */
  at?: Place;
  /** Every line of the project in the stack. */
  stack: Place[];
}

export interface TestResult {
  /** The names of its `describe` blocks and its own. */
  name: string[];
  status: 'passed' | 'failed';
  error?: RunError;
}

export type CallOutcome =
  /** Instances of classes come out as plain objects, functions as `{ $opaque: '[Function x]' }`. */
  | { ok: true; value: unknown }
  | {
      ok: false;
      reason: 'threw' | 'missing-export' | 'import-failed' | 'never-settled';
      error: RunError;
    };

export interface Attempt {
  kind: 'network' | 'timer';
  /** `fetch`, `setTimeout`… */
  api: string;
  /** The address, or the delay in ms. */
  detail: string;
  at?: Place;
}

export interface ConsoleLine {
  level: 'log' | 'info' | 'warn' | 'error' | 'debug';
  text: string;
}

export type RunEvent =
  | { type: 'ready' }
  | { type: 'file-start'; file: string }
  | { type: 'test-start'; file: string; name: string[] }
  | { type: 'test-end'; file: string; result: TestResult }
  | { type: 'file-error'; file: string; error: RunError }
  | { type: 'call-start'; index: number }
  | { type: 'call-end'; index: number; value: unknown }
  | {
      type: 'call-failed';
      index: number;
      reason: Extract<CallOutcome, { ok: false }>['reason'];
      error: RunError;
    }
  | { type: 'attempt'; attempt: Attempt }
  | { type: 'console'; line: ConsoleLine }
  | { type: 'unhandled'; error: RunError }
  | { type: 'crash'; message: string }
  | { type: 'done' };

/** What each transport (browser worker, Node thread) gives the runtime. */
export interface Host {
  post(text: string): void;
  /** Calls back in a later task, once every pending promise job has run. */
  turn(callback: () => void): void;
  /** Tells about rejected promises nobody handled, and errors outside any call. */
  onUnhandled(callback: (error: unknown) => void): void;
  /** What the outside sends after the start. */
  onMessage(callback: (text: string) => void): void;
}

/** What travels to the runtime: `RunRequest` with encoded arguments, and the code. */
export interface RuntimeInput {
  project: CompiledProject;
  now: number;
  tests?: string[];
  calls?: { module: string; export: string; args: unknown }[];
}
