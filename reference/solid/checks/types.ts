/** What a check can do with a project. The capture and the browser each give their own version. */
export type Files = Record<string, string>;

export interface CompilerError {
  file: string;
  /** From 0. */
  line: number;
  code: number;
  message: string;
}

export interface Env {
  /** The moment every `new Date()` returns. */
  now: string;
  /** Answers `httpPost`. */
  network: (url: string, body: Record<string, unknown>) => Record<string, string>;
}

export interface TestResult {
  file: string;
  name: string;
  passed: boolean;
  /** The first line of the error, with its class: `AssertionError: ...`. */
  error: string;
}

export interface Project {
  files: Files;
  /** What the compiler says, with TypeScript 6.0.3 in strict mode. */
  errors: CompilerError[];
  /** Runs a module, new every time, with its own clock and network. */
  load(path: string, env?: Partial<Env>): Record<string, (...args: never[]) => unknown>;
  /** The same project with some files changed. */
  with(files: Files): Project;
}

/** A run of the project's own tests that a step needs before its checks. */
export interface TestRun {
  id: string;
  /** `red` is the moment when the player saw the new test fail. */
  of: 'now' | 'red';
  now: string;
  /** Files of ours that replace theirs for this run. */
  plant?: Files;
}

export interface Attempt {
  project: Project;
  /** The project when the test was last seen failing, if the step asks for it. */
  red: Project | null;
  tests: Record<string, TestResult[]>;
}

/** Where the reviewer writes in the player's code, and why. The words are in `comments.ts`. */
export interface Remark {
  /** The key of its texts. */
  reason: string;
  file: string;
  /** From 0. */
  line: number;
  /** What the texts name, by the word between braces: `{otro}`. */
  names: Record<string, string>;
}

export interface Check {
  id: string;
  what: string;
  /** `shown` is told to the player and does not block. */
  level: 'required' | 'shown';
  /** Why it does not pass, or `null`. */
  run(attempt: Attempt): string | null;
  /**
   * Only the checks on the design have it: what the reviewer writes in the pull request. They
   * never appear in the test panel, and pass while the behavior is still wrong.
   */
  remark?(attempt: Attempt): Remark | null;
}

export interface Step {
  id: string;
  /** Files that the story adds when the step begins. */
  adds?: Files;
  runs: TestRun[];
  checks: Check[];
  /** What the reviewer says when everything passes: only facts of the player's code. */
  approval?(attempt: Attempt): Remark[];
}

export interface CaseInfo {
  step: string;
  name: string;
  from: string;
  kind: 'valid' | 'weak' | 'wrong';
  note: string;
  deletes?: string[];
  /** The required checks that must reject a wrong solution: these and no other. */
  failsOn?: string[];
  /** The reviewer's remarks: the one that rejects it, or the ones of the approval. */
  remarks?: string[];
  /** Our version, which the next act continues. */
  team?: boolean;
}
