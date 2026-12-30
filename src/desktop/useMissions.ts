import { useCallback, useEffect, useRef, useState } from 'react';
import {
  answer as answerQuestion,
  blocked,
  createEngine,
  guard,
  loadProgress,
  nextAct,
  observe,
  requestHint,
  restartAct,
  restoreEngine,
  saveProgress,
  type Chapter,
  type EngineEvent,
  type EngineState,
  type Entry,
  type ProgressStorage,
} from '../engine';
import { useMeasuredCourse } from './metrics/useMeasuredCourse';

export interface MissionsOptions<W> {
  /** The world right now (the server's). */
  world: () => W;
  /** Simulated time, saved so the clock does not go back after a refresh. */
  now: () => number;
  /** null: progress is not saved (tests). */
  storage: ProgressStorage | null;
}

/** Where the saved progress resumes, for the desktop to rebuild the server. */
export interface Resume {
  act: number;
  replay: string[];
  now: number;
}

function initial<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  storage: ProgressStorage | null,
): { state: EngineState<W, E>; resume?: Resume; notice?: string } {
  if (!storage) return { state: createEngine(chapter) };
  const loaded = loadProgress<E>(storage, chapter.slug);
  if (loaded.status === 'ok') {
    const state = restoreEngine(chapter, loaded.progress.engine);
    if (state) {
      return {
        state,
        resume: { act: state.act, replay: loaded.progress.replay, now: loaded.progress.now },
      };
    }
  }
  const notice =
    loaded.status === 'reset' || loaded.status === 'ok'
      ? 'Tu progreso guardado era de una versión anterior de la simulación y se reinició.'
      : undefined;
  return { state: createEngine(chapter), ...(notice ? { notice } : {}) };
}

/**
 * The mission engine on the desktop: the engine's state, what the terminals and the clock
 * report, the user's answers and hints, and the progress in localStorage.
 */
export function useMissions<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  options: MissionsOptions<W>,
) {
  const [boot] = useState(() => initial(chapter, options.storage));
  const [state, setState] = useState(boot.state);
  const measureRestart = useMeasuredCourse(chapter, state, !boot.resume);
  const opts = useRef(options);
  useEffect(() => {
    opts.current = options;
  });
  // Lines of the act, to rebuild the world after a refresh.
  const replay = useRef<string[]>(boot.resume?.replay ?? []);

  useEffect(() => {
    const { storage, now } = opts.current;
    if (storage) saveProgress(storage, chapter.slug, state, replay.current, now());
  }, [chapter, state]);

  const report = useCallback(
    (events: readonly E[]) => {
      setState((s) => observe(chapter, s, opts.current.world(), events));
    },
    [chapter],
  );

  /** A line the user ran (for the replay). */
  const recordLine = useCallback((line: string) => {
    replay.current = [...replay.current, line];
  }, []);

  const answer = useCallback(
    (questionId: string, optionId: string) =>
      setState((s) => answerQuestion(chapter, s, opts.current.world(), questionId, optionId)),
    [chapter],
  );

  const hint = useCallback(() => setState((s) => requestHint(chapter, s)), [chapter]);

  // The latest state, for checks that must answer at once (a guard, before the line runs).
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  /**
   * Checks the guards. If one stops the line, its message goes to the chat and the result is
   * what the terminal prints instead (null: the line runs).
   */
  const stop = useCallback(
    (line: string): string | null => {
      const stopped = guard(chapter, latest.current, opts.current.world(), line);
      if (!stopped) return null;
      setState((s) => blocked(s, stopped.say));
      return stopped.notice ?? '';
    },
    [chapter],
  );

  const restart = useCallback(() => {
    replay.current = [];
    measureRestart();
    setState((s) => restartAct(chapter, s));
  }, [chapter, measureRestart]);

  const next = useCallback(() => {
    replay.current = [];
    setState((s) => nextAct(chapter, s));
  }, [chapter]);

  return {
    state,
    resume: boot.resume,
    notice: boot.notice,
    report,
    recordLine,
    answer,
    hint,
    stop,
    restart,
    next,
  };
}

export type Missions<W, E extends EngineEvent> = ReturnType<typeof useMissions<W, E>>;

export interface PlayedMessage {
  seq: number;
  /** Person id, or `me` for the user's answers. */
  from: string;
  /**
   * For the user's answers: who they answer (the person whose conversation it goes to). For a
   * character's line: the channel it was said in, if not their chat with the user.
   */
  to?: string;
  text: string;
  time: string;
  /** See `ChatMessage.attachment`. */
  attachment?: string;
}

/** How long a character "types" a message (script: about 1 s plus 30 ms per character, up to 3 s). */
export const typingTime = (text: string) => Math.min(1_000 + text.length * 30, 3_000);

/** The very first message arrives this long after the desktop starts (script: +4 s). */
export const FIRST_MESSAGE_MS = 4_000;
const PAUSE_MS = 700;

/** The pause between two missions of a course that has one. */
export interface Rest {
  ms: number;
  /** The player has that message in front, or had it. */
  isRead: (message: Extract<Entry, { kind: 'message' }>) => boolean;
  /** It is over: the next request is about to be written. */
  onEnd: () => void;
}
/** Time to read a character of a closing: about 220 words a minute. */
const READ_MS = 45;
const MAX_REST_MS = 20_000;
/** Whoever does not open the chat still gets the next request. */
const UNREAD_MS = 120_000;

/** The last messages of what was said, up to where a mission closed. */
const lastSaid = (said: readonly Entry[]): Extract<Entry, { kind: 'message' }>[] =>
  said
    .slice(said.findLastIndex(({ kind }) => kind === 'mission.completed') + 1)
    .flatMap((entry) => (entry.kind === 'message' ? [entry] : []))
    .slice(-2);

/**
 * Plays the transcript like a real chat: each character message waits a moment, shows
 * "escribiendo…" and arrives. The user's answers appear at once. Until the chat is opened for
 * the first time only the first message arrives (it is what brings the user to the chat).
 * Entries of saved progress (`startAt`) appear at once.
 */
export function useChatPlayback(
  transcript: Entry[],
  options: {
    chatOpened: boolean;
    /** Entries before this index are already shown (saved progress). */
    startAt: number;
    time: () => string;
    /** When an earlier entry arrived (saved times), if known. */
    timeOf?: (seq: number) => string | undefined;
    onDeliver: (message: PlayedMessage) => void;
    /** Between a mission that closes and the first message of the next one. Missing: none. */
    rest?: Rest | undefined;
  },
) {
  const [played, setPlayed] = useState<PlayedMessage[]>(() =>
    toMessages(transcript.slice(0, options.startAt), options.time(), options.timeOf),
  );
  // Who is typing, and where (a channel, or their chat with the user).
  const [typing, setTyping] = useState<{ from: string; to?: string } | null>(null);
  const [cursor, setCursor] = useState(options.startAt);
  const onDeliver = useRef(options.onDeliver);
  useEffect(() => {
    onDeliver.current = options.onDeliver;
  });
  const time = useRef(options.time);
  useEffect(() => {
    time.current = options.time;
  });

  // A restarted act: what it had said is gone, and it is said again.
  const [seen, setSeen] = useState(transcript);
  if (transcript !== seen) {
    setSeen(transcript);
    const there = new Set(transcript.map(({ seq }) => seq));
    if (played.some(({ seq }) => !there.has(seq))) {
      const last = played.findLast(({ seq }) => there.has(seq))?.seq;
      setPlayed(played.filter(({ seq }) => there.has(seq)));
      setCursor(last === undefined ? 0 : transcript.findIndex(({ seq }) => seq === last) + 1);
    }
  }

  const entry = transcript[cursor];
  const { rest } = options;
  // The last thing said before the mission that is about to begin, and how much it was.
  const said = transcript.slice(0, cursor);
  const closed = said.findLastIndex(({ kind }) => kind === 'mission.completed');
  const isRequest =
    rest !== undefined &&
    entry?.kind === 'message' &&
    closed >= 0 &&
    // The last words of an act go with its last mission.
    transcript.slice(cursor).find(({ kind }) => kind !== 'message' && kind !== 'answer')?.kind !==
      'act.completed' &&
    said.slice(closed + 1).every(({ kind }) => kind === 'effect' || kind === 'act.completed');
  const closing = isRequest ? lastSaid(said.slice(0, closed)) : [];
  const last = closing.at(-1);
  const isWaiting = isRequest && last !== undefined && !rest.isRead(last);
  const restMs = !isRequest
    ? PAUSE_MS
    : isWaiting
      ? UNREAD_MS
      : Math.min(
          MAX_REST_MS,
          Math.max(rest.ms, closing.map(({ text }) => text).join('').length * READ_MS),
        );
  const onRest = useRef(rest);
  useEffect(() => {
    onRest.current = rest;
  });
  const messagesSoFar = played.filter((m) => m.from !== 'me').length;
  const blockedUntilOpened = !options.chatOpened && messagesSoFar >= 1;

  useEffect(() => {
    if (!entry) return;
    if (entry.kind !== 'message') {
      // Answers show at once; markers are not chat messages.
      const timer = setTimeout(() => {
        if (entry.kind === 'answer') {
          const message: PlayedMessage = {
            seq: entry.seq,
            from: 'me',
            text: entry.text,
            time: time.current(),
            ...(entry.to ? { to: entry.to } : {}),
          };
          setPlayed((p) => [...p, message]);
        }
        setCursor((c) => c + 1);
      }, 0);
      return () => clearTimeout(timer);
    }
    if (blockedUntilOpened) return;
    const typeFor = typingTime(entry.text);
    const pause =
      messagesSoFar === 0
        ? Math.max(PAUSE_MS, FIRST_MESSAGE_MS - typeFor)
        : Math.max(PAUSE_MS, restMs - (isRequest ? typeFor : 0));
    const typingTimer = setTimeout(() => {
      if (isRequest) onRest.current?.onEnd();
      setTyping({ from: entry.from, ...(entry.to ? { to: entry.to } : {}) });
    }, pause);
    const sendTimer = setTimeout(() => {
      const message: PlayedMessage = {
        seq: entry.seq,
        from: entry.from,
        text: entry.text,
        time: time.current(),
        ...(entry.to ? { to: entry.to } : {}),
        ...(entry.attachment ? { attachment: entry.attachment } : {}),
      };
      setTyping(null);
      setPlayed((p) => [...p, message]);
      setCursor((c) => c + 1);
      onDeliver.current(message);
    }, pause + typeFor);
    return () => {
      clearTimeout(typingTimer);
      clearTimeout(sendTimer);
    };
  }, [entry, blockedUntilOpened, messagesSoFar, isRequest, restMs]);

  /** Everything in the transcript has been shown. */
  const caughtUp = cursor >= transcript.length;
  /** A mission closed, and the first message of the next one has not arrived. */
  return { played, typing, caughtUp, isResting: isRequest };
}

function toMessages(
  transcript: Entry[],
  now: string,
  timeOf?: (seq: number) => string | undefined,
): PlayedMessage[] {
  return transcript.flatMap((e): PlayedMessage[] => {
    const time = timeOf?.(e.seq) ?? now;
    return e.kind === 'message'
      ? [
          {
            seq: e.seq,
            from: e.from,
            text: e.text,
            time,
            ...(e.to ? { to: e.to } : {}),
            ...(e.attachment ? { attachment: e.attachment } : {}),
          },
        ]
      : e.kind === 'answer'
        ? [{ seq: e.seq, from: 'me', text: e.text, time, ...(e.to ? { to: e.to } : {}) }]
        : [];
  });
}
