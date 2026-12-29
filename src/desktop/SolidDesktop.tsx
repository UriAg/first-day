import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  createSolidJudge,
  hasDrafts,
  knowsUtc,
  manualEntry,
  solidContent,
  solidPlayground,
  touchedFiles,
  WIKI_WELCOME_URL,
  wikiPages,
  WORK,
  type AppId,
  type LumenProjectEvent,
  type MissionDesk,
  type SolidContent,
  type SolidJudge,
  type SolidWorld,
  isUntouched,
} from '../chapters/solid';
import { PLAYGROUND_ACT } from '../chapters/solid/actCards';
import { LUMEN } from '../companies';
import { currentAct, currentMission, revealed, type Entry } from '../engine';
import { ProjectMap } from '../visualizations/project/ProjectMap';
import { Browser, type Site } from './apps/Browser';
import { Chat } from './apps/Chat';
import { Guide } from './apps/Guide';
import { normalizeUrl } from './apps/url';
import { Wiki } from './apps/Wiki';
import type { SessionStart } from './CourseSession';
import { Desktop } from './Desktop';
import { BrowserIcon, OrdersIcon, ProjectIcon } from './icons';
import { OrdersApp, type OpenRequest, type OpenTabs } from './project';
import { useSimClock } from './simClock';
import { ApplySolution, HintPlaces } from './solid/HintAction';
import { mapProps } from './solid/mapProps';
import { sampleOrders } from './solid/orderCards';
import { OrdersWait } from './solid/OrdersWait';
import { ProjectWindow } from './solid/ProjectWindow';
import { preparedPullRequest, stageOf } from './solid/pullRequest';
import { resultsOf } from './solid/results';
import { loadPlayground, loadWorkspace, PLAYGROUND_SLUG } from './solid/savedWorkspace';
import { newWorkspace, Workspace } from './solid/workspace';
import { storage } from './storage';
import type { AppContext, AppDefinition } from './types';
import { useMissions } from './useMissions';
import { CHAT_APP, GUIDE_APP, useCourseStory } from './useCourseStory';

/*
 * The SOLID course's desktop: a project that the player edits (Proyecto), what its code gives the
 * customers (Pedidos), and the story around it. What is said and asked comes from the chapter
 * (src/chapters/solid), and what the code does, from the judge.
 */

const HINT_LEVELS = ['Pista', 'Dónde mirar', 'Solución explicada'];
const WIKI_SPACES = ['API', 'Plataforma', 'Producto', 'Soporte', 'Recursos humanos'];
const NO_DESK: MissionDesk = {};
const TICK_MS = 1_000;
/** Under the buttons of Proyecto, also with its tabs and a strip of Primer Día over them (px). */
const NOTIFICATIONS_TOP = 150;

/** Pedidos and Proyecto side by side, and both usable from 1024 px on. */
const ORDERS_PLACE = { x: 0, y: 0, width: 0.4, height: 1 };
const PROJECT_PLACE = { x: 0.4, y: 0, width: 0.6, height: 1 };

/** Where the act's own effects start in the transcript: after the last act that closed. */
function actStart(transcript: readonly Entry[]): number {
  return transcript.findLast((entry) => entry.kind === 'act.completed')?.seq ?? 0;
}

export interface SolidDesktopProps extends SessionStart {
  onLogout: () => void;
  /** The project as the course left it, without missions (script, section 8). */
  playground?: boolean;
  onPlayground?: () => void;
  /** Tests bring their own chapter and judge. */
  content?: SolidContent;
  createJudge?: () => SolidJudge;
}

export function SolidDesktop({
  onLogout,
  playground = false,
  onPlayground,
  restartOnOpen,
  fromOtherTab,
  content = solidContent,
  createJudge = createSolidJudge,
}: SolidDesktopProps) {
  const clock = useSimClock();
  const { chapter, desks } = content;

  const missions = useMissions(chapter, {
    // Read only from callbacks, once `workspace` exists.
    world: (): SolidWorld => workspace.getState().world,
    now: () => clock.now(),
    storage: storage(),
  });
  const { state, report: reportEvents } = missions;
  const act = currentAct(chapter, state);
  const mission = playground ? undefined : currentMission(chapter, state);
  const missionId = mission?.id ?? null;

  const [workspace] = useState(() => {
    if (playground) {
      const saved = loadPlayground() ?? newWorkspace(solidPlayground.initialState());
      return new Workspace(PLAYGROUND_SLUG, saved, createJudge);
    }
    const world = act.initialState();
    const saved = missions.resume ? loadWorkspace(chapter.slug, world.act, state.seq) : null;
    const start = saved ?? newWorkspace(world, actStart(state.transcript));
    return new Workspace(chapter.slug, start, createJudge);
  });
  const work = useSyncExternalStore(workspace.subscribe, workspace.getState);
  const { world, view, earlier } = work;

  // --- The story moves the project, and the project tells the story ------------------------------

  const report = useCallback(
    (events: LumenProjectEvent[]) => {
      if (!playground) reportEvents(events);
    },
    [playground, reportEvents],
  );
  useEffect(() => {
    workspace.connect(report, missionId);
  }, [workspace, report, missionId]);

  // Before the judge opens: a mission that began has to be in the world it is asked about.
  useEffect(() => {
    if (!playground) workspace.applyEffects(state.transcript);
    workspace.look();
  }, [workspace, playground, state.transcript, state.act]);

  useEffect(() => {
    workspace.open();
    window.addEventListener('pagehide', workspace.persist);
    return () => {
      window.removeEventListener('pagehide', workspace.persist);
      workspace.close();
    };
  }, [workspace]);

  // The clock of the reactions that wait. An act that starts later takes the desktop's with it.
  useEffect(() => {
    const tick = () => {
      clock.advanceTo(workspace.getState().world.now);
      workspace.tick(clock.now());
      report([]);
    };
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [clock, workspace, report, state.act]);

  const resetWorld = useCallback(
    (to: SolidContent['chapter']['acts'][number], effectSeq: number) =>
      workspace.reset(to.initialState(), effectSeq),
    [workspace],
  );

  // --- The windows ---------------------------------------------------------------------------------

  const [layout] = useState<readonly AppId[]>(
    () => (playground ? undefined : content.layouts[act.id]) ?? WORK,
  );

  /** An app the player went to: the ones that open with the course do not count until then. */
  const went = useRef<{ mission: string | null; apps: AppId[] }>({ mission: null, apps: [] });
  const wentTo = useCallback(
    (app: AppId) => {
      if (went.current.mission !== missionId) went.current = { mission: missionId, apps: [] };
      if (went.current.apps.includes(app)) return;
      went.current.apps.push(app);
      report([{ type: 'app.opened', app }]);
    },
    [missionId, report],
  );
  const lastFocus = useRef<string | null>(layout.at(-1) ?? null);
  const [onScreen, setOnScreen] = useState<readonly string[]>([]);

  // A file in view was opened in this mission, even if it was already there when it began.
  const [activeFile, setActiveFile] = useState(work.tabs?.active ?? null);
  const projectOnScreen = onScreen.includes('proyecto');
  useEffect(() => {
    if (activeFile && projectOnScreen) report([{ type: 'project.opened', path: activeFile }]);
  }, [activeFile, projectOnScreen, missionId, report]);

  const [openRequest, setOpenRequest] = useState<OpenRequest>();
  const requests = useRef(0);
  const openPlace = useCallback(
    (place: { file: string; line?: number; column?: number }, ctx: AppContext) => {
      requests.current += 1;
      setOpenRequest({ ...place, seq: requests.current });
      ctx.openApp('proyecto');
    },
    [],
  );
  const onTabsChange = useCallback(
    (tabs: OpenTabs) => {
      workspace.setTabs(tabs);
      setActiveFile(tabs.active);
      // Done with it: the window must not open it again if the player closes it and comes back.
      setOpenRequest(undefined);
    },
    [workspace],
  );

  // --- Proyecto --------------------------------------------------------------------------------------

  const files = useMemo(() => ({ ...world.files, ...world.drafts }), [world.files, world.drafts]);
  const desk = (missionId && desks[missionId]) || NO_DESK;
  const results = useMemo(
    () => resultsOf(work, desk, (id) => (id && desks[id]) || NO_DESK, missionId),
    [work, desk, desks, missionId],
  );

  // The act's pull request stays in the window after its mission: the player goes on reading.
  const card = useMemo(() => {
    const cards = [...act.missions, ...(act.challenge ? [act.challenge] : [])].flatMap(
      ({ id }) => desks[id]?.pullRequest ?? [],
    );
    return (
      desk.pullRequest ?? cards.findLast(({ id }) => world.pullRequests[id] !== undefined) ?? null
    );
  }, [act, desks, desk, world.pullRequests]);
  const prepared = useMemo(() => card && preparedPullRequest(card, LUMEN), [card]);
  const pull = card &&
    prepared &&
    !playground && {
      pullRequest: prepared.pullRequest,
      ...stageOf(card, chapter, state, world),
      ...(work.compared.includes(card.id)
        ? { result: { ...prepared.result, tests: work.tried?.[card.id] ?? {} } }
        : {}),
      fresh: world.pullRequests[card.id] === undefined,
      onOpen: () => workspace.openPullRequest(card.id),
      onPredict: (option: string) => missions.answer(card.question, option),
      onDecide: (decision: 'merged' | 'closed') => workspace.decide(card.id, decision),
    };

  const showUtc = knowsUtc({ act: playground ? 5 : state.act, done: state.completed });

  // --- Pedidos --------------------------------------------------------------------------------------

  // What the save that closed a mission gave stays until the player gets to the next request.
  const { solved } = work;
  const orders = useMemo(
    () =>
      sampleOrders(
        solved?.orders ?? view?.judgement.orders ?? [],
        (solved ? solved.earlier : earlier)?.orders,
        { showUtc },
      ),
    [solved, view, earlier, showUtc],
  );
  // What was there before the loop, with its own errors, says nothing of the code that hangs.
  const staleErrors =
    results.status.kind === 'endless' && !solved && (view?.judgement.errors.length ?? 0) > 0;
  const [order, setOrder] = useState('');
  const nextOrders = useCallback(() => {
    if (workspace.getState().solved) setOrder('');
    workspace.release();
  }, [workspace]);
  // The last mission of an act has none after it.
  const lastSolved = !playground && state.actDone && results.status.kind === 'ok';
  const ordersSolved = solved ? { onNext: nextOrders } : lastSolved ? {} : undefined;
  const ordersNotice =
    results.status.kind === 'running' ||
    results.status.kind === 'unsaved' ||
    results.status.kind === 'endless'
      ? results.status.kind
      : view && view.judgement.errors.length > 0
        ? ('errors' as const)
        : undefined;

  // --- Navegador ------------------------------------------------------------------------------------

  const [browserRequest, setBrowserRequest] = useState<{ url: string; seq: number }>();
  const sites = useMemo<Site[]>(
    () =>
      wikiPages({
        act: playground ? 5 : state.act,
        mission: missionId ?? undefined,
        done: state.completed,
      }).map((page) => ({
        title: page.title,
        url: page.url,
        color: '#3b6fd8',
        render: () => (
          <Wiki
            company={LUMEN.name}
            trail={page.trail}
            spaces={WIKI_SPACES}
            source={page.source}
            onReadToEnd={() => report([{ type: 'wiki.read', url: page.url }])}
          />
        ),
      })),
    [playground, state.act, state.completed, missionId, report],
  );
  const onLoad = useCallback(
    (url: string) => {
      const site = sites.find((one) => normalizeUrl(one.url) === normalizeUrl(url));
      if (site) report([{ type: 'wiki.opened', url: site.url }]);
    },
    [sites, report],
  );
  const openLink = (url: string, ctx: AppContext) => {
    setBrowserRequest((prev) => ({ url, seq: (prev?.seq ?? 0) + 1 }));
    onLoad(url);
    ctx.openApp('navegador');
  };

  // --- The story: chat, notifications, Primer Día ----------------------------------------------------

  // The next request was read: in the chat, or as the goal in Primer Día (`onFocusChange`).
  const reportStory = useCallback<typeof reportEvents>(
    (events) => {
      if (events.some(({ type }) => type === 'chat.caughtUp')) nextOrders();
      reportEvents(events);
    },
    [reportEvents, nextOrders],
  );
  const story = useCourseStory({
    chapter,
    missions: { ...missions, report: reportStory },
    company: LUMEN,
    lead: LUMEN.people.nico.id,
    world,
    resetWorld,
    manualEntry,
    stepApps: content.stepApps,
    welcome: 'Tu primer pedido: la lista de lo que hay para hacer está en Primer Día.',
    end: { line: content.end, catalog: 'Volver al catálogo', playground: 'Ir al Playground' },
    playground: playground
      ? { manual: solidPlayground.manual, welcome: solidPlayground.welcome }
      : undefined,
    // Its code is Act 5's: before that, it would give everything away.
    onPlayground: state.act >= PLAYGROUND_ACT ? onPlayground : undefined,
    onLogout,
    restartOnOpen,
    fromOtherTab,
  });
  const { onFocusChange: storyFocus, onVisibleChange: storyVisible } = story.desktop;
  const onFocusChange = useCallback(
    (app: string | null) => {
      storyFocus(app);
      if (app === lastFocus.current) return;
      lastFocus.current = app;
      if (app === GUIDE_APP.id) nextOrders();
      if (app) wentTo(app as AppId);
    },
    [storyFocus, wentTo, nextOrders],
  );
  const onVisibleChange = useCallback(
    (apps: string[]) => {
      storyVisible(apps);
      setOnScreen(apps);
    },
    [storyVisible],
  );

  // Clicking what is already in front moves no focus, and it is going there all the same.
  const onUseApp = useCallback((app: string) => wentTo(app as AppId), [wentTo]);

  const layers = useMemo(
    () => (playground ? new Set(solidPlayground.mapLayers) : revealed(chapter, state)),
    [playground, chapter, state],
  );
  const map = useMemo(() => mapProps({ world, view }, layers), [world, view, layers]);

  // The code is ready, or there is none to write, and the mission waits for an answer.
  const waitsForAnswer =
    !playground &&
    !desk.pullRequest &&
    story.chat.conversations.some(({ question }) => question?.open === true);
  const waitingNote = waitsForAnswer ? 'Falta tu respuesta en la Charla.' : undefined;
  const [projectTab, setProjectTab] = useState<'code' | 'pull'>('code');

  const solution = typeof desk.solution === 'function' ? desk.solution(world) : desk.solution;
  const places = typeof desk.places === 'function' ? desk.places(world) : (desk.places ?? []);
  const hintAction = (index: number, ctx: AppContext) => (
    <>
      <HintPlaces
        places={places.filter(({ hint }) => hint === index + 1)}
        files={files}
        onOpen={(place) => openPlace(place, ctx)}
      />
      {solution &&
        index === (mission?.hints.length ?? 0) - 1 &&
        world.red === null &&
        (touchedFiles(world).length > 0 || hasDrafts(world)) && (
          <p className="hint-action__back">
            ¿Ya cambiaste otras cosas y no era por ahí? En Proyecto, «Volver atrás» y «Deshacer
            todo», y empezá desde esta solución.
          </p>
        )}
      {solution && index === (mission?.hints.length ?? 0) - 1 && (
        <ApplySolution
          key={missionId}
          red={solution.redFirst === true && world.red === null}
          onApply={() => {
            workspace.applySolution(solution);
            ctx.openApp('proyecto');
          }}
        />
      )}
    </>
  );

  const apps: AppDefinition[] = [
    {
      id: 'proyecto',
      name: 'Proyecto',
      icon: ProjectIcon,
      defaultSize: { width: 820, height: 640 },
      defaultFrame: PROJECT_PLACE,
      onDesktop: true,
      pinned: true,
      render: () => (
        <div className="solid-app">
          <ProjectWindow
            workspace={workspace}
            state={work}
            closed={work.undo?.mission !== missionId || (!playground && state.actDone)}
            teamVersion={!playground && state.act > 1 && !state.actDone && isUntouched(world)}
            pull={pull || null}
            onTab={setProjectTab}
            code={{
              ...results,
              ...(waitingNote && results.summary && results.status.kind === 'ok'
                ? { summary: `${results.summary} ${waitingNote}` }
                : {}),
              files,
              baseline: world.before,
              saved: world.files,
              lastWorking: world.lastGood,
              ...(work.tabs ? { initialTabs: work.tabs } : {}),
              ...(openRequest ? { openRequest } : {}),
              onChange: workspace.write,
              onSave: workspace.run,
              onRestore: (to) =>
                to === 'start' ? workspace.restartMission() : workspace.restoreLastGood(),
              onSearch: (text) => report([{ type: 'project.searched', text }]),
              onTabsChange,
            }}
          />
        </div>
      ),
    },
    {
      id: 'pedidos',
      name: 'Pedidos',
      icon: OrdersIcon,
      defaultSize: { width: 760, height: 600 },
      defaultFrame: ORDERS_PLACE,
      onDesktop: true,
      pinned: true,
      render: (ctx) => (
        <div className="solid-app">
          {orders.length > 0 && !staleErrors ? (
            <OrdersApp
              orders={orders}
              selected={order}
              onSelect={setOrder}
              onOpenPlace={(place) => openPlace(place, ctx)}
              {...(ordersNotice ? { notice: ordersNotice } : {})}
              {...(ordersSolved ? { solved: ordersSolved } : {})}
            />
          ) : (
            <OrdersWait
              orders={world.orders}
              why={
                work.judge === 'failed'
                  ? 'failed'
                  : results.status.kind === 'endless'
                    ? 'endless'
                    : 'loading'
              }
              actions={
                work.judge === 'failed'
                  ? [{ label: 'Reintentar', onClick: workspace.load }]
                  : [
                      { label: 'Ver el código', onClick: () => ctx.openApp('proyecto') },
                      {
                        label: 'Leer la bienvenida del equipo',
                        onClick: () => openLink(WIKI_WELCOME_URL, ctx),
                      },
                    ]
              }
            />
          )}
        </div>
      ),
    },
    {
      id: 'navegador',
      name: 'Navegador web',
      icon: BrowserIcon,
      defaultSize: { width: 900, height: 600 },
      onDesktop: true,
      pinned: true,
      render: () => (
        <Browser
          company={LUMEN.name}
          sites={sites}
          bookmarks={sites.map(({ url }) => url)}
          request={browserRequest}
          onLoad={onLoad}
        />
      ),
    },
    {
      ...CHAT_APP,
      render: (ctx) => (
        <Chat
          {...story.chat}
          placeholder="Seguí en el Proyecto: acá vas a poder responder"
          waitingText="Vas a poder responder cuando lo hayas mirado en el Proyecto."
          onOpenLink={(url) => openLink(url, ctx)}
        />
      ),
    },
    {
      ...GUIDE_APP,
      // The map goes from left to right.
      defaultSize: { width: 960, height: 640 },
      render: (ctx) => (
        <Guide
          {...story.guide}
          note={waitingNote}
          learnedTitle="Lo que viste"
          hintLevels={HINT_LEVELS}
          hintAction={(index) => hintAction(index, ctx)}
          restartConfirm="¿Volver al principio del acto? El proyecto vuelve a como estaba."
          map={
            map ? (
              <ProjectMap {...map} onOpen={(file) => openPlace({ file }, ctx)} />
            ) : (
              <p>El mapa se arma con el código, y el compilador todavía lo está leyendo.</p>
            )
          }
          playground={
            playground
              ? {
                  notices: solidPlayground.notices,
                  resetConfirm: solidPlayground.resetConfirm,
                  resetLabel: 'Volver al código del final',
                  onReset: () => workspace.restart(solidPlayground.initialState()),
                  onExit: onLogout,
                }
              : undefined
          }
        />
      ),
    },
  ];

  return (
    <Desktop
      {...story.desktop}
      apps={apps}
      showUtc={showUtc}
      initial={layout.map((id) => ({ id }))}
      onFocusChange={onFocusChange}
      onVisibleChange={onVisibleChange}
      onUseApp={onUseApp}
      notificationsTop={NOTIFICATIONS_TOP}
      notificationsBelow={projectTab === 'pull' && onScreen.includes('proyecto')}
    />
  );
}
