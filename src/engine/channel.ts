/**
 * Routing a mission's chat to a channel: when characters talk with each other in front of the user
 * (a team's group conversation), every line of the mission is said there instead of in each
 * speaker's chat with the user. Questions asked there are answered there. A line that already
 * names its channel (another one) stays there.
 */
import type {
  ChatMessage,
  Ctx,
  EngineEvent,
  Mission,
  Option,
  Question,
  Reaction,
  Say,
} from './types';

/** A line said in `to`, unless it already names where it is said. */
const line =
  (to: string) =>
  (m: ChatMessage): ChatMessage => ({ to, ...m });

/** The same lines, said in `to` (a line that names its own place keeps it). */
export function sayIn<W, E extends EngineEvent>(to: string, what: Say<W, E>): Say<W, E> {
  return Array.isArray(what) ? what.map(line(to)) : (ctx, event) => what(ctx, event).map(line(to));
}

const optionIn = <W, E extends EngineEvent>(to: string, o: Option<W, E>): Option<W, E> => ({
  ...o,
  reply: sayIn(to, o.reply),
});

const questionIn = <W, E extends EngineEvent>(to: string, q: Question<W, E>): Question<W, E> => {
  const options = q.options;
  const asking = q.asking;
  return {
    ...q,
    ask: q.ask.map(line(to)),
    ...(asking ? { asking: (ctx: Ctx<W, E>) => asking(ctx).map(line(to)) } : {}),
    options: Array.isArray(options)
      ? options.map((o) => optionIn(to, o))
      : (ctx) => options(ctx).map((o) => optionIn(to, o)),
  };
};

const reactionIn = <W, E extends EngineEvent>(to: string, r: Reaction<W, E>): Reaction<W, E> => ({
  ...r,
  say: sayIn(to, r.say),
});

/** The mission with its trigger, questions, reactions and closing said in channel `to`. */
export function inChannel<W, E extends EngineEvent>(to: string, m: Mission<W, E>): Mission<W, E> {
  return {
    ...m,
    trigger: sayIn(to, m.trigger),
    closing: sayIn(to, m.closing),
    ...(m.questions ? { questions: m.questions.map((q) => questionIn(to, q)) } : {}),
    ...(m.reactions ? { reactions: m.reactions.map((r) => reactionIn(to, r)) } : {}),
  };
}
