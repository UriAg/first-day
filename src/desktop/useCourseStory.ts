/**
 * The part of a course's desktop that is the same in every course: the chat and its
 * notifications, Primer Día (mission, hints, Manual, act card) and going from act to act. A
 * desktop calls `useMissions`, builds its own world and apps, and passes them here; what comes
 * back are the props of `Chat`, `Guide` and `Desktop`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Company } from '../companies';
import {
  actManual,
  actParts,
  context,
  currentAct,
  currentMission,
  goalOf,
  missionsOf,
  moreHints,
  pendingQuestion,
  shownHints,
  stepsOf,
  type Act,
  type Chapter,
  type EngineEvent,
} from '../engine';
import type { ChatProps } from './apps/Chat';
import type { ActCard, GuideProps, ManualEntry, TabId } from './apps/Guide';
import { plainText } from './apps/markdownText';
import {
  loadChatReads,
  loadChatTimes,
  saveChatReads,
  saveChatTimes,
  type ChatTimes,
} from './chatTimes';
import { formatStamp, formatTime } from './clock';
import {
  conversationOf,
  conversationsOf,
  latestSeqs,
  senderOf,
  unreadCounts,
  type Team,
} from './conversations';
import { ChatIcon, GuideIcon } from './icons';
import { clearJump, jumpedTo } from './jumpToAct';
import { useNow, useSimClock } from './simClock';
import { markNoticeSeen, noticeSeen } from './storage';
import type { AppDefinition, DesktopNotification } from './types';
import { useChatPlayback, type Missions, type PlayedMessage } from './useMissions';

/** What the story itself reports to the missions, whatever the course. */
export type StoryEvent = { type: 'chat.caughtUp' } | { type: 'guide.tab'; tab: TabId };

/** Charla and Primer Día on the desktop; the course adds what they render. */
export const CHAT_APP = {
  id: 'charla',
  name: 'Charla',
  icon: ChatIcon,
  defaultSize: { width: 720, height: 520 },
  onDesktop: true,
  pinned: true,
} satisfies Omit<AppDefinition, 'render'>;
export const GUIDE_APP = {
  id: 'primer-dia',
  name: 'Primer Día',
  icon: GuideIcon,
  defaultSize: { width: 760, height: 560 },
  onDesktop: true,
  pinned: true,
} satisfies Omit<AppDefinition, 'render'>;

const NOTICE_MS = 1_000;
const HIGHLIGHT_MS = 3_000;

export interface CourseStoryOptions<W, E extends EngineEvent> {
  chapter: Chapter<W, E | StoryEvent>;
  missions: Missions<W, E | StoryEvent>;
  company: Company;
  /** Person id: whose chat is open from the start (`Team.lead`). */
  lead: string;
  /** The world as it is now, as the engine sees it. */
  world: W;
  /**
   * Takes the course's world to the start of an act: a new one, or the current one restarted.
   * World effects up to `effectSeq` belong to what came before. It may be called while rendering.
   */
  resetWorld: (act: Act<W, E | StoryEvent>, effectSeq: number) => void;
  /** An entry of the Manual, as it reads with those unlocked. `act`: its act in the chapter. */
  manualEntry: (
    id: string,
    unlocked?: readonly string[],
  ) => (ManualEntry & { act: number }) | undefined;
  /** Which app each step of the first checklist points at. */
  stepApps: Readonly<Record<string, string>>;
  /** Primer Día's notice a second after the course's very first login. */
  welcome: string;
  /** The card when the last act closes. */
  end: { line: string; catalog: string; playground: string };
  /**
   * Between a mission that closes and the first message of the next one: the closing has to be
   * read, and then this passes. Until then the guide says so in the place of the next mission.
   */
  rest?: { ms: number; title: string; goal: string; onEnd?: () => void };
  /** In the Playground there are no missions: its Manual, and its notice on entering. */
  playground?: { manual: readonly string[]; welcome: string } | undefined;
  onPlayground?: (() => void) | undefined;
  onLogout: () => void;
  /** See `SessionStart`. */
  restartOnOpen: boolean;
  fromOtherTab: boolean;
}

export interface CourseStory {
  /** A mission closed, and what comes next has not arrived. */
  isResting: boolean;
  /** For `<Desktop>`, with the course's `apps`. */
  desktop: {
    company: string;
    badges: Record<string, number | string>;
    highlight: string | null;
    notifications: DesktopNotification[];
    onDismissNotification: (id: string) => void;
    onFocusChange: (appId: string | null) => void;
    onVisibleChange: (appIds: string[]) => void;
    onLogout: () => void;
  };
  /** For `<Chat>`: the course adds its wording and what a link opens. */
  chat: Omit<ChatProps, 'placeholder' | 'waitingText' | 'onOpenLink'>;
  /** For `<Guide>`: the course adds its wording, and its map or Playground if it has them. */
  guide: Omit<GuideProps, 'hintLevels' | 'restartConfirm' | 'map' | 'playground'>;
}

export function useCourseStory<W, E extends EngineEvent>({
  chapter,
  missions,
  company,
  lead,
  world,
  resetWorld,
  manualEntry,
  stepApps,
  welcome,
  end,
  rest,
  playground,
  onPlayground,
  onLogout,
  restartOnOpen,
  fromOtherTab,
}: CourseStoryOptions<W, E>): CourseStory {
  const clock = useSimClock();
  const { slug } = chapter;
  const { state, resume, report: reportEvents, answer, hint, restart, next } = missions;
  const playing = !playground;
  const report = useCallback(
    (event: StoryEvent) => {
      if (playing) reportEvents([event]);
    },
    [playing, reportEvents],
  );
  const team = useMemo<Team>(() => ({ company, lead }), [company, lead]);
  const act = currentAct(chapter, state);

  // --- From act to act ------------------------------------------------------------------------

  // Coming back with the act complete: the catalog's button already said "Empezar el Acto N".
  const comeBack = useRef(state.actDone && !state.finished && playing && !fromOtherTab);
  useEffect(() => {
    if (comeBack.current) next();
    comeBack.current = false;
  }, [next]);

  // Jumped to this act from the catalog: it opens like a new act, not like a resumed one.
  const [jumped] = useState(() => (playing && resume ? jumpedTo(slug) : null));
  useEffect(() => {
    if (jumped !== null) clearJump(slug);
  }, [jumped, slug]);
  const resumed = resume !== undefined && jumped === null;

  const [notifications, setNotifications] = useState<DesktopNotification[]>(() => {
    const to = jumped === null ? undefined : chapter.acts[jumped];
    if (!to) return [];
    const body = to.assumes ? `${to.title}. ${to.assumes.replaceAll('`', '')}` : to.title;
    return [{ id: `act-${to.id}`, appId: GUIDE_APP.id, title: GUIDE_APP.name, body }];
  });
  const notify = useCallback(
    (notification: DesktopNotification) => setNotifications((prev) => [...prev, notification]),
    [setNotifications],
  );
  const guideNotice = (id: string, body: string, onOpen?: () => void): DesktopNotification => ({
    id,
    appId: GUIDE_APP.id,
    title: GUIDE_APP.name,
    body,
    ...(onOpen ? { onOpen } : {}),
  });

  // Another act: its own world (unless the previous act flows into it, keeping the world), and
  // Primer Día tells the jump ("Al día siguiente").
  const [shownAct, setShownAct] = useState(state.act);
  if (shownAct !== state.act && playing) {
    setShownAct(state.act);
    const previous = chapter.acts[shownAct];
    if (state.act > shownAct && !previous?.flowsIntoNext) {
      // Effects after the last act's close belong to this one.
      const closed = state.transcript.findLast((e) => e.kind === 'act.completed');
      resetWorld(act, closed?.seq ?? 0);
      if (act.intro) notify(guideNotice(`act-${act.id}`, `${act.intro} · ${act.title}`));
    }
  }

  /** "Reiniciar acto": the missions and the world go back to the act's start. */
  const restartAct = useCallback(() => {
    restart();
    resetWorld(currentAct(chapter, state), state.seq);
  }, [chapter, restart, resetWorld, state]);
  const restartPending = useRef(restartOnOpen);
  useEffect(() => {
    if (restartPending.current) restartAct();
    restartPending.current = false;
  }, [restartAct]);

  // Primer Día's first notice, a second after logging in: on a fresh start, or on entering the
  // Playground (where its strips and buttons are).
  const firstNotice = playground?.welcome ?? (resume ? undefined : welcome);
  useEffect(() => {
    if (firstNotice === undefined) return;
    const timer = setTimeout(
      () =>
        notify({
          id: playing ? 'primeros-pasos' : 'playground',
          appId: GUIDE_APP.id,
          title: GUIDE_APP.name,
          body: firstNotice,
        }),
      NOTICE_MS,
    );
    return () => clearTimeout(timer);
  }, [firstNotice, playing, notify]);

  // --- Chat -------------------------------------------------------------------------------------

  const focusedRef = useRef<string | null>(null);
  const [focusedApp, setFocusedApp] = useState<string | null>(null);
  const [chatOpened, setChatOpened] = useState(resumed);
  // The conversation Charla shows: a message is read only when it lands in front of the user.
  const [activeChat, setActiveChatState] = useState(lead);
  const activeChatRef = useRef(lead);
  const setActiveChat = useCallback((id: string) => {
    activeChatRef.current = id;
    setActiveChatState(id);
  }, []);

  const chatTimes = useRef<ChatTimes | null>(null);
  chatTimes.current ??= loadChatTimes(slug);
  // A message notifies unless its conversation is the one in front (Caro writing while the user
  // reads Lucía's chat still notifies). Opening the notification shows its conversation.
  const onDeliver = useCallback(
    (message: PlayedMessage) => {
      if (message.from === 'me') return;
      const conversation = conversationOf(team, message);
      if (focusedRef.current === CHAT_APP.id && activeChatRef.current === conversation) return;
      notify({
        id: `msg-${message.seq}`,
        appId: CHAT_APP.id,
        title: senderOf(team, message),
        body: plainText(message.text),
        onOpen: () => setActiveChat(conversation),
      });
    },
    [team, notify, setActiveChat],
  );
  // What had not arrived when the page was closed arrives now, with its notification.
  const [startAt] = useState(() => {
    if (!resumed) return 0;
    const times = loadChatTimes(slug);
    const last = state.transcript.findLastIndex(({ seq }) => times[seq] !== undefined);
    return last < 0 ? state.transcript.length : last + 1;
  });
  // Per conversation, the last message read (its seq); with nothing kept, a resumed course starts
  // all read.
  const [lastRead, setLastRead] = useState(
    () =>
      (resumed ? loadChatReads(slug) : null) ??
      latestSeqs(
        team,
        state.transcript.slice(0, startAt).flatMap((e) => (e.kind === 'message' ? [e] : [])),
      ),
  );
  useEffect(() => saveChatReads(slug, lastRead), [slug, lastRead]);
  const { played, typing, caughtUp, isResting } = useChatPlayback(state.transcript, {
    chatOpened,
    startAt,
    time: () => formatStamp(new Date(clock.now())),
    // A message of a save that did not keep its time shows the resume time, but no day: its
    // separator falls back to its act's first day.
    timeOf: (seq) => chatTimes.current?.[seq] ?? formatTime(new Date(clock.now())),
    onDeliver,
    rest: rest && {
      ms: rest.ms,
      isRead: (message) => (lastRead[conversationOf(team, message)] ?? -1) >= message.seq,
      onEnd: () => rest.onEnd?.(),
    },
  });
  // Each message keeps the time it arrived (those of a save from before the times were kept get
  // the resume time once).
  useEffect(() => {
    const saved = chatTimes.current ?? {};
    const missing = played.filter((m) => saved[m.seq] === undefined);
    if (missing.length === 0) return;
    const times = { ...saved, ...Object.fromEntries(missing.map((m) => [m.seq, m.time])) };
    chatTimes.current = times;
    saveChatTimes(slug, times);
  }, [played, slug]);

  const lastReadRef = useRef(lastRead);
  const playedRef = useRef(played);
  useEffect(() => {
    playedRef.current = played;
    lastReadRef.current = lastRead;
  }, [played, lastRead]);

  // Charla on screen (in focus or beside another window): what lands in the conversation it
  // shows is read, as in a real chat app.
  const [chatOnScreen, setChatOnScreen] = useState(false);
  const onVisibleChange = useCallback(
    (appIds: string[]) => setChatOnScreen(appIds.includes(CHAT_APP.id)),
    [],
  );
  const chatInFront = focusedApp === CHAT_APP.id || chatOnScreen;
  const latestInFront = chatInFront ? latestSeqs(team, played)[activeChat] : undefined;
  if (latestInFront !== undefined && (lastRead[activeChat] ?? -1) < latestInFront)
    setLastRead({ ...lastRead, [activeChat]: latestInFront });
  const unreadBy = useMemo(
    () => unreadCounts(team, played, lastRead, chatInFront ? activeChat : null),
    [team, chatInFront, activeChat, played, lastRead],
  );
  const unread = Object.values(unreadBy).reduce((n, count) => n + count, 0);

  // Charla in front with every message delivered: the chat was read ("Primeros pasos", item 1).
  useEffect(() => {
    if (chatInFront && caughtUp && played.length > 0) report({ type: 'chat.caughtUp' });
  }, [chatInFront, caughtUp, played.length, report]);

  const onFocusChange = useCallback(
    (appId: string | null) => {
      const previous = focusedRef.current;
      focusedRef.current = appId;
      setFocusedApp(appId);
      if (appId !== CHAT_APP.id || previous === CHAT_APP.id) return;
      setChatOpened(true);
      // Opening Charla shows whoever wrote last, if that conversation has something new.
      const last = playedRef.current.findLast((m) => m.from !== 'me');
      if (last) {
        const conversation = conversationOf(team, last);
        if (last.seq > (lastReadRef.current[conversation] ?? -1)) setActiveChat(conversation);
      }
      setNotifications((prev) => prev.filter((n) => n.appId !== CHAT_APP.id));
    },
    [team, setActiveChat, setNotifications],
  );

  const pending = playing ? pendingQuestion(chapter, state, world) : undefined;
  const today = useNow(60_000);
  const conversations = useMemo(() => {
    const ask = pending?.question.ask[0];
    // The options show once the question was asked (the chat caught up) and the gate holds.
    const asked =
      pending?.asked && caughtUp
        ? {
            // Where the question waits: the conversation its first line was said in.
            in: ask ? conversationOf(team, ask) : lead,
            question: {
              options: pending.options.map((o) => ({ id: o.id, text: o.text })),
              open: pending.open,
              tried: pending.tried,
              disabledText: pending.disabledText,
              onAnswer: (optionId: string) => answer(pending.question.id, optionId),
            },
          }
        : undefined;
    return conversationsOf(team, chapter, state, { played, typing }, unreadBy, today, asked);
  }, [team, lead, chapter, state, played, typing, caughtUp, unreadBy, pending, answer, today]);

  // --- Primer Día ---------------------------------------------------------------------------------

  const mission = playing ? currentMission(chapter, state) : undefined;
  const ctx = context(state, world);
  const isBetween = isResting && rest !== undefined;
  const listed = mission && !isBetween ? stepsOf(mission, ctx) : [];
  const steps =
    listed.length > 0
      ? listed.map((s) => ({ id: s.id, label: s.label, done: s.done(ctx) }))
      : undefined;

  // New Manual entries since the user last looked at the Manual.
  const unlocked = state.manual.length;
  const [seenManual, setSeenManual] = useState(unlocked);
  const guideBadge = steps
    ? `${steps.filter((s) => s.done).length}/${steps.length}`
    : Math.max(0, unlocked - seenManual);
  const onTab = useCallback(
    (tab: TabId) => {
      if (tab === 'manual') setSeenManual(unlocked);
      report({ type: 'guide.tab', tab });
    },
    [report, unlocked, setSeenManual],
  );

  // A new Manual entry: a notice outside the story, which opens the Manual.
  const [focus, setFocus] = useState<{ tab: TabId; seq: number }>();
  const [knownManual, setKnownManual] = useState(unlocked);
  if (unlocked !== knownManual) {
    const added = state.manual.slice(knownManual);
    setKnownManual(unlocked);
    if (added.length > 0 && knownManual > 0) {
      const titles = added.map((id) => manualEntry(id)?.title ?? id).join(', ');
      notify(
        guideNotice(`manual-${unlocked}`, `Nueva entrada en el Manual: ${titles}`, () =>
          setFocus((f) => ({ tab: 'manual', seq: (f?.seq ?? 0) + 1 })),
        ),
      );
    }
  }

  const [highlight, setHighlight] = useState<string | null>(null);
  const onStepClick = useCallback(
    (stepId: string) => {
      const app = stepApps[stepId];
      if (!app) return;
      setHighlight(app);
      setTimeout(() => setHighlight((h) => (h === app ? null : h)), HIGHLIGHT_MS);
    },
    [stepApps],
  );

  const actCard = useMemo((): ActCard | undefined => {
    if (!state.actDone && !state.finished) return undefined;
    const { short: number, name } = actParts(act.title);
    const following = chapter.acts[state.act + 1];
    return {
      title: name ? `${number} completo · ${name}` : `${number} completo`,
      // Only this act's lessons: an act also opens the earlier acts' entries at its start.
      learned: actManual(act).flatMap((id) => {
        const entry = state.manual.includes(id) ? manualEntry(id, state.manual) : undefined;
        return entry && entry.act === state.act ? [entry] : [];
      }),
      next: following
        ? { label: following.title, onNext: next }
        : { label: end.catalog, onNext: onLogout, end: true },
      ...(state.finished ? { line: end.line } : {}),
      ...(state.finished && onPlayground
        ? { extra: { label: end.playground, onClick: onPlayground } }
        : {}),
    };
  }, [act, chapter, state, manualEntry, next, end, onPlayground, onLogout]);

  const manual = playground?.manual ?? state.manual;
  return {
    isResting: isBetween,
    desktop: {
      company: company.name,
      badges: { [CHAT_APP.id]: unread, [GUIDE_APP.id]: guideBadge },
      highlight,
      notifications,
      onDismissNotification: (id) => setNotifications((prev) => prev.filter((n) => n.id !== id)),
      onFocusChange,
      onVisibleChange,
      onLogout,
    },
    chat: {
      me: company.user,
      conversations,
      activeId: activeChat,
      onSelect: setActiveChat,
      onward:
        actCard?.next.onNext && !actCard.next.end && caughtUp
          ? {
              label: `${actCard.title.split(' · ')[0]}. Empezar el ${actCard.next.label}`,
              onClick: actCard.next.onNext,
            }
          : undefined,
    },
    guide: {
      chapter: chapter.title,
      company: company.name,
      stage: playing ? act.title : 'Playground',
      premise: mission && missionsOf(act)[0]?.id === mission.id ? act.premise : undefined,
      mission: isBetween
        ? { id: '', title: rest.title, goal: rest.goal }
        : mission && {
            id: mission.id,
            title: mission.title,
            tour: mission.type === 'tour',
            goal: goalOf(chapter, state, world) ?? '',
            ...(steps ? { steps } : {}),
          },
      hints: isBetween ? [] : shownHints(chapter, state, world),
      moreHints: !isBetween && moreHints(chapter, state, world),
      onHint: hint,
      manual: manual.flatMap((id) => {
        const entry = manualEntry(id, manual);
        const group = entry && chapter.acts[entry.act]?.title;
        return entry ? [{ ...entry, ...(group ? { group } : {}) }] : [];
      }),
      // New: not opened yet, from any act (jumping to an act marks the earlier ones as seen).
      // The Playground has no new ones.
      isNew: (id) => playing && !noticeSeen(`manual:${id}`),
      onOpenEntry: (id) => markNoticeSeen(`manual:${id}`),
      onRestartAct: restartAct,
      onStepClick,
      onTab,
      focus,
      actCard,
    },
  };
}
