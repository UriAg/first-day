import type { Diagnostic } from '../../simulators/typescript/compiler/types';
import type { Place } from '../../simulators/typescript/runtime/protocol';

export type { Diagnostic, Place };
export type { Project, ProjectDiff } from '../../simulators/typescript/project';
export type { TestFileResult } from '../../simulators/typescript/runner';

/** A compiler error, with what it means in plain words when the course has it. */
export type Problem = Diagnostic & { explanation?: string };

/** Something the course asked of the code, as the player reads it. `null`: not tried yet. */
export interface RequestedCheck {
  id: string;
  /** Without one, it goes under "Lo que pidieron". */
  group?: string;
  label: string;
  passed: boolean | null;
  /** It does not pass because the player's code stops halfway, and not because it is not done. */
  broken?: boolean;
  /** What it gave, or what was expected. */
  detail?: string;
}

/** A line where the player told the compiler not to look. It is told, and it is not an error. */
export interface TypeEscapeNote {
  file: string;
  line: number;
  column: number;
  text: string;
}

/** What the last save gave. `idle`: nothing was changed or run yet. */
export type SaveStatus =
  | { kind: 'idle' | 'unsaved' | 'running' | 'ok' }
  /** Errors in the player's code. */
  | { kind: 'problems'; count: number }
  /** The code works, and does not do yet everything that was asked. */
  | { kind: 'missing'; count: number }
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
