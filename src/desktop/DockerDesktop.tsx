import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LUMEN } from '../companies';
import {
  NEXT_ACT_SOON,
  CHAPTER_END,
  isLastAct,
  WIKI_PAGES,
  browseServer,
  dockerChapter,
  isServerUrl,
  newerPlayground,
  playgroundAt,
  playgroundMilestone,
  type PlaygroundMilestone,
  wikiEditsFor,
  wikiSource,
  lumenMap,
  manualEntry,
  storeProduct,
  type LumenEvent,
} from '../chapters/docker';
import { lumenBuildHooks } from '../chapters/docker/apps/build';
import { QUERY_TIMEOUT, lumenBehaviors, stagingBehaviors } from '../chapters/docker/apps/lumen';
import {
  hostKey,
  lumenView,
  type HostKey,
  type LumenServers,
} from '../chapters/docker/acts/servers';
import { eventsOn, hostsReached } from '../chapters/docker/map6';
import { applyStagingEffect, isStagingEffect, stagingFor } from '../chapters/docker/world/act6';
import { prodSudoer } from '../chapters/docker/world/act8';
import { baseDirs, baseFiles, baseMeta, serverFiles } from '../chapters/docker/world/files';
import { applyEffect, applyWorldEffect } from '../chapters/docker/world/effects';
import { createFS, type VirtualFS } from '../simulators/shell';
import { clearJump, jumpedTo } from './jumpToAct';
import { measureUnsupported } from './metrics/unsupported';
import {
  forgetServer,
  loadPlayground,
  loadServer,
  PLAYGROUND_SLUG,
  saveServer,
  stagingSlugOf,
} from './serverState';
import {
  lastLoginOf,
  NOTEBOOK_ADDRESS,
  NOTEBOOK_HOST,
  PROD_01,
  notebookDirs,
  notebookFiles,
  notebookFilesWithStaging,
  notebookMeta,
} from '../chapters/docker/world/notebook';
import {
  actManual,
  context,
  currentAct,
  currentMission,
  goalOf,
  missionsOf,
  pendingQuestion,
  revealed,
  moreHints,
  shownHints,
  type Entry,
} from '../engine';
import { SystemMap } from '../visualizations';
import type { DockerWorld } from '../simulators/docker';
import {
  loadChatTimes,
  loadEffectTimes,
  saveChatTimes,
  saveEffectTimes,
  type ChatTimes,
  type EffectTimes,
} from './chatTimes';
import { dayLabel, formatStamp, formatTime, parseStamp } from './clock';
import { Browser, type Site } from './apps/Browser';
import { Chat, type ChatConversation } from './apps/Chat';
import { Guide, type ActCard, type TabId } from './apps/Guide';
import {
  Store,
  type CheckoutResult,
  type Product,
  type ProductResult,
  type StorePage,
} from './apps/Store';
import { ServerPage } from './apps/ServerPage';
import { serverPageTitle, type ServerPageView } from './apps/serverPageView';
import { Wiki } from './apps/Wiki';
import { normalizeUrl } from './apps/url';
import { Desktop } from './Desktop';
import { DockerServer } from './dockerServer';
import { BrowserIcon, ChatIcon, GuideIcon, TerminalIcon } from './icons';
import { useNow, useSimClock } from './simClock';
import { markNoticeSeen, noticeSeen, storage } from './storage';
import { Terminal } from './terminal/Terminal';
import type { AppContext, AppDefinition, DesktopNotification } from './types';
import { useChatPlayback, useMissions, type PlayedMessage } from './useMissions';
import { useShellSession, withServers, type OtherServer } from './useShellSession';
import { plainText } from './apps/markdownText';
import type { Workstation, WorkstationEvent } from '../simulators/ssh';

/*
 * The Docker chapter desktop: the notebook Lumen gives the user. What the characters say and
 * when missions close comes from the mission engine (src/engine) and the chapter's content
 * (src/chapters/docker), derived from chapters/docker/script.md.
 */

// A real terminal shows nothing on opening; this line only says it is a simulation.
const BANNER = 'Entorno simulado de Primer Día. Escribí `help` para ver los comandos disponibles.';

const SESSION = {
  local: { host: NOTEBOOK_HOST, files: notebookFiles, dirs: notebookDirs, meta: notebookMeta },
  remote: { host: 'prod-01', files: baseFiles, dirs: baseDirs, meta: baseMeta },
  ssh: { server: PROD_01, address: NOTEBOOK_ADDRESS },
};

const CHAT_ID = 'charla';
const BROWSER_ID = 'navegador';
const GUIDE_ID = 'primer-dia';
const LUCIA = LUMEN.people.lucia;
const PEOPLE = Object.values(LUMEN.people);
// The group conversations: «Tickets» (Support, everyone) and «Devs» (D195, D196).
const CHANNELS = [LUMEN.channels.tickets, LUMEN.channels.team];
const channelName = (id: string) => CHANNELS.find((c) => c.id === id)?.name ?? id;
const personOf = (id: string) => PEOPLE.find((p) => p.id === id) ?? LUCIA;
/**
 * The conversation a message belongs to: the channel it was said in, else its author's chat with
 * the user, or, for an answer, the asker's.
 */
const conversationOf = (m: { from: string; to?: string }) =>
  m.to ?? (m.from === 'me' ? LUCIA.id : m.from);
const actDays = new Map<number, string>();
/** An act's first day: for messages of saves from before each message kept its day. */
function actDay(index: number): string | undefined {
  const known = actDays.get(index);
  if (known) return known;
  const act = dockerChapter.acts[index];
  if (!act) return undefined;
  const day = new Date(act.initialState().now).toISOString().slice(0, 10);
  actDays.set(index, day);
  return day;
}

/** Per conversation, the seq of its latest message from someone else. */
const latestSeqs = (played: readonly PlayedMessage[]): Record<string, number> => {
  const latest: Record<string, number> = {};
  for (const m of played) {
    if (m.from === 'me') continue;
    const c = conversationOf(m);
    latest[c] = Math.max(latest[c] ?? -1, m.seq);
  }
  return latest;
};
const STORE_URL = normalizeUrl(LUMEN.sites.store);

/** recos's picks in a product's answer (Act 7's API v2.1), if it brought them. */
function recommendationsOf(body: string | undefined): { recommendations?: number[] } {
  try {
    const parsed = JSON.parse(body ?? '') as { recommendations?: unknown };
    return Array.isArray(parsed.recommendations)
      ? {
          recommendations: parsed.recommendations.filter((r): r is number => typeof r === 'number'),
        }
      : {};
  } catch {
    return {};
  }
}
const STAGING_URL = normalizeUrl(LUMEN.sites.staging);
/** The notebook's browser, as nginx logs it. */
const BROWSER_AGENT =
  'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';

/** Which app each "Primeros pasos" step points at. */
const STEP_APP: Record<string, string> = {
  chat: CHAT_ID,
  wiki: BROWSER_ID,
  help: 'terminal',
  ssh: 'terminal',
  manual: GUIDE_ID,
};

/** "dev@prod-01:~$ " → "dev@prod-01: ~", like the title of a real terminal emulator. */
const titleFromPrompt = (prompt: string) => prompt.replace(/\$ $/, '').replace(':', ': ');

/** The server's disk at the start of an act. */
function filesOf(actId: string): VirtualFS {
  const { files, dirs, meta } = serverFiles(actId);
  return createFS(files, dirs, meta);
}

/**
 * staging-01 in an act (Act 6 on), from its saved state after a reload or from the act's
 * snapshot. null: the act has no second server.
 */
function stagingServer(actId: string, slug: string, act: number, seq: number, start: number) {
  const host = stagingFor(actId);
  if (!host) return null;
  const saved = loadServer(slug, act, seq);
  const docker = saved
    ? new DockerServer(saved.world, saved.files, stagingBehaviors, saved.effectSeq, lumenBuildHooks)
    : new DockerServer(
        host.machine.world,
        host.machine.host.fs,
        stagingBehaviors,
        start,
        lumenBuildHooks,
      );
  return { host, docker };
}

/** staging-01's story effects (Caro's orders, Nico's wipe), newer than the last one applied. */
function applyStagingEffects(staging: OtherServer, transcript: readonly Entry[]): void {
  const { host, docker } = staging;
  for (const entry of transcript) {
    if (entry.kind !== 'effect' || entry.seq <= docker.effectSeq) continue;
    docker.effectSeq = entry.seq;
    if (!isStagingEffect(entry.effect)) continue;
    const machine = {
      ...host.machine,
      world: docker.world,
      host: { ...host.machine.host, fs: docker.files },
    };
    const next = applyStagingEffect(machine, entry.effect);
    docker.replaceWorld(next.world);
    docker.replaceFiles(next.host.fs);
  }
}

/** Seq of the last act close in the transcript: effects after it belong to the current act. */
function lastActStart(transcript: readonly Entry[]): number {
  let seq = 0;
  for (const entry of transcript) if (entry.kind === 'act.completed') seq = entry.seq;
  return seq;
}

/** The order number in a successful checkout's body (`{"order": 1043, …}`). */
function orderOf(body: string): { order?: number } {
  try {
    const data = JSON.parse(body) as { order?: unknown };
    return typeof data.order === 'number' ? { order: data.order } : {};
  } catch {
    return {};
  }
}

function parseProducts(body: string): Product[] | null {
  try {
    const data: unknown = JSON.parse(body);
    return Array.isArray(data) ? (data as Product[]) : null;
  } catch {
    return null;
  }
}

interface TerminalAppProps extends AppContext {
  server: DockerServer;
  onEvents: (events: WorkstationEvent[]) => void;
  onOutput: (line: string | null, chunks: { stream: 'stdout' | 'stderr'; text: string }[]) => void;
  stop: (line: string) => string | null;
  /** Ctrl+C stopped a command that held the Terminal (a `logs -f`, an `up --wait`). */
  onInterrupted: () => void;
  /** Id of the current act: the last login `ssh` shows depends on it. */
  actId: string;
  /** The other servers the notebook reaches (staging-01 from Act 6). */
  others: () => OtherServer[];
  onWorkstation: (ws: Workstation) => void;
}

const FOLLOW_NOTICE = 'docker.follow';

/**
 * Each Terminal window opens a new shell on the notebook; `ssh prod-01` reaches the server.
 * The Docker world is the server's, shared by every window.
 */
function TerminalApp({
  focused,
  setTitle,
  close,
  server,
  onEvents,
  onOutput,
  stop,
  onInterrupted,
  actId,
  others,
  onWorkstation,
}: TerminalAppProps) {
  // From Act 8 `dev` may use `sudo` on prod-01; on the notebook it is not in the sudoers file.
  const sudoer = prodSudoer(actId);
  const sudo = (s: boolean) => (sudoer === undefined ? {} : { sudoer: s });
  const session = useShellSession({
    server,
    ...SESSION,
    // From Act 6 the notebook's `~/.ssh/config` has the `staging-01` alias too.
    local: stagingFor(actId)
      ? { ...SESSION.local, files: notebookFilesWithStaging, ...sudo(false) }
      : { ...SESSION.local, ...sudo(false) },
    remote: { ...SESSION.remote, ...sudo(sudoer ?? false) },
    ssh: { ...SESSION.ssh, lastLogin: lastLoginOf(actId) },
    onEvents,
    onOutput,
    stop,
    others,
    onWorkstation,
  });
  const {
    prompt,
    run: runLine,
    busy,
    interrupt: stopStream,
    pollOutput,
    complete,
    eof,
    historyScope,
    saveEdit,
    closeEdit,
  } = session;
  // The first follow stream of the chapter gets a Primer Día strip over the window (script, M1.5).
  const [followNotice, setFollowNotice] = useState(false);
  const interrupt = useCallback(() => {
    setFollowNotice(false);
    const holding = busy();
    const result = stopStream();
    if (holding) onInterrupted();
    return result;
  }, [stopStream, busy, onInterrupted]);

  const onEof = useCallback(() => {
    const result = eof();
    if (result.close) close();
    else setTitle(titleFromPrompt(prompt()));
    return { output: result.output, close: result.close ?? false };
  }, [eof, close, setTitle, prompt]);

  const subscribe = useCallback(
    (write: (text: string, done: boolean) => void) =>
      server.subscribe(() => {
        const result = pollOutput();
        if (result.done) setFollowNotice(false);
        if (result.text || result.done) write(result.text, result.done);
      }),
    [server, pollOutput],
  );

  useEffect(() => {
    setTitle(titleFromPrompt(prompt()));
  }, [prompt, setTitle]);

  const run = useCallback(
    (line: string, columns: number) => {
      const result = runLine(line, columns);
      // An attached `compose up` is not a look: its Ctrl+C stops the services, so no invitation.
      if (busy() && !/\bup\b/.test(line) && !noticeSeen(FOLLOW_NOTICE)) {
        markNoticeSeen(FOLLOW_NOTICE);
        setFollowNotice(true);
      }
      // `exit` on the notebook ends the terminal's shell: the window closes, like a real one.
      if (result.close) close();
      else setTitle(titleFromPrompt(prompt()));
      return result;
    },
    [runLine, busy, prompt, setTitle, close],
  );

  return (
    <div className="terminal-app">
      {followNotice && (
        <div className="terminal-app__notice" role="status">
          <span className="terminal-app__brand">Primer Día</span>
          <span>
            Este comando sigue corriendo y muestra lo nuevo a medida que llega. Para cortarlo:{' '}
            <kbd>Ctrl+C</kbd>.
          </span>
          <button type="button" onClick={() => setFollowNotice(false)} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}
      <Terminal
        prompt={prompt}
        run={run}
        banner={BANNER}
        focused={focused}
        busy={busy}
        onInterrupt={interrupt}
        subscribe={subscribe}
        complete={complete}
        historyScope={historyScope}
        onEof={onEof}
        onSave={saveEdit}
        onCloseEditor={closeEdit}
      />
    </div>
  );
}

/**
 * The Docker course desktop, already logged in: messages only start running here.
 * Logging out goes back to the catalog.
 */
export function DockerDesktop({
  onLogout,
  playground = false,
  onPlayground,
  restartOnOpen = false,
  fromOtherTab = false,
}: {
  onLogout: () => void;
  /** The Playground: the same prod-01 without missions, guards or reactions (script, Act 3). */
  playground?: boolean;
  onPlayground?: () => void;
  /** The act starts over as the desktop opens (its saved server was missing). */
  restartOnOpen?: boolean;
  /** Taken from another tab, not from the catalog: an act that is complete stays at its closing. */
  fromOtherTab?: boolean;
}) {
  const clock = useSimClock();

  const missions = useMissions(dockerChapter, {
    // Read only from callbacks, after `server` exists.
    world: (): DockerWorld => engineView(),
    now: () => clock.now(),
    storage: storage(),
  });
  const { state, answer, hint, restart, next } = missions;
  // Coming back with the act complete: the catalog's button already said "Empezar el Acto N".
  const comeBack = useRef(state.actDone && !state.finished && !playground && !fromOtherTab);
  useEffect(() => {
    if (comeBack.current) next();
    comeBack.current = false;
  }, [next]);
  // In the Playground nothing reaches the engine: no missions, reactions or guards. The world
  // still changes on its own, so each tick redraws.
  const [, setPlaygroundTick] = useState(0);
  const playgroundReport = useCallback(() => setPlaygroundTick((t) => t + 1), []);
  const playgroundStop = useCallback(() => null, []);
  const report = playground ? playgroundReport : missions.report;
  const stop = playground ? playgroundStop : missions.stop;
  const serverSlug = playground ? PLAYGROUND_SLUG : dockerChapter.slug;

  // The Playground opens at the furthest milestone completed (D126); a saved one from an earlier
  // milestone is kept until the user resets it.
  const milestone = playgroundMilestone(dockerChapter, state);
  const [savedPlayground] = useState(() => (playground ? loadPlayground(PLAYGROUND_SLUG) : null));
  const [pgMilestone, setPgMilestone] = useState<PlaygroundMilestone>(
    () => (savedPlayground?.act as PlaygroundMilestone | undefined) ?? milestone,
  );
  const pg = playgroundAt(pgMilestone);

  // prod-01: one Docker world and one disk for the whole desktop, advanced by the simulated
  // clock. A reload comes back to the saved server of the act, or starts it from its snapshot.
  const [server] = useState(() => {
    if (playground) {
      const saved = savedPlayground;
      return saved
        ? new DockerServer(saved.world, saved.files, lumenBehaviors, 0, lumenBuildHooks)
        : new DockerServer(pg.initialState(), filesOf(pg.id), lumenBehaviors, 0, lumenBuildHooks);
    }
    const saved = missions.resume ? loadServer(dockerChapter.slug, state.act, state.seq) : null;
    if (saved) {
      return new DockerServer(
        saved.world,
        saved.files,
        lumenBehaviors,
        saved.effectSeq,
        lumenBuildHooks,
      );
    }
    // Without a saved server, Lucía's edits of this act are applied again (they set values, so
    // applying one twice changes nothing).
    const act = currentAct(dockerChapter, state);
    const start = lastActStart(state.transcript);
    return new DockerServer(
      act.initialState(),
      filesOf(act.id),
      lumenBehaviors,
      start,
      lumenBuildHooks,
    );
  });

  // staging-01 (Act 6 on): a second server with its own world and disk, saved apart.
  const stagingSlug = stagingSlugOf(serverSlug);
  // The Playground after Act 8 has it too (D126), saved with the Playground's milestone.
  const [staging, setStaging] = useState<OtherServer | null>(() =>
    playground
      ? stagingServer(pg.id, stagingSlug, pgMilestone, 0, 0)
      : stagingServer(
          currentAct(dockerChapter, state).id,
          stagingSlug,
          state.act,
          missions.resume ? state.seq : -1,
          lastActStart(state.transcript),
        ),
  );
  const stagingRef = useRef(staging);
  useEffect(() => {
    stagingRef.current = staging;
  }, [staging]);
  const others = useCallback(() => (stagingRef.current ? [stagingRef.current] : []), []);

  // What the engine sees: both servers and where the last Terminal used is (script, section 9).
  // Callbacks read the ref (the latest at once); rendering reads the state.
  const lastWorkstation = useRef<Workstation | null>(null);
  const [terminalWs, setTerminalWs] = useState<Workstation | null>(null);
  const onWorkstation = useCallback((ws: Workstation) => {
    lastWorkstation.current = ws;
    setTerminalWs(ws);
  }, []);
  const viewOf = useCallback(
    (ws: Workstation | null, second: OtherServer | null): DockerWorld => {
      if (ws) return lumenView(withServers(ws, server, second ? [second] : []));
      const lumen: LumenServers = {
        prod: { world: server.world, fs: server.files },
        ...(second ? { staging: { world: second.docker.world, fs: second.docker.files } } : {}),
        terminal: { cwd: '/home/dev' },
      };
      return { ...server.world, lumen } as DockerWorld;
    },
    [server],
  );
  const engineView = (): DockerWorld => viewOf(lastWorkstation.current, stagingRef.current);

  // World effects (Lucía edits `.env`): applied to the server's disk as the transcript gets them.
  useEffect(() => {
    if (playground) return;
    server.applyEffects(state.transcript, applyEffect, applyWorldEffect);
    if (staging) applyStagingEffects(staging, state.transcript);
  }, [server, staging, state.transcript, playground]);

  // When each effect happened, for the Wiki's "Última edición" (kept across reloads).
  const [effectTimes, setEffectTimes] = useState<EffectTimes>(() =>
    loadEffectTimes(dockerChapter.slug),
  );
  const missingTimes = state.transcript.filter(
    (e) => e.kind === 'effect' && effectTimes[e.seq] === undefined,
  );
  if (missingTimes.length > 0) {
    const now = server.world.now;
    setEffectTimes({
      ...effectTimes,
      ...Object.fromEntries(missingTimes.map((e) => [e.seq, now])),
    });
  }
  useEffect(() => saveEffectTimes(dockerChapter.slug, effectTimes), [effectTimes]);
  const wikiEdits = useMemo(
    () =>
      playground
        ? pg.effects.map((effect) => ({ effect, at: pg.start }))
        : // A jump starts with every earlier act's Wiki edits (D127).
          wikiEditsFor(
            dockerChapter.acts[state.act]?.id ?? '',
            state.transcript.flatMap((e) =>
              e.kind === 'effect' && effectTimes[e.seq] !== undefined
                ? [{ effect: e.effect, at: effectTimes[e.seq] ?? 0 }]
                : [],
            ),
          ),
    [state.transcript, state.act, effectTimes, playground, pg],
  );

  const save = useCallback(() => {
    const act = playground ? pgMilestone : state.act;
    saveServer(serverSlug, {
      act,
      world: server.world,
      files: server.files,
      effectSeq: server.effectSeq,
    });
    if (staging) {
      saveServer(stagingSlug, {
        act,
        world: staging.docker.world,
        files: staging.docker.files,
        effectSeq: staging.docker.effectSeq,
      });
    }
  }, [server, staging, state.act, serverSlug, stagingSlug, playground, pgMilestone]);
  // The progress is saved as soon as it changes: the server it stands on, with it.
  useEffect(() => {
    if (!playground) save();
  }, [save, state.seq, playground]);

  useEffect(() => {
    // Every server goes on with the same clock; their events reach the missions together.
    const tick = () => [...server.tick(clock.now()), ...(staging?.docker.tick(clock.now()) ?? [])];
    // An act that starts later than the previous one ended (Act 2: the next morning) moves
    // the clock to its own start; otherwise the server would wait for the clock to get there.
    clock.advanceTo(server.world.now);
    report(tick());
    let ticks = 0;
    const timer = setInterval(() => {
      // Conditions are checked on every tick too, for changes that happen on their own (with the
      // events of what happened meanwhile: an OOM kill, a restart by the policy).
      report(tick());
      if (++ticks % 5 === 0) save();
    }, 1_000);
    window.addEventListener('pagehide', save);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', save);
      save();
    };
  }, [server, staging, clock, report, save]);

  const reportOne = useCallback((event: LumenEvent) => report([event]), [report]);
  const interrupted = useCallback(() => report([{ type: 'terminal.interrupted' }]), [report]);

  // --- Windows and focus --------------------------------------------------------------------

  const [focusedApp, setFocusedApp] = useState<string | null>(null);
  const focusedRef = useRef<string | null>(null);
  // The conversation Charla shows: a message is read only when it lands in front of the user.
  const [activeChat, setActiveChatState] = useState<string>(LUCIA.id);
  const activeChatRef = useRef<string>(LUCIA.id);
  const setActiveChat = useCallback((id: string) => {
    activeChatRef.current = id;
    setActiveChatState(id);
  }, []);
  // Jumped to this act from the catalog: it opens like a new act, not like a resumed one.
  const [jumped] = useState(() =>
    playground || !missions.resume ? null : jumpedTo(dockerChapter.slug),
  );
  useEffect(() => {
    if (jumped !== null) clearJump(dockerChapter.slug);
  }, [jumped]);
  const resumed = missions.resume !== undefined && jumped === null;
  const [chatOpened, setChatOpened] = useState(resumed);
  const [notifications, setNotifications] = useState<DesktopNotification[]>(() => {
    const act = jumped === null ? undefined : dockerChapter.acts[jumped];
    if (!act) return [];
    const body = act.assumes ? `${act.title}. ${act.assumes.replaceAll('`', '')}` : act.title;
    return [{ id: `act-${act.id}`, appId: GUIDE_ID, title: 'Primer Día', body }];
  });

  // Another act: its own server (unless the previous act flows into it, keeping the world), and
  // Primer Día tells the jump ("Al día siguiente").
  const [serverAct, setServerAct] = useState(state.act);
  if (serverAct !== state.act && !playground) {
    setServerAct(state.act);
    const previous = dockerChapter.acts[serverAct];
    if (state.act > serverAct && !previous?.flowsIntoNext) {
      const act = currentAct(dockerChapter, state);
      server.reset(act.initialState(), filesOf(act.id), lastActStart(state.transcript));
      setStaging(stagingServer(act.id, stagingSlug, state.act, -1, lastActStart(state.transcript)));
      if (act.intro) {
        const body = `${act.intro} · ${act.title}`;
        setNotifications((prev) => [
          ...prev,
          { id: `act-${act.id}`, appId: GUIDE_ID, title: 'Primer Día', body },
        ]);
      }
    }
  }
  const [browserRequest, setBrowserRequest] = useState<{ url: string; seq: number }>();
  const [highlight, setHighlight] = useState<string | null>(null);

  // --- Chat ---------------------------------------------------------------------------------

  const chatTimes = useRef<ChatTimes | null>(null);
  chatTimes.current ??= loadChatTimes(dockerChapter.slug);
  // A message notifies unless its conversation is the one in front (Caro writing while the user
  // reads Lucía's chat still notifies). Opening the notification shows its conversation.
  const onDeliver = useCallback(
    (message: PlayedMessage) => {
      if (message.from === 'me') return;
      const conversation = conversationOf(message);
      if (focusedRef.current === CHAT_ID && activeChatRef.current === conversation) return;
      setNotifications((prev) => [
        ...prev,
        {
          id: `msg-${message.seq}`,
          appId: CHAT_ID,
          title: message.to
            ? `${personOf(message.from).name} · ${channelName(message.to)}`
            : personOf(message.from).name,
          body: plainText(message.text),
          onOpen: () => setActiveChat(conversation),
        },
      ]);
    },
    [setActiveChat],
  );
  const chat = useChatPlayback(state.transcript, {
    chatOpened,
    startAt: resumed ? state.transcript.length : 0,
    time: () => formatStamp(new Date(clock.now())),
    // A message of a save that did not keep its time shows the resume time, but no day: its
    // separator falls back to its act's first day.
    timeOf: (seq) => chatTimes.current?.[seq] ?? formatTime(new Date(clock.now())),
    onDeliver,
  });
  // Each message keeps the time it arrived (those of a save from before the times were kept get
  // the resume time once).
  useEffect(() => {
    const saved = chatTimes.current ?? {};
    const missing = chat.played.filter((m) => saved[m.seq] === undefined);
    if (missing.length === 0) return;
    const times = { ...saved, ...Object.fromEntries(missing.map((m) => [m.seq, m.time])) };
    chatTimes.current = times;
    saveChatTimes(dockerChapter.slug, times);
  }, [chat.played]);
  // Per conversation, the last message read (its seq); a resumed course starts all read.
  const [lastRead, setLastRead] = useState<Record<string, number>>(() => latestSeqs(chat.played));
  const lastReadRef = useRef(lastRead);
  const playedRef = useRef(chat.played);
  useEffect(() => {
    playedRef.current = chat.played;
    lastReadRef.current = lastRead;
  }, [chat.played, lastRead]);

  // Charla on screen (in focus or beside the Terminal): what lands in the conversation it shows
  // is read, as in a real chat app.
  const [chatOnScreen, setChatOnScreen] = useState(false);
  const onVisibleChange = useCallback(
    (appIds: string[]) => setChatOnScreen(appIds.includes(CHAT_ID)),
    [],
  );
  const chatInFront = focusedApp === CHAT_ID || chatOnScreen;
  // What lands in the conversation in front is read.
  const latestInFront = chatInFront ? latestSeqs(chat.played)[activeChat] : undefined;
  if (latestInFront !== undefined && (lastRead[activeChat] ?? -1) < latestInFront)
    setLastRead({ ...lastRead, [activeChat]: latestInFront });
  const unreadBy = useMemo(
    () =>
      Object.fromEntries(
        [...PEOPLE.map((p) => p.id), ...CHANNELS.map((c) => c.id)].map((id) => [
          id,
          chatInFront && activeChat === id
            ? 0
            : chat.played.filter(
                (m) => m.from !== 'me' && conversationOf(m) === id && m.seq > (lastRead[id] ?? -1),
              ).length,
        ]),
      ),
    [chatInFront, activeChat, chat.played, lastRead],
  );
  const unread = Object.values(unreadBy).reduce((n, count) => n + count, 0);

  // Charla in front with every message delivered: the chat was read ("Primeros pasos", item 1).
  useEffect(() => {
    if (chatInFront && chat.caughtUp && chat.played.length > 0)
      reportOne({ type: 'chat.caughtUp' });
  }, [chatInFront, chat.caughtUp, chat.played.length, reportOne]);

  const onFocusChange = useCallback(
    (appId: string | null) => {
      const previous = focusedRef.current;
      focusedRef.current = appId;
      setFocusedApp(appId);
      if (appId === CHAT_ID && previous !== CHAT_ID) {
        setChatOpened(true);
        // Opening Charla shows whoever wrote last, if that conversation has something new.
        const last = playedRef.current.findLast((m) => m.from !== 'me');
        if (last) {
          const conversation = conversationOf(last);
          if (last.seq > (lastReadRef.current[conversation] ?? -1)) setActiveChat(conversation);
        }
        setNotifications((prev) => prev.filter((n) => n.appId !== CHAT_ID));
      }
    },
    [setActiveChat],
  );

  // Entering the Playground, Primer Día says where its strips and buttons are.
  useEffect(() => {
    if (!playground) return;
    const timer = setTimeout(() => {
      setNotifications((prev) => [
        ...prev,
        {
          id: 'playground',
          appId: GUIDE_ID,
          title: 'Primer Día',
          body: 'Playground: el mismo prod-01, sin misiones. Ideas y «Reiniciar el servidor», en Primer Día.',
        },
      ]);
    }, 1_000);
    return () => clearTimeout(timer);
  }, [playground]);

  // The Primer Día notice, a second after logging in (only on a fresh start).
  useEffect(() => {
    if (missions.resume || playground) return;
    const timer = setTimeout(() => {
      setNotifications((prev) => [
        ...prev,
        {
          id: 'primeros-pasos',
          appId: GUIDE_ID,
          title: 'Primer Día',
          body: 'Primeros pasos: cuatro cositas para conocer tu escritorio. Las tenés en Primer Día.',
        },
      ]);
    }, 1_000);
    return () => clearTimeout(timer);
  }, [missions.resume, playground]);

  // --- Mission state for the UI --------------------------------------------------------------

  // Both servers and the Terminal, as the engine sees them (questions open on staging-01 too).
  const world = playground ? server.world : viewOf(terminalWs, staging);
  const act = currentAct(dockerChapter, state);
  /** "Reiniciar acto": the missions and both servers go back to the act's start. */
  const restartAct = useCallback(() => {
    const { id, initialState } = currentAct(dockerChapter, state);
    restart();
    server.reset(initialState(), filesOf(id), state.seq);
    setStaging(stagingServer(id, stagingSlug, state.act, -1, state.seq));
  }, [restart, server, setStaging, stagingSlug, state]);
  const restartPending = useRef(restartOnOpen);
  useEffect(() => {
    if (restartPending.current) restartAct();
    restartPending.current = false;
  }, [restartAct]);
  const mission = playground ? undefined : currentMission(dockerChapter, state);
  const ctx = context(state, world);
  const steps = mission?.steps?.map((s) => ({ id: s.id, label: s.label, done: s.done(ctx) }));
  const pending = playground ? undefined : pendingQuestion(dockerChapter, state, world);
  // The options show once Lucía has asked (the chat caught up) and the gate holds.
  const caughtUp = chat.caughtUp;
  const question = useMemo(
    () =>
      pending && pending.asked && caughtUp
        ? {
            options: pending.options.map((o) => ({ id: o.id, text: o.text })),
            open: pending.open,
            tried: pending.tried,
            disabledText: pending.disabledText,
            onAnswer: (optionId: string) => answer(pending.question.id, optionId),
          }
        : undefined,
    [pending, caughtUp, answer],
  );

  // New Manual entries since the user last looked at the Manual.
  const [seenManual, setSeenManual] = useState(() => state.manual.length);
  const newEntries = Math.max(0, state.manual.length - seenManual);
  const doneSteps = steps?.filter((s) => s.done).length ?? 0;
  const guideBadge = steps ? `${doneSteps}/${steps.length}` : newEntries;

  const manualCount = useRef(state.manual.length);
  useEffect(() => {
    manualCount.current = state.manual.length;
  }, [state.manual.length]);
  const onTab = useCallback(
    (tab: TabId) => {
      if (tab === 'manual') setSeenManual(manualCount.current);
      reportOne({ type: 'guide.tab', tab });
    },
    [reportOne, setSeenManual],
  );

  // A notice that opens a tab of Primer Día (a Manual entry, the Map).
  const [guideFocus, setGuideFocus] = useState<{ tab: TabId; seq: number }>();
  const focusGuide = useCallback(
    (tab: TabId) => setGuideFocus((f) => ({ tab, seq: (f?.seq ?? 0) + 1 })),
    [],
  );

  // A new Manual entry: a notice outside the story.
  const [knownManual, setKnownManual] = useState(state.manual.length);
  if (state.manual.length !== knownManual) {
    const added = state.manual.slice(knownManual);
    setKnownManual(state.manual.length);
    if (added.length > 0 && knownManual > 0) {
      setNotifications((prev) => [
        ...prev,
        {
          id: `manual-${state.manual.length}`,
          appId: GUIDE_ID,
          title: 'Primer Día',
          body: `Nueva entrada en el Manual: ${added.map((id) => manualEntry(id)?.title ?? id).join(', ')}`,
          onOpen: () => focusGuide('manual'),
        },
      ]);
    }
  }

  const pointAt = useCallback((stepId: string) => {
    const app = STEP_APP[stepId];
    if (!app) return;
    setHighlight(app);
    setTimeout(() => setHighlight((h) => (h === app ? null : h)), 3_000);
  }, []);

  // --- Browser --------------------------------------------------------------------------------

  const [storePage, setStorePage] = useState<StorePage>();
  const httpFromBrowser = useCallback(
    (method: string, path: string) => {
      const result = server.request(80, {
        method,
        path,
        client: { address: NOTEBOOK_ADDRESS, agent: BROWSER_AGENT },
      });
      report(result.events);
      return result.response;
    },
    [server, report],
  );

  // staging.lumen.example (Act 6 on): the same store, served by staging-01's containers.
  const [stagingPage, setStagingPage] = useState<StorePage>();
  const httpFromStaging = useCallback((method: string, path: string) => {
    const docker = stagingRef.current?.docker;
    if (!docker) return null;
    const result = docker.request(80, {
      method,
      path,
      client: { address: NOTEBOOK_ADDRESS, agent: BROWSER_AGENT },
    });
    // Its requests stay out of the engine's events: those are prod-01's (the Map's traffic,
    // the missions that read the store's logs). staging-01's logs still get the lines.
    return result.response;
  }, []);

  // The last page loaded from one of prod-01's addresses, by url (the Browser draws it).
  const [serverPage, setServerPage] = useState<{ url: string; page: ServerPageView }>();

  /** A page loads in the Browser: the store asks the server for the page and the catalog. */
  const onLoad = useCallback(
    (url: string) => {
      const normalized = normalizeUrl(url);
      if (isServerUrl(normalized)) {
        const result = browseServer(server.world, normalized, server.behaviors);
        if (result) {
          server.replaceWorld(result.world);
          setServerPage({ url: normalized, page: result.page });
          report([...result.events, result.visit]);
          return;
        }
      }
      if (normalized === STAGING_URL) {
        const html = httpFromStaging('GET', '/');
        if (!html) setStagingPage({ status: 'down' });
        else {
          const catalog = httpFromStaging('GET', '/api/products');
          const products = catalog?.status === 200 ? parseProducts(catalog.body) : null;
          setStagingPage(products ? { status: 'ok', products } : { status: 'error' });
        }
      }
      if (normalized === STORE_URL) {
        const html = httpFromBrowser('GET', '/');
        if (!html) setStorePage({ status: 'down' });
        else {
          const catalog = httpFromBrowser('GET', '/api/products');
          const products = catalog?.status === 200 ? parseProducts(catalog.body) : null;
          setStorePage(products ? { status: 'ok', products } : { status: 'error' });
        }
      }
      reportOne({ type: 'browser.visit', url: normalized });
    },
    [httpFromBrowser, httpFromStaging, reportOne, report, server],
  );

  const renderOther = useCallback(
    (url: string) => {
      if (serverPage?.url !== url) return null;
      return {
        title: serverPageTitle(serverPage.page, new URL(url).host),
        content: <ServerPage page={serverPage.page} />,
      };
    },
    [serverPage],
  );

  // A product page (Act 7 reads it: the product error, recos's picks).
  const openProduct = useCallback(
    (id: number): ProductResult => {
      const result = storeProduct(server.world, id, server.behaviors);
      server.replaceWorld(result.world);
      report([...result.events, result.visit]);
      const { status } = result.visit;
      if (status === null) return null;
      if (status !== 200) return { status: 'error' };
      return { status: 'ok', ...recommendationsOf(result.body) };
    },
    [server, report],
  );

  const buy = useCallback((): CheckoutResult => {
    const response = httpFromBrowser('POST', '/api/checkout');
    reportOne({ type: 'store.checkout', status: response?.status ?? null });
    if (!response) return undefined;
    // MySQL waiting for disk (Act 8): the order's query hangs until the API gives up.
    const stalled = Object.values(server.world.mysql ?? {}).some((d) => d.diskWait);
    return {
      status: response.status,
      ...orderOf(response.body),
      ...(stalled && response.status === 500 ? { waitMs: QUERY_TIMEOUT } : {}),
    };
  }, [httpFromBrowser, reportOne, server]);

  const openLink = useCallback(
    (url: string, ctx: AppContext) => {
      setBrowserRequest((prev) => ({ url, seq: (prev?.seq ?? 0) + 1 }));
      onLoad(url);
      ctx.openApp(BROWSER_ID);
    },
    [onLoad],
  );

  const sites = useMemo<Site[]>(
    () => [
      {
        title: 'Lumen · Tienda',
        url: LUMEN.sites.store,
        color: '#e0803a',
        render: () => <Store page={storePage} openProduct={openProduct} buy={buy} />,
      },
      ...(staging
        ? [
            {
              title: 'Lumen · Tienda (staging)',
              url: LUMEN.sites.staging,
              color: '#c2410c',
              render: () => (
                <Store
                  page={stagingPage}
                  openProduct={(id): ProductResult => {
                    const response = httpFromStaging('GET', `/api/products/${id}`);
                    if (!response) return null;
                    if (response.status !== 200) return { status: 'error' };
                    return { status: 'ok', ...recommendationsOf(response.body) };
                  }}
                  buy={(): CheckoutResult => {
                    const response = httpFromStaging('POST', '/api/checkout');
                    if (!response) return undefined;
                    return { status: response.status, ...orderOf(response.body) };
                  }}
                  staging
                />
              ),
            },
          ]
        : []),
      ...WIKI_PAGES.map((page) => ({
        title: page.title,
        url: page.url,
        color: '#3b6fd8',
        render: () => (
          <Wiki
            company={LUMEN.name}
            trail={page.trail}
            source={wikiSource(wikiEdits, clock.now(), page.source)}
            onReadToEnd={() => reportOne({ type: 'wiki.read', url: page.url })}
          />
        ),
      })),
    ],
    [
      storePage,
      openProduct,
      buy,
      reportOne,
      wikiEdits,
      clock,
      staging,
      stagingPage,
      httpFromStaging,
    ],
  );

  // --- Apps -------------------------------------------------------------------------------------

  const today = useNow(60_000);
  const conversations = useMemo<ChatConversation[]>(() => {
    const ask = pending?.question.ask[0];
    // Where the question waits: the conversation its first line was said in.
    const askedIn = ask ? conversationOf(ask) : LUCIA.id;
    const messagesOf = (id: string) =>
      chat.played
        .filter((m) => conversationOf(m) === id)
        .map((m) => {
          const { day, time } = parseStamp(m.time);
          const date =
            day ??
            // Counted back from the current act: a jump to an act starts with no earlier ones.
            actDay(
              state.act -
                state.transcript.filter((e) => e.kind === 'act.completed' && e.seq > m.seq).length,
            );
          return {
            author: m.from === 'me' ? LUMEN.user : personOf(m.from).name,
            time,
            text: m.text,
            ...(date ? { day: dayLabel(date, today) } : {}),
          };
        });
    const typingIn = chat.typing ? conversationOf(chat.typing) : undefined;
    // One conversation per person who wrote to the user (Lucía from the start; Caro's are in
    // «Tickets», so hers shows only in older saves), and the channels.
    const people = PEOPLE.filter(
      (p) =>
        p.id === LUCIA.id || chat.played.some((m) => m.from !== 'me' && conversationOf(m) === p.id),
    ).map((person): ChatConversation => ({
      id: person.id,
      name: person.name,
      subtitle: person.title,
      initials: person.initials,
      color: person.color,
      messages: messagesOf(person.id),
      typing: typingIn === person.id,
      unread: unreadBy[person.id] ?? 0,
      presence: 'available',
      question: askedIn === person.id ? question : undefined,
    }));
    const groups = CHANNELS.map((c): ChatConversation => ({
      id: c.id,
      name: c.name,
      subtitle: c.subtitle,
      initials: c.initials,
      color: c.color,
      channel: true,
      messages: messagesOf(c.id),
      typing: typingIn === c.id,
      ...(typingIn === c.id && chat.typing ? { typingName: personOf(chat.typing.from).name } : {}),
      unread: unreadBy[c.id] ?? 0,
      question: askedIn === c.id ? question : undefined,
    }));
    // The one with the latest message first, as chat apps sort them (an empty one goes last).
    const last = (id: string) => chat.played.findLast((m) => conversationOf(m) === id)?.seq ?? -1;
    // A channel appears with its first message, like a person's conversation (D195).
    const channels = groups.filter((c) => c.messages.length || c.typing || c.question);
    return [...people, ...channels].sort((a, b) => last(b.id) - last(a.id));
  }, [chat.played, chat.typing, state.transcript, state.act, unreadBy, pending, question, today]);

  const terminalEvents = useCallback((events: WorkstationEvent[]) => report(events), [report]);
  const terminalOutput = useCallback(
    (line: string | null, chunks: { stream: 'stdout' | 'stderr'; text: string }[]) => {
      measureUnsupported(dockerChapter.slug, line, chunks);
      reportOne({ type: 'terminal.output', line, chunks });
    },
    [reportOne],
  );

  // --- Primer Día: the Map and the act card ------------------------------------------------

  // Two servers (Act 6 on): the Map draws the Terminal's, unless the user picked the other one
  // while the Terminal stayed where it was.
  const terminalHost: HostKey =
    terminalWs?.connected && hostKey(terminalWs.at ?? terminalWs.server.hostname) === 'staging'
      ? 'staging'
      : 'prod';
  const [mapPick, setMapPick] = useState<{ host: HostKey; from: HostKey } | null>(null);
  const mapHosts = useMemo(
    (): HostKey[] => (staging && !playground ? hostsReached(state.events) : ['prod']),
    [staging, playground, state.events],
  );
  const mapHost: HostKey =
    mapPick && mapPick.from === terminalHost && mapHosts.includes(mapPick.host)
      ? mapPick.host
      : mapHosts.includes(terminalHost)
        ? terminalHost
        : 'prod';
  const mapModel = useMemo(() => {
    const layers = playground ? new Set(pg.mapLayers) : revealed(dockerChapter, state);
    if (!staging || playground) {
      return lumenMap({
        world: server.world,
        events: state.events,
        layers,
        progress: state,
        fs: server.files,
      });
    }
    const events = eventsOn(state.events, mapHost);
    if (mapHost === 'staging') {
      // staging-01 is discovered from scratch: its boxes appear as the Terminal shows them.
      return lumenMap({
        world: staging.docker.world,
        events,
        layers: new Set(['compose', 'storage']),
        progress: state,
        host: 'staging',
        fs: staging.docker.files,
      });
    }
    return lumenMap({
      world: server.world,
      events,
      layers,
      progress: state,
      fs: server.files,
    });
    // `world` changes on every tick (meters, the restart loop): the Map follows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server, staging, state, playground, world, mapHost]);

  const actCard = useMemo((): ActCard | undefined => {
    if (!state.actDone && !state.finished) return undefined;
    const [number = act.title, name = ''] = act.title.split(' — ');
    const following = dockerChapter.acts[state.act + 1];
    return {
      title: name ? `${number} completo · ${name}` : `${number} completo`,
      // Only this act's lessons: an act also opens the earlier acts' entries at its start.
      learned: actManual(act).flatMap((id) => {
        const entry = state.manual.includes(id) ? manualEntry(id, state.manual) : undefined;
        return entry && entry.act === state.act ? [entry] : [];
      }),
      next: following
        ? { label: following.title, onNext: next }
        : isLastAct(state.act)
          ? { label: CHAPTER_END.catalog, onNext: onLogout, end: true }
          : { label: NEXT_ACT_SOON },
      ...(state.finished ? { line: CHAPTER_END.line } : {}),
      ...(state.finished && onPlayground
        ? { extra: { label: CHAPTER_END.playground, onClick: onPlayground } }
        : {}),
    };
  }, [act, state, next, onPlayground, onLogout]);

  const apps = useMemo<AppDefinition[]>(
    () => [
      {
        id: 'terminal',
        name: 'Terminal',
        icon: TerminalIcon,
        // Wide enough for `docker ps` in one line on a laptop screen (playtest 2026-12-19).
        defaultSize: { width: 980, height: 540 },
        onDesktop: true,
        pinned: true,
        multiWindow: true,
        // Alt+T as well: some systems take Ctrl+Alt+T before the browser sees it.
        newWindowShortcut: [
          { ctrl: true, alt: true, key: 't' },
          { alt: true, key: 't' },
        ],
        render: (ctx) => (
          <TerminalApp
            {...ctx}
            server={server}
            onEvents={terminalEvents}
            onOutput={terminalOutput}
            stop={stop}
            onInterrupted={interrupted}
            actId={playground ? pg.id : act.id}
            others={others}
            onWorkstation={onWorkstation}
          />
        ),
      },
      {
        id: BROWSER_ID,
        name: 'Navegador web',
        icon: BrowserIcon,
        defaultSize: { width: 900, height: 600 },
        onDesktop: true,
        pinned: true,
        render: () => (
          <Browser
            sites={sites}
            bookmarks={sites.map((s) => s.url)}
            request={browserRequest}
            onLoad={onLoad}
            renderOther={renderOther}
          />
        ),
      },
      {
        id: CHAT_ID,
        name: 'Charla',
        icon: ChatIcon,
        defaultSize: { width: 720, height: 520 },
        onDesktop: true,
        pinned: true,
        render: (ctx) => (
          <Chat
            me={LUMEN.user}
            conversations={conversations}
            activeId={activeChat}
            onSelect={setActiveChat}
            onOpenLink={(url) => openLink(url, ctx)}
            onward={
              actCard?.next.onNext && !actCard.next.end && chat.caughtUp
                ? {
                    label: `${actCard.title.split(' · ')[0]}. Empezar el ${actCard.next.label}`,
                    onClick: actCard.next.onNext,
                  }
                : undefined
            }
          />
        ),
      },
      {
        id: GUIDE_ID,
        name: 'Primer Día',
        icon: GuideIcon,
        defaultSize: { width: 760, height: 560 },
        onDesktop: true,
        pinned: true,
        render: () => (
          <Guide
            chapter="Docker"
            stage={playground ? 'Playground' : act.title}
            premise={
              !playground && mission !== undefined && missionsOf(act)[0]?.id === mission.id
                ? act.premise
                : undefined
            }
            mission={
              mission && {
                id: mission.id,
                title: mission.title,
                goal: goalOf(dockerChapter, state, world) ?? '',
                ...(steps ? { steps } : {}),
              }
            }
            hints={shownHints(dockerChapter, state, world)}
            moreHints={moreHints(dockerChapter, state, world)}
            onHint={hint}
            manual={(playground ? pg.manual : state.manual).flatMap((id, _, unlocked) => {
              const entry = manualEntry(id, unlocked);
              const group = entry && dockerChapter.acts[entry.act]?.title;
              return entry ? [{ ...entry, ...(group ? { group } : {}) }] : [];
            })}
            // New: not opened yet, from any act (jumping to an act marks the earlier ones as
            // seen). The Playground has no new ones.
            isNew={(id) => !playground && !noticeSeen(`manual:${id}`)}
            onOpenEntry={(id) => markNoticeSeen(`manual:${id}`)}
            onRestartAct={restartAct}
            onStepClick={pointAt}
            onTab={onTab}
            focus={guideFocus}
            map={
              <SystemMap
                model={mapModel}
                hosts={{
                  options: mapHosts.map((h) => ({
                    id: h,
                    label: h === 'staging' ? 'staging-01' : 'prod-01',
                  })),
                  value: mapHost,
                  onPick: (id) => setMapPick({ host: id as HostKey, from: terminalHost }),
                }}
                emptyText="Todavía no descubriste nada. Lo que veas en la Terminal va a aparecer acá."
              />
            }
            actCard={actCard}
            playground={
              playground
                ? {
                    notices:
                      pgMilestone < milestone
                        ? [newerPlayground(milestone), ...pg.notices]
                        : pg.notices,
                    resetConfirm: playgroundAt(milestone).resetConfirm,
                    onReset: () => {
                      // The reset goes to the furthest milestone, a later day: the clock follows.
                      const next = playgroundAt(milestone);
                      const snapshot = next.initialState();
                      clock.advanceTo(snapshot.now);
                      server.reset(snapshot, filesOf(next.id));
                      // staging-01 resets with it (or goes, before Act 8's milestone).
                      forgetServer(stagingSlug);
                      setStaging(stagingServer(next.id, stagingSlug, milestone, 0, 0));
                      setPgMilestone(milestone);
                    },
                    onExit: onLogout,
                  }
                : undefined
            }
          />
        ),
      },
    ],
    [
      server,
      clock,
      activeChat,
      setActiveChat,
      chat.caughtUp,
      milestone,
      pg,
      pgMilestone,
      setPgMilestone,
      mapHost,
      mapHosts,
      terminalHost,
      others,
      onWorkstation,
      stagingSlug,
      setStaging,
      world,
      terminalEvents,
      terminalOutput,
      stop,
      interrupted,
      sites,
      browserRequest,
      onLoad,
      renderOther,
      conversations,
      openLink,
      act,
      mission,
      steps,
      state,
      hint,
      restartAct,
      pointAt,
      onTab,
      mapModel,
      actCard,
      guideFocus,
      playground,
      onLogout,
    ],
  );

  return (
    // Calm arrival: no open windows; the first notices arrive a few seconds later.
    <Desktop
      apps={apps}
      badges={{ [CHAT_ID]: unread, [GUIDE_ID]: guideBadge }}
      highlight={highlight}
      notifications={notifications}
      onDismissNotification={(id) => setNotifications((prev) => prev.filter((n) => n.id !== id))}
      onFocusChange={onFocusChange}
      onVisibleChange={onVisibleChange}
      onLogout={onLogout}
    />
  );
}
