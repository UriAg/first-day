/**
 * The mission engine: a pure state machine over a chapter (technical design §3.3).
 *
 *   act: snapshot → transition → mission 1 … mission N → challenge → closing → next act
 *   mission: trigger → [events → reactions → complete?]* → closing
 *
 * The caller owns the simulator. After every command or clock tick it calls `observe` with the
 * current world and the new events; answers go through `answer`. Everything the characters say
 * is appended to `transcript`, which the chat plays.
 */
import type {
  Act,
  Chapter,
  ChatMessage,
  Condition,
  Ctx,
  EngineEvent,
  Guard,
  Hint,
  Mission,
  Option,
  Question,
  Reaction,
  Say,
  TranscriptEntry,
} from './types';

export type Entry = TranscriptEntry;

export interface EngineState<W, E extends EngineEvent> {
  /** Index in `chapter.acts`. */
  act: number;
  /** Index of the current mission; `missions.length` is the challenge. */
  mission: number;
  /** Index of the current question of the mission. */
  question: number;
  /** The act closed; the next one has not started. */
  actDone: boolean;
  /** Every act closed. */
  finished: boolean;
  initial: W;
  events: E[];
  /** Where the current mission's events start in `events`. */
  missionStart: number;
  /** The current mission's id (missing in old saves and once the act closed). */
  missionId?: string;
  /** Where each mission of the act started in `events` (missing in old saves). */
  starts?: Record<string, number>;
  /** Correct answers of the act: question id → option id. */
  answers: Record<string, string>;
  /** Wrong options already tried, per question. */
  attempts: Record<string, string[]>;
  /** Reactions that already fired in the act. */
  fired: string[];
  /**
   * State reactions with `for` whose condition holds now: since when (the chapter's clock).
   * Missing in old saves.
   */
  holding?: Record<string, number>;
  /** `askWhenOpen` questions already asked in the act. */
  asked: string[];
  /** Questions asked whose gate was closed afterwards (missing in old saves). See `reaskOpened`. */
  gated?: string[];
  /** Hint level shown per mission (0 = none). */
  hints: Record<string, number>;
  /** The stage each mission's hints were given for (`Mission.hintStage`; missing in old saves). */
  hintStages?: Record<string, string>;
  /** Missions closed, in every act. */
  completed: string[];
  /** Manual entries unlocked, in every act. */
  manual: string[];
  transcript: Entry[];
  seq: number;
}

/** Missions of an act in play order: the missions, the challenge, and the epilogue last. */
export const missionsOf = <W, E extends EngineEvent>(act: Act<W, E>): Mission<W, E>[] => [
  ...act.missions,
  ...(act.challenge ? [act.challenge] : []),
  ...(act.epilogue ? [act.epilogue] : []),
];

export function currentAct<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): Act<W, E> {
  const act = chapter.acts[state.act];
  if (!act) throw new Error(`act ${state.act} does not exist`);
  return act;
}

export function currentMission<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): Mission<W, E> | undefined {
  if (state.actDone) return undefined;
  return missionsOf(currentAct(chapter, state))[state.mission];
}

export function context<W, E extends EngineEvent>(state: EngineState<W, E>, world: W): Ctx<W, E> {
  return {
    world,
    initial: state.initial,
    events: state.events,
    missionEvents: state.events.slice(state.missionStart),
    answers: state.answers,
    fired: state.fired,
    ...(state.missionId !== undefined ? { mission: state.missionId } : {}),
    transcript: state.transcript,
  };
}

/** A question's `ask` waits for a condition (its own, or its gate with `askWhenOpen`). */
const waitsToAsk = <W, E extends EngineEvent>(q: Question<W, E>): Condition<W, E> | undefined =>
  q.askWhen ?? (q.askWhenOpen ? (q.gate ?? (() => true)) : undefined);

/** The current mission's goal text, now (a goal may change with the mission's stage). */
export function goalOf<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): string | undefined {
  const goal = currentMission(chapter, state)?.goal;
  return typeof goal === 'function' ? goal(context(state, world)) : goal;
}

/** The options of a question at this moment. */
export const optionsOf = <W, E extends EngineEvent>(
  question: Question<W, E>,
  ctx: Ctx<W, E>,
): Option<W, E>[] =>
  (typeof question.options === 'function' ? question.options(ctx) : question.options).filter(
    (o) => !o.when || o.when(ctx),
  );

/** Whether an option is the right answer now. */
export const isCorrect = <W, E extends EngineEvent>(option: Option<W, E>, ctx: Ctx<W, E>) =>
  typeof option.correct === 'function' ? option.correct(ctx) : option.correct === true;

/** The question waiting for an answer, and whether its options are already offered. */
export function pendingQuestion<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
):
  | {
      question: Question<W, E>;
      /** Its options now (a question may build them from the moment). */
      options: Option<W, E>[];
      open: boolean;
      tried: string[];
      /** Its `ask` was already sent (an `askWhenOpen` or `askWhen` question waits for it). */
      asked: boolean;
      /** What the reply area says while the gate is closed, now (undefined: the default). */
      disabledText: string | undefined;
    }
  | undefined {
  const question = currentMission(chapter, state)?.questions?.[state.question];
  if (!question) return undefined;
  const ctx = context(state, world);
  const open = question.gate ? question.gate(ctx) : true;
  const asked = !waitsToAsk(question) || (state.asked ?? []).includes(question.id);
  const disabled = question.disabledText;
  return {
    question,
    options: optionsOf(question, ctx),
    open,
    tried: state.attempts[question.id] ?? [],
    asked,
    disabledText: typeof disabled === 'function' ? disabled(ctx) : disabled,
  };
}

/** Hints shown so far for the current mission. */
/** Map layers revealed so far in the current act: closed missions, and the act once it closes. */
export function revealed<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): Set<string> {
  const act = currentAct(chapter, state);
  const layers = new Set<string>();
  for (const m of missionsOf(act)) {
    if (state.completed.includes(m.id)) for (const l of m.mapReveal ?? []) layers.add(l);
  }
  for (const l of act.mapStart ?? []) layers.add(l);
  if (state.actDone || state.finished) for (const l of act.mapReveal ?? []) layers.add(l);
  return layers;
}

/** Manual entries an act can unlock: its own, its missions' and its reactions'. */
export function actManual<W, E extends EngineEvent>(act: Act<W, E>): string[] {
  const ids = [...(act.manual ?? [])];
  for (const r of act.reactions ?? []) ids.push(...(r.unlocks ?? []));
  for (const m of missionsOf(act)) {
    ids.push(...(m.manualOnOpen ?? []), ...(m.manual ?? []));
    for (const r of m.reactions ?? []) ids.push(...(r.unlocks ?? []));
  }
  return [...new Set(ids)];
}

export function shownHints<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  /** The world now, for hints that depend on it (default: the act's snapshot). */
  world: W = state.initial,
): string[] {
  const mission = currentMission(chapter, state);
  if (!mission) return [];
  const ctx = context(state, world);
  return mission.hints
    .slice(0, state.hints[mission.id] ?? 0)
    .map((h: Hint<W, E>) => (typeof h === 'function' ? h(ctx) : h))
    .filter((text) => text !== '');
}

/** There is another hint to ask for: a stage with a shorter ladder gives '' past its last one. */
export function moreHints<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W = state.initial,
): boolean {
  const next = currentMission(chapter, state)?.hints[
    state.hints[currentMission(chapter, state)?.id ?? ''] ?? 0
  ];
  return (typeof next === 'function' ? next(context(state, world)) : (next ?? '')) !== '';
}

// --- Transitions -------------------------------------------------------------------------------

function say<W, E extends EngineEvent>(
  state: EngineState<W, E>,
  messages: ChatMessage[],
): EngineState<W, E> {
  if (messages.length === 0) return state;
  let seq = state.seq;
  const entries: Entry[] = messages.map((m) => ({
    kind: 'message',
    seq: ++seq,
    from: m.from,
    text: m.text,
    ...(m.to ? { to: m.to } : {}),
    ...(m.attachment ? { attachment: m.attachment } : {}),
  }));
  return { ...state, seq, transcript: [...state.transcript, ...entries] };
}

/** The lines of a `Say`, for this moment. */
function lines<W, E extends EngineEvent>(
  what: Say<W, E>,
  state: EngineState<W, E>,
  world: W,
  event?: E,
): ChatMessage[] {
  return typeof what === 'function' ? what(context(state, world), event) : what;
}

/** World effects, in order, in the transcript: the caller applies them when it gets there. */
function recordEffects<W, E extends EngineEvent>(
  state: EngineState<W, E>,
  effects: readonly string[] = [],
): EngineState<W, E> {
  let next = state;
  for (const effect of effects) {
    const seq = next.seq + 1;
    next = { ...next, seq, transcript: [...next.transcript, { kind: 'effect', seq, effect }] };
  }
  return next;
}

function mark<W, E extends EngineEvent>(
  state: EngineState<W, E>,
  marker:
    { kind: 'mission.completed'; missionId: string } | { kind: 'act.completed'; actId: string },
): EngineState<W, E> {
  const seq = state.seq + 1;
  return { ...state, seq, transcript: [...state.transcript, { ...marker, seq }] };
}

function unlock<W, E extends EngineEvent>(
  state: EngineState<W, E>,
  ids: readonly string[] = [],
): EngineState<W, E> {
  const fresh = ids.filter((id) => !state.manual.includes(id));
  return fresh.length === 0 ? state : { ...state, manual: [...state.manual, ...fresh] };
}

/** What a question says when it is asked now: its `asking`, or its `ask`. */
const askLines = <W, E extends EngineEvent>(
  question: Question<W, E>,
  state: EngineState<W, E>,
  world: W,
): ChatMessage[] => (question.asking ? question.asking(context(state, world)) : question.ask);

/** Sends a question's `ask` when it comes up, unless it waits for its gate or its moment. */
function sayAsk<W, E extends EngineEvent>(
  state: EngineState<W, E>,
  question: Question<W, E> | undefined,
  world: W,
): EngineState<W, E> {
  return question && !waitsToAsk(question) ? say(state, askLines(question, state, world)) : state;
}

/** Moves past the current questions that are moot now (`skip`); they are never asked. */
function skipMoot<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  const question = currentMission(chapter, state)?.questions?.[state.question];
  if (!question?.skip?.(context(state, world))) return state;
  return enterQuestion(chapter, { ...state, question: state.question + 1 }, world);
}

/**
 * The mission moves to the question at `state.question`: moot ones are passed over, and the
 * first that is not is asked (unless it waits for its gate).
 */
function enterQuestion<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  let next = state;
  for (;;) {
    const question = currentMission(chapter, next)?.questions?.[next.question];
    if (!question?.skip?.(context(next, world))) return sayAsk(next, question, world);
    next = { ...next, question: next.question + 1 };
  }
}

/** A question that waits to be asked (`askWhenOpen`, `askWhen`) is asked once its moment comes. */
function askOpened<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  const question = currentMission(chapter, state)?.questions?.[state.question];
  const when = question && waitsToAsk(question);
  if (!question || !when) return state;
  const asked = state.asked ?? [];
  if (asked.includes(question.id) || !when(context(state, world))) return state;
  const next = { ...state, asked: [...asked, question.id] };
  return say(next, askLines(question, next, world));
}

/** The conversation a line belongs to: its channel, or the speaker's chat with the user. */
const conversationOf = (m: { from: string; to?: string }) => m.to ?? m.from;

/**
 * Lines after a question, in its conversation, that bury it: from this many on, the question is
 * asked again when its gate opens. With fewer it is still in view, and repeating it reads as a
 * duplicate (Uri's playtest, 2026-12-15: one reaction in between, and the question came twice).
 */
export const REASK_AFTER = 3;

/**
 * A question asked while its gate was closed is asked again when the gate opens, if at least
 * `REASK_AFTER` lines came after it in its conversation: the options appear under it, not under
 * the last reactions (Uri's playtest, 2026-12-14). Only its last line, the question itself, is
 * repeated.
 */
function reaskOpened<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  const question = currentMission(chapter, state)?.questions?.[state.question];
  if (!question?.gate) return state;
  const waits = waitsToAsk(question);
  if (waits && !(state.asked ?? []).includes(question.id)) return state;
  const gated = state.gated ?? [];
  const open = question.gate(context(state, world));
  if (!open)
    return gated.includes(question.id) ? state : { ...state, gated: [...gated, question.id] };
  if (!gated.includes(question.id)) return state;
  const next = { ...state, gated: gated.filter((id) => id !== question.id) };
  const last = lines(question.ask, next, world).at(-1);
  if (!last) return next;
  const where = conversationOf(last);
  const conversation = next.transcript.filter(
    (e): e is Extract<Entry, { kind: 'message' }> =>
      e.kind === 'message' && conversationOf(e) === where,
  );
  // Said alone, or at the end of a longer line (`Question.asking`).
  const asked = conversation.findLastIndex(
    (e) => e.text === last.text || e.text.endsWith(last.text),
  );
  const after = asked === -1 ? REASK_AFTER : conversation.length - 1 - asked;
  return after < REASK_AFTER ? next : say(next, [last]);
}

/** Opens the current mission: sends the trigger and the first question. */
function openMission<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  const mission = currentMission(chapter, state);
  if (!mission) return state;
  let opened: EngineState<W, E> = {
    ...state,
    question: 0,
    missionStart: state.events.length,
    missionId: mission.id,
    starts: { ...state.starts, [mission.id]: state.events.length },
  };
  opened = recordEffects(opened, mission.effects);
  opened = unlock(say(opened, lines(mission.trigger, opened, world)), mission.manualOnOpen);
  return hintStageNow(chapter, sayAsk(opened, mission.questions?.[0], world), world);
}

/**
 * Starts an act from its snapshot. `initial` keeps the world the previous act left (an act that
 * flows from the previous one, on the same morning), and with it what the user already did: its
 * events come before the act's own.
 */
export function startAct<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  index: number,
  initial?: W,
): EngineState<W, E> {
  const act = chapter.acts[index];
  if (!act) return { ...state, finished: true };
  const started: EngineState<W, E> = {
    ...state,
    act: index,
    mission: 0,
    question: 0,
    actDone: false,
    initial: initial ?? act.initialState(),
    events: initial === undefined ? [] : state.events,
    missionStart: 0,
    answers: {},
    attempts: {},
    fired: [],
    holding: {},
    asked: [],
    starts: {},
  };
  return openMission(
    chapter,
    say(unlock(started, act.manual), act.transition),
    initial ?? started.initial,
  );
}

export function createEngine<W, E extends EngineEvent>(chapter: Chapter<W, E>): EngineState<W, E> {
  const empty: EngineState<W, E> = {
    act: 0,
    mission: 0,
    question: 0,
    actDone: false,
    finished: false,
    initial: undefined as W,
    events: [],
    missionStart: 0,
    answers: {},
    attempts: {},
    fired: [],
    holding: {},
    asked: [],
    hints: {},
    completed: [],
    manual: [],
    transcript: [],
    seq: 0,
  };
  return startAct(chapter, empty, 0);
}

/** The steps of a mission at this moment. */
export const stepsOf = <W, E extends EngineEvent>(mission: Mission<W, E>, ctx: Ctx<W, E>) =>
  (mission.steps ?? []).filter(({ when }) => !when || when(ctx));

function isComplete<W, E extends EngineEvent>(
  mission: Mission<W, E>,
  state: EngineState<W, E>,
  world: W,
): boolean {
  const ctx = context(state, world);
  const questionsDone = state.question >= (mission.questions?.length ?? 0);
  const stepsDone = stepsOf(mission, ctx).every((s) => s.optional === true || s.done(ctx));
  const stateDone = mission.complete ? mission.complete(ctx) : true;
  return questionsDone && stepsDone && stateDone;
}

/** A mission whose hints go by stage starts its ladder over when the stage changes. */
function hintStageNow<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  const mission = currentMission(chapter, state);
  if (!mission?.hintStage) return state;
  const stage = mission.hintStage(context(state, world));
  const stages = state.hintStages ?? {};
  const before = stages[mission.id];
  if (before === stage) return state;
  const recorded = { ...state, hintStages: { ...stages, [mission.id]: stage } };
  // First seen (the mission just opened, or an old save): nothing to start over.
  if (before === undefined) return recorded;
  const hints = Object.fromEntries(Object.entries(state.hints).filter(([k]) => k !== mission.id));
  return { ...state, hints, hintStages: { ...stages, [mission.id]: stage } };
}

/** Closes every mission that is complete, and the act if it was the last one. */
function settle<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  let next = state;
  for (;;) {
    next = reaskOpened(chapter, askOpened(chapter, skipMoot(chapter, next, world), world), world);
    next = hintStageNow(chapter, next, world);
    const mission = currentMission(chapter, next);
    if (!mission || !isComplete(mission, next, world)) return next;
    next = unlock(say(next, lines(mission.closing, next, world)), mission.manual);
    next = mark(next, { kind: 'mission.completed', missionId: mission.id });
    next = { ...next, completed: [...next.completed, mission.id], mission: next.mission + 1 };
    const act = currentAct(chapter, next);
    if (next.mission >= missionsOf(act).length) {
      next = say(next, lines(act.closing, next, world));
      next = mark(next, { kind: 'act.completed', actId: act.id });
      const last = next.act >= chapter.acts.length - 1;
      if (act.flowsIntoNext && !last) {
        next = startAct(chapter, next, next.act + 1, world);
        continue;
      }
      const done = { ...next, actDone: true, finished: last };
      delete done.missionId;
      return done;
    }
    next = openMission(chapter, next, world);
  }
}

/**
 * New events and the current world, after a command or a clock tick: reactions answer,
 * then completed missions close.
 */
export function observe<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
  events: readonly E[],
): EngineState<W, E> {
  if (state.actDone) return state;
  let next = state;
  for (const event of events) {
    next = { ...next, events: [...next.events, event] };
    for (const reaction of reactionsNow(chapter, next)) {
      if (!reaction.when) continue;
      const key = firedKey(chapter, next, reaction);
      if (key === null || !reaction.when(event, context(next, world))) continue;
      next = fire(next, world, reaction, key, event);
    }
  }
  next = checkStates(chapter, next, world);
  return settle(chapter, next, world);
}

/** The act's reactions and the current mission's, in that order. */
function reactionsNow<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): Reaction<W, E>[] {
  return [
    ...(currentAct(chapter, state).reactions ?? []),
    ...(currentMission(chapter, state)?.reactions ?? []),
  ];
}

/** The key a reaction fires under, or null if it already fired and may not fire again. */
function firedKey<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  reaction: Reaction<W, E>,
): string | null {
  const once = reaction.once ?? 'act';
  const mission = currentMission(chapter, state);
  const key = once === 'mission' ? `${mission?.id ?? ''}:${reaction.id}` : reaction.id;
  return once !== false && state.fired.includes(key) ? null : key;
}

function fire<W, E extends EngineEvent>(
  state: EngineState<W, E>,
  world: W,
  reaction: Reaction<W, E>,
  key: string,
  event?: E,
): EngineState<W, E> {
  const fired = state.fired.includes(key) ? state.fired : [...state.fired, key];
  const next = recordEffects({ ...state, fired }, reaction.effects);
  return unlock(say(next, lines(reaction.say, next, world, event)), reaction.unlocks);
}

const without = (map: Record<string, number>, ...keys: string[]): Record<string, number> =>
  Object.fromEntries(Object.entries(map).filter(([k]) => !keys.includes(k)));

/**
 * State reactions (`holds`): those whose condition holds fire, at once or once it has held for
 * `for` ms of the chapter's clock in a row.
 */
function checkStates<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  let next = state;
  const now = chapter.clock?.(world) ?? 0;
  for (const reaction of reactionsNow(chapter, next)) {
    if (!reaction.holds) continue;
    const key = firedKey(chapter, next, reaction);
    if (key === null) continue;
    let holding = next.holding ?? {};
    const held = Object.keys(holding).filter((k) => k === key || k.startsWith(`${key}@`));
    const ctx = context(next, world);
    if (!reaction.holds(ctx)) {
      if (held.length) next = { ...next, holding: without(holding, ...held) };
      continue;
    }
    // Its timer: one per value of `since`, so a new value starts it over.
    const timer = reaction.since ? `${key}@${reaction.since(ctx)}` : key;
    holding = without(holding, ...held.filter((k) => k !== timer));
    const wait = reaction.for ?? 0;
    if (wait > 0) {
      const since = holding[timer];
      if (since === undefined) {
        next = { ...next, holding: { ...holding, [timer]: now } };
        continue;
      }
      if (now - since < wait) continue;
    }
    if (held.length) next = { ...next, holding: without(holding, timer) };
    next = fire(next, world, reaction, key);
  }
  return next;
}

/** The user picks an option of the pending question. Ignored if it is not offered. */
export function answer<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
  questionId: string,
  optionId: string,
): EngineState<W, E> {
  const pending = pendingQuestion(chapter, state, world);
  if (!pending?.open || !pending.asked || pending.question.id !== questionId) return state;
  const option: Option<W, E> | undefined = pending.options.find((o) => o.id === optionId);
  if (!option) return state;
  const correct = isCorrect(option, context(state, world));

  const seq = state.seq + 1;
  let next: EngineState<W, E> = {
    ...state,
    seq,
    transcript: [
      ...state.transcript,
      {
        kind: 'answer',
        seq,
        questionId,
        optionId,
        text: option.text,
        // The answer goes where the question was asked: a channel, or the asker's chat.
        ...(pending.question.ask[0]
          ? { to: pending.question.ask[0].to ?? pending.question.ask[0].from }
          : {}),
      },
    ],
  };
  if (correct) next = recordEffects(next, option.effects);
  next = say(next, lines(option.reply, next, world));
  if (!correct) {
    const tried = next.attempts[questionId] ?? [];
    return {
      ...next,
      attempts: { ...next.attempts, [questionId]: [...tried, optionId] },
    };
  }

  next = {
    ...next,
    answers: { ...next.answers, [questionId]: optionId },
    question: next.question + 1,
  };
  next = enterQuestion(chapter, next, world);
  // An answer can make a state reaction hold (a request that waits for it).
  next = checkStates(chapter, next, world);
  return settle(chapter, next, world);
}

/** "Pedir ayuda": shows the next hint of the current mission. */
export function requestHint<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): EngineState<W, E> {
  const mission = currentMission(chapter, state);
  if (!mission) return state;
  const level = state.hints[mission.id] ?? 0;
  if (level >= mission.hints.length) return state;
  return { ...state, hints: { ...state.hints, [mission.id]: level + 1 } };
}

/** A guard of the act or the mission that stops this line, if any. Does not change the state. */
export function guard<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
  line: string,
): Guard<W, E> | null {
  if (state.actDone) return null;
  // The mission's guards first: they are more specific than the act's.
  const guards = [
    ...(currentMission(chapter, state)?.guards ?? []),
    ...(currentAct(chapter, state).guards ?? []),
  ];
  const ctx = context(state, world);
  const stops = guards.find((g) => g.matches(line, ctx));
  return stops?.saying ? { ...stops, say: stops.saying(line, ctx) } : (stops ?? null);
}

/** Records the guard's message in the chat (the caller did not run the line). */
export function blocked<W, E extends EngineEvent>(
  state: EngineState<W, E>,
  messages: ChatMessage[],
): EngineState<W, E> {
  return say(state, messages);
}

/** After an act closes: starts the next one. */
export function nextAct<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): EngineState<W, E> {
  if (!state.actDone) return state;
  return startAct(chapter, state, state.act + 1);
}

/**
 * What was said before the act began: its messages are said again. The recap of an act that was
 * jumped to stays, because nobody says it twice.
 */
function beforeAct<W, E extends EngineEvent>(
  act: Act<W, E>,
  transcript: EngineState<W, E>['transcript'],
): EngineState<W, E>['transcript'] {
  let start = transcript.findLastIndex((e) => e.kind === 'act.completed' && e.actId !== act.id) + 1;
  for (const { text } of act.recap ?? []) {
    const entry = transcript[start];
    if (entry?.kind !== 'message' || entry.text !== text) break;
    start += 1;
  }
  return transcript.slice(0, start);
}

/** "Reiniciar acto": back to the act's snapshot; the act's missions are played again. */
export function restartAct<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): EngineState<W, E> {
  const act = currentAct(chapter, state);
  const ids = new Set(missionsOf(act).map((m) => m.id));
  return startAct(
    chapter,
    {
      ...state,
      completed: state.completed.filter((id) => !ids.has(id)),
      finished: false,
      transcript: beforeAct(act, state.transcript),
    },
    state.act,
  );
}
