import type { Diagnostic } from '../../simulators/typescript/compiler/types';
import type { Place } from '../../simulators/typescript/runtime/protocol';

export type { Diagnostic, Place };
export type { Project, ProjectDiff } from '../../simulators/typescript/project';
export type { TestFileResult } from '../../simulators/typescript/runner';

/** A compiler error, with what it means in plain words when the course has it. */
export type Problem = Diagnostic & { explanation?: string };

/** What the last save gave. `idle`: nothing was changed or run yet. */
export type SaveStatus =
  | { kind: 'idle' | 'unsaved' | 'running' | 'ok' }
  | { kind: 'problems'; count: number }
  /** The code was stopped at the time limit. */
  | { kind: 'endless'; at?: Place };

/** A place to open in the editor. A new `seq` opens it again, even if the place is the same. */
export interface OpenRequest {
  file: string;
  line?: number;
  column?: number;
  /** Marks up to here, on the same line. */
  endColumn?: number;
  seq: number;
}
