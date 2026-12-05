/**
 * Content model of the mission engine. See docs/architecture/technical-design.md §3.1.
 *
 * The engine is generic: `W` is the simulator's world and `E` the events it emits plus the ones
 * of the interface (an app opened, a page read). It never looks inside them; the chapter's
 * conditions do.
 */

/** Minimum shape of an event. */
export interface EngineEvent {
  type: string;
}

/** What conditions, reactions and gates can look at. */
export interface Ctx<W, E extends EngineEvent> {
  /** The simulator's current state. */
  world: W;
  /** The act's snapshot, as it was when the act started. */
  initial: W;
  /** Every event of the act, oldest first. */
  events: readonly E[];
  /** Events of the current mission only. */
  missionEvents: readonly E[];
  /** Answers given in the act: question id → option id. */
  answers: Readonly<Record<string, string>>;
}

export type Condition<W, E extends EngineEvent> = (ctx: Ctx<W, E>) => boolean;

/** A chat line from a character. `from` is a person id of the company. */
export interface ChatMessage {
  from: string;
  text: string;
}

export interface Option {
  id: string;
  text: string;
  correct?: boolean;
  /** What the character answers to this option. */
  reply: ChatMessage[];
}

/** A question answered with options (never free text). */
export interface Question<W, E extends EngineEvent> {
  id: string;
  /** The message that asks it. */
  ask: ChatMessage[];
  options: Option[];
  /** The options only appear once this holds (for example, after a listing ran). */
  gate?: Condition<W, E>;
  /** What the reply area says while the gate is closed. The interface has a default. */
  disabledText?: string;
  /**
   * Send `ask` when the gate opens instead of when the question comes up: for a question that
   * names something the user may not have seen yet. If the gate is already open, it is asked at
   * once.
   */
  askWhenOpen?: boolean;
}

/** Tiered help: conceptual → command → explained solution. */
export type Hints = readonly string[];

/** Answers to something the user did, without stopping it. */
export interface Reaction<W, E extends EngineEvent> {
  id: string;
  when: (event: E, ctx: Ctx<W, E>) => boolean;
  say: ChatMessage[];
  /** How often it may fire: once per act (default), once per mission, or every time. */
  once?: 'act' | 'mission' | false;
  /** Manual entries it unlocks (for example, on the first connection to the server). */
  unlocks?: string[];
}

/** Stops a dangerous line before it runs. */
export interface Guard<W, E extends EngineEvent> {
  id: string;
  matches: (line: string, ctx: Ctx<W, E>) => boolean;
  say: ChatMessage[];
  /** What the terminal prints instead of running the line (outside the story). */
  notice?: string;
}

/** A visible step of a checklist mission (the Prologue). */
export interface Step<W, E extends EngineEvent> {
  id: string;
  label: string;
  done: Condition<W, E>;
}

export type MissionType = 'answer' | 'repair' | 'verify' | 'intervene' | 'challenge' | 'tour';

export interface Mission<W, E extends EngineEvent> {
  /** The script's id: "M1.3". */
  id: string;
  title: string;
  type: MissionType;
  /** Messages that raise the need. */
  trigger: ChatMessage[];
  /** What the user must achieve, as shown in the guide. */
  goal: string;
  /** Questions, in order. Each must get its correct option. */
  questions?: Question<W, E>[];
  /** State condition. The mission closes when it holds and every question is answered. */
  complete?: Condition<W, E>;
  /** Visible checklist; the mission also needs every step done. */
  steps?: Step<W, E>[];
  hints: Hints;
  reactions?: Reaction<W, E>[];
  guards?: Guard<W, E>[];
  /** What the character says when the mission closes. */
  closing: ChatMessage[];
  /** Manual entries unlocked when the mission closes. */
  manual?: string[];
  /** Map layers revealed when the mission closes. The chapter's map decides what each one draws. */
  mapReveal?: string[];
}

export interface Act<W, E extends EngineEvent> {
  id: string;
  title: string;
  /** Deterministic snapshot the act starts from. */
  initialState: () => W;
  /** "Al día siguiente…": messages before the first mission. */
  transition: ChatMessage[];
  missions: Mission<W, E>[];
  /** Unguided challenge, last. */
  challenge?: Mission<W, E>;
  /** Messages when the act closes. */
  closing: ChatMessage[];
  /** Reactions and guards that apply to every mission of the act. */
  reactions?: Reaction<W, E>[];
  guards?: Guard<W, E>[];
  /** Manual entries available as soon as the act starts. */
  manual?: string[];
  /** Map layers revealed when the act closes ("the map is complete"). */
  mapReveal?: string[];
  /**
   * When it closes, the next act starts at once and keeps the world (the Prologue flows into
   * Act 1 on the same morning). Otherwise the user decides when to go on.
   */
  flowsIntoNext?: boolean;
  estimatedMinutes: number;
}

export interface Chapter<W, E extends EngineEvent> {
  slug: string;
  title: string;
  /** Prologue first, then the acts. */
  acts: Act<W, E>[];
}
