import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LUMEN } from '../companies';
import {
  CHAPTER_END,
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
import { currentAct, revealed, type Entry } from '../engine';
import { SystemMap } from '../visualizations';
import type { DockerWorld } from '../simulators/docker';
import { loadEffectTimes, saveEffectTimes, type EffectTimes } from './chatTimes';
import { Browser, type Site } from './apps/Browser';
import { Chat } from './apps/Chat';
import { Guide } from './apps/Guide';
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
import type { SessionStart } from './CourseSession';
import { Desktop } from './Desktop';
import { DockerServer } from './dockerServer';
import { BrowserIcon, TerminalIcon } from './icons';
import { useSimClock } from './simClock';
import { markNoticeSeen, noticeSeen, storage } from './storage';
import { Terminal } from './terminal/Terminal';
import type { AppContext, AppDefinition } from './types';
import { useMissions } from './useMissions';
import { CHAT_APP, GUIDE_APP, useCourseStory } from './useCourseStory';
import { useShellSession, withServers, type OtherServer } from './useShellSession';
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

const BROWSER_ID = 'navegador';
const HINT_LEVELS = ['Pista', 'Comando', 'Solución explicada'];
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
const STEP_APPS = {
  chat: CHAT_APP.id,
  wiki: BROWSER_ID,
  help: 'terminal',
  ssh: 'terminal',
  manual: GUIDE_APP.id,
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
  restartOnOpen,
  fromOtherTab,
}: SessionStart & {
  onLogout: () => void;
  /** The Playground: the same prod-01 without missions, guards or reactions (script, Act 3). */
  playground?: boolean;
  onPlayground?: () => void;
}) {
  const clock = useSimClock();

  const missions = useMissions(dockerChapter, {
    // Read only from callbacks, after `server` exists.
    world: (): DockerWorld => engineView(),
    now: () => clock.now(),
    storage: storage(),
  });
  const { state } = missions;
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

  // Both servers and the Terminal, as the engine sees them (questions open on staging-01 too).
  const world = playground ? server.world : viewOf(terminalWs, staging);

  /** Both servers go to the start of an act: a new one, or the current one restarted. */
  const resetWorld = useCallback(
    (act: (typeof dockerChapter.acts)[number], effectSeq: number) => {
      server.reset(act.initialState(), filesOf(act.id), effectSeq);
      setStaging(stagingServer(act.id, stagingSlug, state.act, -1, effectSeq));
    },
    [server, setStaging, stagingSlug, state.act],
  );

  // --- Browser --------------------------------------------------------------------------------

  const [browserRequest, setBrowserRequest] = useState<{ url: string; seq: number }>();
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

  // --- The story: chat, notifications, Primer Día -----------------------------------------------

  const story = useCourseStory({
    chapter: dockerChapter,
    missions,
    company: LUMEN,
    lead: LUMEN.people.lucia.id,
    world,
    resetWorld,
    manualEntry,
    stepApps: STEP_APPS,
    welcome: 'Primeros pasos: cuatro cositas para conocer tu escritorio. Las tenés en Primer Día.',
    end: CHAPTER_END,
    playground: playground
      ? {
          manual: pg.manual,
          welcome:
            'Playground: el mismo prod-01, sin misiones. Ideas y «Reiniciar el servidor», en Primer Día.',
        }
      : undefined,
    onPlayground,
    onLogout,
    restartOnOpen,
    fromOtherTab,
  });

  const resetPlayground = () => {
    // The reset goes to the furthest milestone, a later day: the clock follows.
    const furthest = playgroundAt(milestone);
    const snapshot = furthest.initialState();
    clock.advanceTo(snapshot.now);
    server.reset(snapshot, filesOf(furthest.id));
    // staging-01 resets with it (or goes, before Act 8's milestone).
    forgetServer(stagingSlug);
    setStaging(stagingServer(furthest.id, stagingSlug, milestone, 0, 0));
    setPgMilestone(milestone);
  };

  // --- Apps -------------------------------------------------------------------------------------

  const apps: AppDefinition[] = [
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
          actId={playground ? pg.id : currentAct(dockerChapter, state).id}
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
          company={LUMEN.name}
          sites={sites}
          bookmarks={sites.map((s) => s.url)}
          request={browserRequest}
          onLoad={onLoad}
          renderOther={renderOther}
        />
      ),
    },
    {
      ...CHAT_APP,
      render: (ctx) => (
        <Chat
          {...story.chat}
          placeholder="Seguí en la Terminal: acá vas a poder responder"
          waitingText="Vas a poder responder cuando lo hayas mirado en el servidor."
          onOpenLink={(url) => openLink(url, ctx)}
        />
      ),
    },
    {
      ...GUIDE_APP,
      render: () => (
        <Guide
          {...story.guide}
          hintLevels={HINT_LEVELS}
          restartConfirm="¿Volver al principio del acto? El servidor vuelve a como estaba."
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
          playground={
            playground
              ? {
                  notices:
                    pgMilestone < milestone
                      ? [newerPlayground(milestone), ...pg.notices]
                      : pg.notices,
                  resetConfirm: playgroundAt(milestone).resetConfirm,
                  onReset: resetPlayground,
                  onExit: onLogout,
                }
              : undefined
          }
        />
      ),
    },
  ];

  // Calm arrival: no open windows; the first notices arrive a few seconds later.
  return <Desktop {...story.desktop} apps={apps} />;
}
