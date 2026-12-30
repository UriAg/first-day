/**
 * The company chat as Charla shows it: which conversation each message belongs to, what is
 * unread, and the list of conversations. Pure functions over the messages already played.
 */
import type { Company, Person } from '../companies';
import type { Chapter, EngineEvent, EngineState } from '../engine';
import type { ChatConversation, ChatQuestion } from './apps/Chat';
import { dayLabel, parseStamp } from './clock';
import type { PlayedMessage } from './useMissions';

/** Who the user talks with: the company's people and channels, and whose chat is there first. */
export interface Team {
  company: Company;
  /** Person id: their chat is open from the start, and takes answers saved without an asker. */
  lead: string;
}

type Routed = { from: string; to?: string };

export const peopleOf = (team: Team): Person[] => Object.values(team.company.people);
const channelsOf = (team: Team) => Object.values(team.company.channels);
const leadOf = (team: Team) => peopleOf(team).find((p) => p.id === team.lead);

/** A person's name (the lead's, for an id the company does not know). */
export const nameOf = (team: Team, id: string): string =>
  (peopleOf(team).find((p) => p.id === id) ?? leadOf(team))?.name ?? id;

/**
 * The conversation a message belongs to: the channel it was said in, else its author's chat with
 * the user, or, for an answer, the asker's.
 */
export const conversationOf = (team: Team, m: Routed): string =>
  m.to ?? (m.from === 'me' ? team.lead : m.from);

/** What a notification of a message says it is from: "Caro · Tickets" in a channel. */
export function senderOf(team: Team, m: Routed): string {
  const name = nameOf(team, m.from);
  if (!m.to) return name;
  return `${name} · ${channelsOf(team).find((c) => c.id === m.to)?.name ?? m.to}`;
}

/** Per conversation, the seq of its latest message from someone else. */
export function latestSeqs(
  team: Team,
  played: readonly Pick<PlayedMessage, 'from' | 'to' | 'seq'>[],
): Record<string, number> {
  const latest: Record<string, number> = {};
  for (const m of played) {
    if (m.from === 'me') continue;
    const c = conversationOf(team, m);
    latest[c] = Math.max(latest[c] ?? -1, m.seq);
  }
  return latest;
}

/** Unread messages by conversation; `inFront` is the one on screen, which has none. */
export function unreadCounts(
  team: Team,
  played: readonly PlayedMessage[],
  lastRead: Readonly<Record<string, number>>,
  inFront: string | null,
): Record<string, number> {
  const unread = Object.fromEntries(
    [...peopleOf(team), ...channelsOf(team)].map((c) => [c.id, 0] as [string, number]),
  );
  for (const m of played) {
    const id = conversationOf(team, m);
    const count = unread[id];
    if (count === undefined || m.from === 'me' || id === inFront) continue;
    if (m.seq > (lastRead[id] ?? -1)) unread[id] = count + 1;
  }
  return unread;
}

const actDays = new Map<string, string>();
/** An act's first day: for messages of saves from before each message kept its day. */
function actDay<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  index: number,
): string | undefined {
  const key = `${chapter.slug}:${index}`;
  const known = actDays.get(key);
  if (known) return known;
  const act = chapter.acts[index];
  const start = act && chapter.clock?.(act.initialState());
  if (start === undefined) return undefined;
  const day = new Date(start).toISOString().slice(0, 10);
  actDays.set(key, day);
  return day;
}

/** Charla's list: one per person who wrote (and the lead's), and each channel in use. */
export function conversationsOf<W, E extends EngineEvent>(
  team: Team,
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  chat: { played: readonly PlayedMessage[]; typing: Routed | null },
  unread: Readonly<Record<string, number>>,
  today: Date,
  /** The question to answer, and the conversation it was asked in. */
  asked: { in: string; question: ChatQuestion } | undefined,
): ChatConversation[] {
  const messagesOf = (id: string) =>
    chat.played
      .filter((m) => conversationOf(team, m) === id)
      .map((m) => {
        const { day, time } = parseStamp(m.time);
        const date =
          day ??
          // Counted back from the current act: a jump to an act starts with no earlier ones.
          actDay(
            chapter,
            state.act -
              state.transcript.filter((e) => e.kind === 'act.completed' && e.seq > m.seq).length,
          );
        return {
          author: m.from === 'me' ? team.company.user : nameOf(team, m.from),
          time,
          text: m.text,
          ...(m.attachment ? { attachment: m.attachment } : {}),
          ...(date ? { day: dayLabel(date, today) } : {}),
        };
      });
  const typingIn = chat.typing ? conversationOf(team, chat.typing) : undefined;
  const common = (id: string) => ({
    messages: messagesOf(id),
    typing: typingIn === id,
    unread: unread[id] ?? 0,
    question: asked?.in === id ? asked.question : undefined,
  });
  // A person's conversation appears when they first write to the user; the lead's is there from
  // the start.
  const people = peopleOf(team)
    .filter(
      (p) =>
        p.id === team.lead ||
        chat.played.some((m) => m.from !== 'me' && conversationOf(team, m) === p.id),
    )
    .map((person): ChatConversation => ({
      id: person.id,
      name: person.name,
      subtitle: person.title,
      initials: person.initials,
      color: person.color,
      presence: 'available',
      ...common(person.id),
    }));
  const channels = channelsOf(team)
    .map((c): ChatConversation => ({
      id: c.id,
      name: c.name,
      subtitle: c.subtitle,
      initials: c.initials,
      color: c.color,
      channel: true,
      ...(typingIn === c.id && chat.typing ? { typingName: nameOf(team, chat.typing.from) } : {}),
      ...common(c.id),
    }))
    // A channel appears with its first message, like a person's conversation (D195).
    .filter((c) => c.messages.length || c.typing || c.question);
  // The one with the latest message first, as chat apps sort them (an empty one goes last).
  const last = (id: string) =>
    chat.played.findLast((m) => conversationOf(team, m) === id)?.seq ?? -1;
  return [...people, ...channels].sort((a, b) => last(b.id) - last(a.id));
}
