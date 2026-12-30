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

/** An entry of the chat's transcript, as the engine keeps it (see `EngineState.transcript`). */
export type TranscriptEntry =
  | {
      kind: 'message';
      seq: number;
      from: string;
      text: string;
      /** A channel the line goes to (the team's); missing: the speaker's chat with the user. */
      to?: string;
      attachment?: string;
    }
  /** The user picked an option. */
  | {
      kind: 'answer';
      seq: number;
      questionId: string;
      optionId: string;
      text: string;
      /** Who asked: the answer goes to that person's conversation (missing in old saves). */
      to?: string;
    }
  /** A mission closed (outside the story: the guide shows it, the chat does not). */
  | { kind: 'mission.completed'; seq: number; missionId: string }
  | { kind: 'act.completed'; seq: number; actId: string }
  /**
   * A change to the world (`Mission.effects`), outside the chat: the caller applies it when it
   * reaches this point of the transcript, before the messages that follow.
   */
  | { kind: 'effect'; seq: number; effect: string };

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
  /**
   * Reactions that already fired in the act, by key: the reaction's id, or `mission:id` for those
   * that fire once per mission. A reaction with no lines works as a marker of something seen.
   */
  fired: readonly string[];
  /** The current mission's id, if a mission is open. */
  mission?: string;
  /**
   * The whole transcript so far, across acts: whether a person already wrote (a first line that
   * introduces them only in an empty conversation), what an earlier act's lines said. Missing in
   * contexts built outside the engine.
   */
  transcript?: readonly TranscriptEntry[];
}

export type Condition<W, E extends EngineEvent> = (ctx: Ctx<W, E>) => boolean;

/**
 * A chat line from a character. `from` is a person id of the company; `to`, a channel of the
 * company (the team's), when the line is said there instead of in the speaker's chat with the user.
 */
export interface ChatMessage {
  from: string;
  text: string;
  to?: string;
  /** A file that goes with it (a screenshot), by an id that the course knows how to draw. */
  attachment?: string;
}

/**
 * What a character says: fixed lines, or lines that depend on what happened (a closing line that
 * changes with the path the user took). Reactions also get the event that fired them.
 */
export type Say<W, E extends EngineEvent> =
  ChatMessage[] | ((ctx: Ctx<W, E>, event?: E) => ChatMessage[]);

export interface Option<W = unknown, E extends EngineEvent = EngineEvent> {
  id: string;
  text: string;
  /**
   * The right answer. A condition is checked when the user answers: for questions whose correct
   * option depends on the live state or on what the user saw last.
   */
  correct?: boolean | Condition<W, E>;
  /** What the character answers to this option. */
  reply: Say<W, E>;
  /**
   * The option is offered only once this holds: a wrong answer that comes from something the
   * user has to see first (a number in a listing, a tag in `docker images`). Misconceptions and
   * the right answer have none: they never depend on having looked somewhere else.
   */
  when?: Condition<W, E>;
  /**
   * World effects of picking it, when it is correct (a character edits the company's Wiki with the
   * answer): recorded in the transcript after the answer, before the reply. See `Mission.effects`.
   */
  effects?: string[];
}

/** A question answered with options (never free text). */
export interface Question<W, E extends EngineEvent> {
  id: string;
  /**
   * The message that asks it: where its answers go, what the reply area refers to, and what is
   * said again when a buried question opens.
   */
  ask: ChatMessage[];
  /**
   * What is actually said when it is asked, when that depends on the moment (the end of the
   * previous reply and the question in one message: «Eso. ¿Qué llenó el disco?»). Missing: `ask`.
   * Its last line should end with `ask`'s last line, so a buried question is found again.
   */
  asking?: (ctx: Ctx<W, E>) => ChatMessage[];
  /**
   * Its options. A function builds them from the moment (an option that names whatever container
   * is failing now); ids must stay stable.
   */
  options: Option<W, E>[] | ((ctx: Ctx<W, E>) => Option<W, E>[]);
  /** The options only appear once this holds (for example, after a listing ran). */
  gate?: Condition<W, E>;
  /**
   * What the reply area says while the gate is closed. The interface has a default (also when a
   * function returns undefined: a text only while something specific is missing).
   */
  disabledText?: string | ((ctx: Ctx<W, E>) => string | undefined);
  /**
   * Send `ask` when the gate opens instead of when the question comes up: for a question that
   * names something the user may not have seen yet. If the gate is already open, it is asked at
   * once.
   */
  askWhenOpen?: boolean;
  /**
   * Send `ask` only once this holds (a question sent as a reaction to something the user did),
   * independently of the gate, which still decides when the options are offered.
   */
  askWhen?: Condition<W, E>;
  /**
   * The question is not needed when this holds as it comes up (another path made it moot): it is
   * not asked and counts as done. Checked while it is the current question, so one already asked
   * is withdrawn as soon as this holds (the user did it instead of answering).
   */
  skip?: Condition<W, E>;
}

/** A hint: fixed text, or text that depends on what happened (a variant for another path). */
export type Hint<W = unknown, E extends EngineEvent = EngineEvent> =
  string | ((ctx: Ctx<W, E>) => string);

/** Tiered help: conceptual → command (or the course's own middle step) → explained solution. */
export type Hints<W = unknown, E extends EngineEvent = EngineEvent> = readonly Hint<W, E>[];

/**
 * Answers to something the user did, without stopping it. Either to an event (`when`), or to a
 * state of things (`holds`), checked after every command and every clock tick: with `for`, only
 * once it has held that long without interruption (a nudge after a silence).
 */
export interface Reaction<W, E extends EngineEvent> {
  id: string;
  when?: (event: E, ctx: Ctx<W, E>) => boolean;
  holds?: Condition<W, E>;
  /** With `holds`: milliseconds of the chapter's clock it must hold in a row. */
  for?: number;
  /**
   * With `for`: the wait starts over when this value changes while `holds` still does (another
   * save of the same file).
   */
  since?: (ctx: Ctx<W, E>) => string | number;
  say: Say<W, E>;
  /** How often it may fire: once per act (default), once per mission, or every time. */
  once?: 'act' | 'mission' | false;
  /** Manual entries it unlocks (for example, on the first connection to the server). */
  unlocks?: string[];
  /**
   * World effects when it fires (a character acts on the world once something holds: Nico wipes
   * staging after the user's backup). Recorded in the transcript before its lines, like
   * `Mission.effects`; the caller applies them.
   */
  effects?: string[];
}

/** Stops a dangerous line before it runs. */
export interface Guard<W, E extends EngineEvent> {
  id: string;
  matches: (line: string, ctx: Ctx<W, E>) => boolean;
  say: ChatMessage[];
  /** What it says instead when that depends on the line or the moment. */
  saying?: (line: string, ctx: Ctx<W, E>) => ChatMessage[];
  /** What the terminal prints instead of running the line (outside the story). */
  notice?: string;
}

/** A visible step of a checklist mission (the Prologue). */
export interface Step<W, E extends EngineEvent> {
  /** Shown, but the mission can complete without it. */
  optional?: boolean;
  id: string;
  label: string;
  done: Condition<W, E>;
  /** Only for whoever this holds: a mission with two versions. */
  when?: Condition<W, E>;
}

export type MissionType = 'answer' | 'repair' | 'verify' | 'intervene' | 'challenge' | 'tour';

export interface Mission<W, E extends EngineEvent> {
  /** The script's id: "M1.3". */
  id: string;
  title: string;
  type: MissionType;
  /** Messages that raise the need (they may depend on what the user already did). */
  trigger: Say<W, E>;
  /** What the user must achieve, as shown in the guide (it may change with the mission's stage). */
  goal: string | ((ctx: Ctx<W, E>) => string);
  /** Questions, in order. Each must get its correct option. */
  questions?: Question<W, E>[];
  /** State condition. The mission closes when it holds and every question is answered. */
  complete?: Condition<W, E>;
  /** Visible checklist; the mission also needs every step done. */
  steps?: Step<W, E>[];
  hints: Hints<W, E>;
  /**
   * The mission's stage, for hints given by stage: when it changes, the hint ladder starts over
   * (the hints, functions of the moment, then give the new stage's). Missing: one ladder.
   */
  hintStage?: (ctx: Ctx<W, E>) => string;
  reactions?: Reaction<W, E>[];
  guards?: Guard<W, E>[];
  /** What the character says when the mission closes. */
  closing: Say<W, E>;
  /**
   * Changes to the world when the mission opens, before its trigger (a character edits a file).
   * Ids the chapter knows how to apply; the engine records them in the transcript, in order, and
   * the caller, who owns the world, applies them.
   */
  effects?: string[];
  /** Manual entries unlocked when the mission closes. */
  manual?: string[];
  /**
   * Manual entries unlocked when the mission opens, with its trigger: a character's line links to
   * an entry the user reads before the mission closes.
   */
  manualOnOpen?: string[];
  /** Map layers revealed when the mission closes. The chapter's map decides what each one draws. */
  mapReveal?: string[];
}

/** An act's preview in the catalog, outside the story. */
export interface ActPreview {
  /** One or two sentences on what happens and what the user does. */
  summary: string;
  /** What it is about, shortest first. */
  topics: string[];
  /** What it uses most (commands, for a course with a terminal); the course gives the heading. */
  uses?: string[];
}

/** An act the catalog offers to jump to. `index` is its place in `chapter.acts`. */
export interface ActChoice {
  index: number;
  title: string;
  /** What it assumes the user already knows (none for the first act). */
  assumes?: string;
  preview?: ActPreview;
}

export interface Act<W, E extends EngineEvent> {
  id: string;
  title: string;
  /** Deterministic snapshot the act starts from. */
  initialState: () => W;
  /** "Al día siguiente…": messages before the first mission. */
  transition: ChatMessage[];
  /** What the guide shows as the act starts, outside the story ("Al día siguiente"). */
  intro?: string;
  /** The act's premise, on Primer Día's intro card ("Jueves. Hoy sale la v2…"). */
  premise?: string;
  /** What the act assumes the user knows, shown when they jump straight to it. */
  assumes?: string;
  /**
   * Messages before the act's first ones only when the user jumps straight to it from the
   * catalog (who is who and what happened before); never when it follows the previous act or is
   * restarted. The jump puts them first in the transcript.
   */
  recap?: ChatMessage[];
  /** What the catalog shows to pick where to start: what it is about and what it touches. */
  preview?: ActPreview;
  missions: Mission<W, E>[];
  /** Unguided challenge, last. */
  challenge?: Mission<W, E>;
  /**
   * A last exchange after the challenge, before the act's closing (the MVP close: the Wiki
   * update). Played like a mission; the guide shows it as the act's wrap-up.
   */
  epilogue?: Mission<W, E>;
  /** Messages when the act closes (they may depend on what the user did in it). */
  closing: Say<W, E>;
  /** Reactions and guards that apply to every mission of the act. */
  reactions?: Reaction<W, E>[];
  guards?: Guard<W, E>[];
  /** Manual entries available as soon as the act starts. */
  manual?: string[];
  /** Map layers revealed when the act closes ("the map is complete"). */
  mapReveal?: string[];
  /** Map layers already revealed when the act starts (what the previous acts discovered). */
  mapStart?: string[];
  /**
   * When it closes, the next act starts at once and keeps the world (the Prologue flows into
   * Act 1 on the same morning). Otherwise the user decides when to go on.
   */
  flowsIntoNext?: boolean;
  estimatedMinutes: number;
}

/**
 * A bounded playground (principle 17): the chapter's world from a pinned snapshot, with no
 * missions, hints, reactions or guards. The engine does not run it; the interface does, from this
 * definition.
 */
export interface Playground<W> {
  /** Deterministic snapshot it starts from (and "Reiniciar" goes back to). */
  initialState: () => W;
  /** Manual entries available. */
  manual: string[];
  /** Map layers revealed (the map is complete). */
  mapLayers: string[];
  /** World effects already applied to things outside the world (a Wiki already edited). */
  effects: string[];
  /** Notices outside the story, shown on entering, in order, each dismissible. */
  notices: string[];
  /** The confirmation before going back to the snapshot. */
  resetConfirm: string;
}

export interface Chapter<W, E extends EngineEvent> {
  slug: string;
  title: string;
  /** The world's simulated time, in ms, for reactions that wait (`Reaction.for`). */
  clock?: (world: W) => number;
  /** Prologue first, then the acts. */
  acts: Act<W, E>[];
  /** Where to try things once the acts are done. */
  playground?: Playground<W>;
}
