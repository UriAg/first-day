import type { ImportGraph } from '../graph';
import type { Project } from '../project';
import type { CompiledProject } from '../runtime/protocol';

export interface Diagnostic {
  /** Without a file, the error is about the whole project. */
  file?: string;
  /** From 1, as `tsc` prints them. */
  line: number;
  column: number;
  /** Where the marked text ends. */
  endLine: number;
  endColumn: number;
  /** 2322 for TS2322. */
  code: number;
  message: string;
}

/** A place that turns the type checker off. Shown to the player, never an error. */
export interface TypeEscape {
  kind: 'any' | 'as' | 'ts-ignore';
  file: string;
  line: number;
  column: number;
  /** The whole line, trimmed. */
  text: string;
}

export interface CheckResult {
  ok: boolean;
  diagnostics: Diagnostic[];
  /** Added since the baseline, or all of them without one. */
  escapes: TypeEscape[];
  graph: ImportGraph;
}

/** The project as JavaScript, and the runtime that runs it. */
export interface Compiled {
  project: CompiledProject;
  /** An expression with the runtime's `start(host, inputText)`. */
  runtime: string;
}

export interface Compiler {
  check(project: Project, baseline?: Project): Promise<CheckResult>;
  /** Never fails: a file with a syntax error fails when it is imported, as in Vitest. */
  compile(project: Project): Promise<Compiled>;
}
