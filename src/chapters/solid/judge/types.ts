import type {
  Diagnostic,
  ImportGraph,
  OutsideUse,
  Project,
  RunResult,
  TypeEscape,
} from '../../../simulators/typescript';
import type { ActId, StepId } from '../project';
import type { AnyOrder } from '../samples';
import type { OrderView } from '../views';

export interface JudgeRequest {
  files: Project;
  act: ActId;
  /** Null when nothing is asked: the code is compiled, tested and shown. */
  step: StepId | null;
  /** The project when the mission began: what changed is counted from here. */
  before: Project;
  /** The version whose test was seen failing, with the bug still there. */
  red: Project | null;
  /** The orders to show, by their id in `SAMPLES`. */
  orders: readonly string[];
  /** The purchases made in the notebook. Their documents are shown with the rest. */
  placed?: readonly AnyOrder[];
  /** Another step: whether this code already does what it asks. */
  ahead?: StepId | undefined;
  /** The next request of Sales, on this code and on another version. */
  whatIf?: { what: 'cap' | 'line'; versus: Project } | undefined;
}

/** A line that somebody changes. `before` is empty when it is new. */
export interface LineEdit {
  file: string;
  /** From 1. */
  line: number;
  before: string;
  after: string;
}

/** What the next request of Sales does to a version, really run. Only what its step asks. */
export interface Tried {
  edits: LineEdit[];
  /** The cap goes up to $ 8.000: Ana's cart, what she is charged, and the discount of her invoice. */
  cart?: number;
  charge?: number;
  invoice?: number;
  /** One more line for the email: who says it. */
  inEmail?: boolean;
  inInvoice?: boolean;
}

export interface CheckVerdict {
  id: string;
  /** `shown` is told, and does not block. */
  level: 'required' | 'shown';
  passed: boolean;
  /** Why not, in English and with values: for us. What the player reads belongs to the content. */
  reason: string | null;
}

/** The places a new shipping type would have to reach, and which ones the compiler points at. */
export interface ShippingWatch {
  watched: { file: string; line: number }[];
  /** Modules that name a shipping type and that no error points at. */
  silent: string[];
}

/** What the project looks like for the map. */
export interface Shape {
  graph: ImportGraph;
  /** Where it reads the clock, or uses the network. */
  outside: OutsideUse[];
}

export interface Cost {
  files: number;
  /** Groups of lines that changed together. */
  places: number;
  added: number;
  /** Lines that existed and were changed or removed. */
  touched: number;
  /** Lines of test files, which are apart. */
  tests: number;
}

/**
 * What the reviewer has to say of a place in the player's code, by its reason. The words are the
 * course's.
 */
export interface Remark {
  reason: string;
  file: string;
  /** From 1. */
  line: number;
  /** What the words name, such as another file. */
  names: Readonly<Record<string, string>>;
}

export interface Judgement {
  step: StepId | null;
  /** The compiler finds no errors, and the project's own tests pass, on the day of the story. */
  works: boolean;
  /** Every required check passes. False when there is no step. */
  passes: boolean;
  errors: Diagnostic[];
  /** `any`, `as` and `@ts-ignore` added in the mission. Shown, never forbidden. */
  escapes: TypeEscape[];
  tests: RunResult;
  checks: CheckVerdict[];
  /** Of the design: what rejects it, or what the approval says when everything passes. */
  remarks: Remark[];
  orders: OrderView[];
  cost: Cost;
  shape: Shape;
  shapeBefore: Shape;
  /** Null until the shipping types have a name in the code (Act 3). */
  shipping: ShippingWatch | null;
  /** What `JudgeRequest.ahead` asked. */
  ahead?: { step: StepId; passes: boolean };
  /** Missing: nobody asked. Null: it takes more than changing a few lines. */
  whatIf?: { own: Tried | null; versus: Tried | null };
}
