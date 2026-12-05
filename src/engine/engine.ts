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
  Ctx,
  EngineEvent,
  Guard,
  Mission,
  Option,
  Question,
} from './types';

export type Entry =
  | { kind: 'message'; seq: number; from: string; text: string }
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
  | { kind: 'act.completed'; seq: number; actId: string };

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
  /** Correct answers of the act: question id → option id. */
  answers: Record<string, string>;
  /** Wrong options already tried, per question. */
  attempts: Record<string, string[]>;
  /** Reactions that already fired in the act. */
  fired: string[];
  /** `askWhenOpen` questions already asked in the act. */
  asked: string[];
  /** Hint level shown per mission (0 = none). */
  hints: Record<string, number>;
  /** Missions closed, in every act. */
  completed: string[];
  /** Manual entries unlocked, in every act. */
  manual: string[];
  transcript: Entry[];
  seq: number;
}

/** Missions of an act in play order, challenge last. */
export const missionsOf = <W, E extends EngineEvent>(act: Act<W, E>): Mission<W, E>[] =>
  act.challenge ? [...act.missions, act.challenge] : act.missions;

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
  };
}

/** The question waiting for an answer, and whether its options are already offered. */
export function pendingQuestion<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): { question: Question<W, E>; open: boolean; tried: string[] } | undefined {
  const question = currentMission(chapter, state)?.questions?.[state.question];
  if (!question) return undefined;
  const open = question.gate ? question.gate(context(state, world)) : true;
  return { question, open, tried: state.attempts[question.id] ?? [] };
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
  if (state.actDone || state.finished) for (const l of act.mapReveal ?? []) layers.add(l);
  return layers;
}

/** Manual entries an act can unlock: its own, its missions' and its reactions'. */
export function actManual<W, E extends EngineEvent>(act: Act<W, E>): string[] {
  const ids = [...(act.manual ?? [])];
  for (const r of act.reactions ?? []) ids.push(...(r.unlocks ?? []));
  for (const m of missionsOf(act)) {
    ids.push(...(m.manual ?? []));
    for (const r of m.reactions ?? []) ids.push(...(r.unlocks ?? []));
  }
  return [...new Set(ids)];
}

export function shownHints<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): string[] {
  const mission = currentMission(chapter, state);
  if (!mission) return [];
  return mission.hints.slice(0, state.hints[mission.id] ?? 0);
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
  }));
  return { ...state, seq, transcript: [...state.transcript, ...entries] };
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

/** Sends a question's `ask` when it comes up, unless it waits for its gate. */
function sayAsk<W, E extends EngineEvent>(
  state: EngineState<W, E>,
  question: Question<W, E> | undefined,
): EngineState<W, E> {
  return question && !question.askWhenOpen ? say(state, question.ask) : state;
}

/** An `askWhenOpen` question whose gate just opened is asked now. */
function askOpened<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  const pending = pendingQuestion(chapter, state, world);
  if (!pending?.open || !pending.question.askWhenOpen) return state;
  const { id, ask } = pending.question;
  const asked = state.asked ?? [];
  if (asked.includes(id)) return state;
  return say({ ...state, asked: [...asked, id] }, ask);
}

/** Opens the current mission: sends the trigger and the first question. */
function openMission<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): EngineState<W, E> {
  const mission = currentMission(chapter, state);
  if (!mission) return state;
  const opened = say({ ...state, question: 0, missionStart: state.events.length }, mission.trigger);
  return sayAsk(opened, mission.questions?.[0]);
}

/**
 * Starts an act from its snapshot. `initial` keeps the world the previous act left (an act that
 * flows from the previous one, on the same morning).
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
    events: [],
    missionStart: 0,
    answers: {},
    attempts: {},
    fired: [],
    asked: [],
  };
  return openMission(chapter, say(unlock(started, act.manual), act.transition));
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
    asked: [],
    hints: {},
    completed: [],
    manual: [],
    transcript: [],
    seq: 0,
  };
  return startAct(chapter, empty, 0);
}

function isComplete<W, E extends EngineEvent>(
  mission: Mission<W, E>,
  state: EngineState<W, E>,
  world: W,
): boolean {
  const ctx = context(state, world);
  const questionsDone = state.question >= (mission.questions?.length ?? 0);
  const stepsDone = (mission.steps ?? []).every((s) => s.done(ctx));
  const stateDone = mission.complete ? mission.complete(ctx) : true;
  return questionsDone && stepsDone && stateDone;
}

/** Closes every mission that is complete, and the act if it was the last one. */
function settle<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  world: W,
): EngineState<W, E> {
  let next = state;
  for (;;) {
    next = askOpened(chapter, next, world);
    const mission = currentMission(chapter, next);
    if (!mission || !isComplete(mission, next, world)) return next;
    next = unlock(say(next, mission.closing), mission.manual);
    next = mark(next, { kind: 'mission.completed', missionId: mission.id });
    next = { ...next, completed: [...next.completed, mission.id], mission: next.mission + 1 };
    const act = currentAct(chapter, next);
    if (next.mission >= missionsOf(act).length) {
      next = say(next, act.closing);
      next = mark(next, { kind: 'act.completed', actId: act.id });
      const last = next.act >= chapter.acts.length - 1;
      if (act.flowsIntoNext && !last) {
        next = startAct(chapter, next, next.act + 1, world);
        continue;
      }
      return { ...next, actDone: true, finished: last };
    }
    next = openMission(chapter, next);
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
    const mission = currentMission(chapter, next);
    const reactions = [
      ...(currentAct(chapter, next).reactions ?? []),
      ...(mission?.reactions ?? []),
    ];
    for (const reaction of reactions) {
      const once = reaction.once ?? 'act';
      const key = once === 'mission' ? `${mission?.id ?? ''}:${reaction.id}` : reaction.id;
      if (once !== false && next.fired.includes(key)) continue;
      if (!reaction.when(event, context(next, world))) continue;
      next = say({ ...next, fired: [...next.fired, key] }, reaction.say);
      next = unlock(next, reaction.unlocks);
    }
  }
  return settle(chapter, next, world);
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
  if (!pending?.open || pending.question.id !== questionId) return state;
  const option: Option | undefined = pending.question.options.find((o) => o.id === optionId);
  if (!option) return state;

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
        ...(pending.question.ask[0] ? { to: pending.question.ask[0].from } : {}),
      },
    ],
  };
  next = say(next, option.reply);
  if (!option.correct) {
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
  next = sayAsk(next, currentMission(chapter, next)?.questions?.[next.question]);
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
  const guards = [
    ...(currentAct(chapter, state).guards ?? []),
    ...(currentMission(chapter, state)?.guards ?? []),
  ];
  const ctx = context(state, world);
  return guards.find((g) => g.matches(line, ctx)) ?? null;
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

/** "Reiniciar acto": back to the act's snapshot; the act's missions are played again. */
export function restartAct<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): EngineState<W, E> {
  const act = currentAct(chapter, state);
  const ids = new Set(missionsOf(act).map((m) => m.id));
  return startAct(
    chapter,
    { ...state, completed: state.completed.filter((id) => !ids.has(id)), finished: false },
    state.act,
  );
}
