import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  createSolidJudge,
  hasDrafts,
  knowsUtc,
  manualEntry,
  fromRepo,
  pagesOf,
  RED_CI,
  INSIDE,
  OTHER_FILES,
  repoPath,
  shopView,
  solidContent,
  solidPlayground,
  toRepo,
  touchedFiles,
  whoseIs,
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
import { Chat, type ChatAttachment } from './apps/Chat';
import { Guide } from './apps/Guide';
import { normalizeUrl } from './apps/url';
import { Wiki } from './apps/Wiki';
import type { SessionStart } from './CourseSession';
import { Desktop } from './Desktop';
import { headOf, openPull, uncommitted, type WorkflowEvent } from '../simulators/workflow';
import { BrowserIcon, ProjectIcon } from './icons';
import type { OpenRequest, OpenTabs, PanelRequest } from './project';
import { useSimClock } from './simClock';
import { ApplySolution, HintPlaces } from './solid/HintAction';
import { mapProps } from './solid/mapProps';
import { SCREENS } from './shop/screens';
import { Screenshot } from './shop/Screenshot';
import { Refused, StoreSite, type StoreEnv } from './shop/StoreSite';
import { ProjectWindow } from './solid/ProjectWindow';
import { preparedPullRequest, stageOf } from './solid/pullRequest';
import { resultsOf } from './solid/results';
import { loadPlayground, loadWorkspace, PLAYGROUND_SLUG } from './solid/savedWorkspace';
import { WhatIfBox } from './solid/WhatIfBox';
import { newWorkspace, Workspace } from './solid/workspace';
import { storage } from './storage';
import type { AppContext, AppDefinition, DesktopNotification } from './types';
import { useMissions } from './useMissions';
import { CHAT_APP, GUIDE_APP, useCourseStory } from './useCourseStory';
import { PublishPanel } from './workflow/PublishPanel';
import { RepoSite, type People } from './workflow/RepoSite';
import { StatusBar } from './workflow/StatusBar';
import { Terminals } from './workflow/Terminals';

/*
 * The SOLID course's desktop: a repo that the player edits (Editor), the store that its code makes
 * and the pull requests that take it to production (Navegador), and the story around it. What is
 * said and asked comes from the chapter (src/chapters/solid), and what the code does, from the judge.
 */

const HINT_LEVELS = ['Pista', 'Dónde mirar', 'Solución explicada'];
const WIKI_SPACES = ['API', 'Plataforma', 'Producto', 'Soporte', 'Recursos humanos'];
const NO_DESK: MissionDesk = {};
const TICK_MS = 1_000;
/** Between a request that closes and the next one (script, P.2). */
const REST_MS = 8_000;

/** The store and the code side by side, and both usable from 1024 px on. */
const BROWSER_PLACE = { x: 0, y: 0, width: 0.39, height: 1 };
const PROJECT_PLACE = { x: 0.39, y: 0, width: 0.61, height: 1 };

const GUIDE_PLACE = { x: 0.01, y: 0.02, width: 0.7, height: 0.92 };

const STORE = LUMEN.sites.store;
const LOCAL = 'http://localhost:3000';
const REPO = `${LUMEN.sites.git}/lumen/lumen`;
const AUTHOR = LUMEN.user;
const PEOPLE: People = Object.fromEntries(
  Object.values(LUMEN.people).map(({ name, color, initials }) => [name, { color, initials }]),
);

/** Which store an address is of, and its page. Null: it is of none. */
function storeAt(url: string | null): { env: StoreEnv; path: string } | null {
  for (const [env, base] of [
    ['production', STORE],
    ['local', LOCAL],
  ] as const)
    if (url === base || url?.startsWith(`${base}/`)) return { env, path: url.slice(base.length) };
  return null;
}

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

  // The pages of the act: the judge runs the code for the orders that they show.
  const pages = useMemo(
    () => (playground ? [] : (content.pages[act.id] ?? [])),
    [playground, content, act.id],
  );
  const samples = useMemo(() => [...new Set(pages.flatMap(({ sample }) => sample ?? []))], [pages]);
  const desk = (missionId && desks[missionId]) || NO_DESK;

  const [workspace] = useState(() => {
    if (playground) {
      const saved = loadPlayground() ?? newWorkspace(solidPlayground.initialState());
      return new Workspace(PLAYGROUND_SLUG, saved, createJudge);
    }
    const world = act.initialState();
    const saved = missions.resume ? loadWorkspace(chapter.slug, world.act, state.seq) : null;
    const start = saved ?? newWorkspace(world, actStart(state.transcript));
    return new Workspace(chapter.slug, start, createJudge, { samples });
  });
  const work = useSyncExternalStore(workspace.subscribe, workspace.getState);
  const { world, view, local } = work;
  // What was bought in the notebook has its pages there, and nowhere else.
  const localPages = useMemo(
    () => [
      ...pages,
      ...world.placed.flatMap(pagesOf).map((page) => ({ ...page, only: 'local' as const })),
    ],
    [pages, world.placed],
  );

  // --- The story moves the project, and the project tells the story ------------------------------

  const lead = Object.values(LUMEN.people).find(({ id }) => id === content.lead)?.name ?? '';
  const [notices, setNotices] = useState<DesktopNotification[]>([]);
  const notify = useCallback(
    (notice: DesktopNotification) =>
      setNotices((all) => [...all.filter(({ id }) => id !== notice.id), notice]),
    [],
  );
  /** Goes to an address in the Browser. */
  const [browserRequest, setBrowserRequest] = useState<{ url: string; seq: number }>();
  const go = useCallback(
    (url: string) => setBrowserRequest((prev) => ({ url, seq: (prev?.seq ?? 0) + 1 })),
    [],
  );
  /** The address in view, and whether the Browser is. */
  const [address, setAddress] = useState<string | null>(null);
  const inView = useRef<string | null>(null);

  const report = useCallback(
    (events: LumenProjectEvent[]) => {
      for (const event of events) {
        const told = noticeOf(event as WorkflowEvent, lead);
        if (!told) continue;
        const { number, body } = told;
        const url = event.type === 'deployed' ? STORE : `${REPO}/pulls/${number}`;
        // Whoever is looking at the pull request sees it there.
        if (inView.current === `${REPO}/pulls/${number}`) continue;
        notify({
          id: `work-${event.type}-${number}-${workspace.getState().world.now}`,
          appId: 'navegador',
          title: `PR #${number} · lumen/lumen`,
          body,
          onOpen: () => go(url),
        });
      }
      if (!playground) reportEvents(events);
    },
    [playground, reportEvents, lead, notify, go, workspace],
  );
  const { answers, fired } = state;
  useEffect(() => {
    workspace.connect({ report, mission: missionId, samples, review: desk.review, answers, fired });
  }, [workspace, report, missionId, samples, desk.review, answers, fired]);

  // Before the judge opens: a mission that began has to be in the world it is asked about.
  useEffect(() => {
    if (!playground) workspace.applyEffects(state.transcript);
    workspace.look();
  }, [workspace, playground, state.transcript, state.act, samples]);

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
    if (!activeFile || !projectOnScreen) return;
    // The missions name the files as the judge does.
    const path = activeFile.startsWith(INSIDE) ? activeFile.slice(INSIDE.length) : activeFile;
    report([{ type: 'project.opened', path }]);
  }, [activeFile, projectOnScreen, missionId, report]);

  const [openRequest, setOpenRequest] = useState<OpenRequest>();
  const requests = useRef(0);
  const openPlace = useCallback(
    (place: { file: string; line?: number; column?: number }, ctx: AppContext) => {
      requests.current += 1;
      setOpenRequest({ ...place, file: repoPath(place.file), seq: requests.current });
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

  // --- Editor ----------------------------------------------------------------------------------------

  const files = useMemo(() => ({ ...world.files, ...world.drafts }), [world.files, world.drafts]);
  const { release } = world;
  /** As the editor has them: with the paths of the repo. */
  const code = useMemo(
    () => ({
      files: toRepo(files),
      saved: toRepo(world.files),
      start: toRepo(world.before),
      lastWorking: toRepo(world.lastGood),
    }),
    [files, world.files, world.before, world.lastGood],
  );
  const committed = useMemo(() => headOf(release), [release]);
  const changed = useMemo(
    () => uncommitted(release, code.files).files.length,
    [release, code.files],
  );
  const onChange = useCallback(
    (next: Parameters<typeof workspace.write>[0]) => workspace.write(fromRepo(next)),
    [workspace],
  );
  const [panelRequest, setPanelRequest] = useState<PanelRequest>();
  const showPanel = useCallback(
    (panel: PanelRequest['panel']) =>
      setPanelRequest((prev) => ({ panel, seq: (prev?.seq ?? 0) + 1 })),
    [],
  );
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

  // --- Navegador ------------------------------------------------------------------------------------

  const browserOnScreen = onScreen.includes('navegador');
  useEffect(() => {
    inView.current = browserOnScreen ? address : null;
  }, [browserOnScreen, address]);
  // A page in view counts for the mission that is open, even if it was there when it began.
  const shown = storeAt(address);
  const shownEnv = shown?.env;
  const shownPath = shown?.path || '/';
  const isServed =
    shownEnv === 'production' ||
    (shownEnv === 'local' && world.isLocalUp && (local !== null || shownPath === '/'));
  // And again when what was saved changes the store: they are looking at another thing.
  useEffect(() => {
    if (shownEnv && isServed && browserOnScreen)
      report([{ type: 'page.opened', env: shownEnv, path: shownPath }]);
  }, [shownEnv, shownPath, isServed, browserOnScreen, missionId, report, local]);

  const wiki = useMemo<Site[]>(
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
  const bookmarks = useMemo(
    () => [
      { title: 'Lumen', url: STORE, color: '#c2600f' },
      { title: 'Lumen en local', url: LOCAL, color: '#5a3b9c' },
      { title: 'Pull requests', url: `${REPO}/pulls`, color: '#24323f' },
      ...wiki.map(({ url, color }, i) => (i === 0 ? { title: 'Wiki', url, color } : url)),
    ],
    [wiki],
  );
  const onLoad = useCallback(
    (url: string) => {
      const site = wiki.find((one) => normalizeUrl(one.url) === normalizeUrl(url));
      if (site) report([{ type: 'wiki.opened', url: site.url }]);
    },
    [wiki, report],
  );
  const siteAt = (url: string, ctx: AppContext) => {
    const store = storeAt(url);
    if (store) {
      const { env, path } = store;
      const isLocal = env === 'local';
      if (isLocal && !world.isLocalUp)
        return { title: 'localhost:3000', content: <Refused host="localhost:3000" /> };
      const here = isLocal ? localPages : pages;
      const page = here.find((one) => one.path === path);
      const answer = isLocal ? local : work.production;
      const placed = isLocal ? world.placed : [];
      return {
        title: `${isLocal ? 'Local · ' : ''}${page?.label ?? 'Lumen'}`,
        color: isLocal ? '#5a3b9c' : '#c2600f',
        content: (
          <StoreSite
            env={env}
            path={path}
            pages={here}
            view={page ? shopView(page, answer?.judgement.orders ?? [], placed) : null}
            trouble={
              work.judge === 'failed' ? 'failed' : isLocal && work.isStuck ? 'stuck' : undefined
            }
            isBehind={isLocal && (view?.judgement.errors.length ?? 0) > 0}
            refreshing={isLocal && work.running}
            onGo={(to, next) => go(`${to === 'local' ? LOCAL : STORE}${next}`)}
            onBuy={isLocal ? workspace.buy : undefined}
            onRetry={workspace.load}
            onOpenPlace={(place) => openPlace(place, ctx)}
          />
        ),
      };
    }
    if (url === LUMEN.sites.git || url === REPO || url.startsWith(`${REPO}/`)) {
      const path = url.startsWith(REPO) ? url.slice(REPO.length) : '';
      const number = /^\/pulls\/(\d+)$/.exec(path)?.[1];
      return {
        title: number ? `PR #${number} · lumen/lumen` : 'lumen/lumen',
        color: '#24323f',
        content: (
          <RepoSite
            release={release}
            path={path}
            people={PEOPLE}
            changed={changed}
            onGo={(to) => go(`${REPO}${to}`)}
            onOpenPr={openPr}
            onAnswer={workspace.answerReview}
            onMerge={workspace.merge}
            template={desk.pullTemplate}
            whenRed={RED_CI}
            afterApproval={(number) => {
              const whatIf = world.whatIfs[number];
              return whatIf && <WhatIfBox whatIf={whatIf} />;
            }}
            onChanges={() => {
              if (changed > 0) showPanel('changes');
              ctx.openApp('proyecto');
            }}
          />
        ),
      };
    }
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(url)
      ? { title: 'localhost', content: <Refused host="localhost" /> }
      : null;
  };
  const openPr = (about: { title: string; description: string }) => {
    const number = workspace.openPr({ ...about, author: AUTHOR, reviewer: lead });
    if (number !== undefined) go(`${REPO}/pulls/${number}`);
  };
  const openLink = (url: string, ctx: AppContext) => {
    go(url);
    onLoad(url);
    ctx.openApp('navegador');
  };

  // --- The story: chat, notifications, Primer Día ----------------------------------------------------

  const story = useCourseStory({
    chapter,
    missions,
    company: LUMEN,
    lead: content.lead,
    world,
    resetWorld,
    manualEntry,
    stepApps: content.stepApps,
    welcome: 'Tu primer día: la lista de lo que hay para hacer está en Primer Día.',
    rest: {
      ms: REST_MS,
      title: 'Leé lo que te escribieron',
      goal: 'Está en la Charla. Cuando lo leas, llega lo que sigue.',
      // Tickets do not come one after another: the day goes on. Whoever is already on it stays.
      onEnd: () => {
        const began = state.events
          .slice(state.missionStart)
          .some(({ type }) => type === 'project.saved');
        if (!desk.arrivesAt || began) return;
        const day = new Date(clock.now()).toISOString().slice(0, 10);
        clock.advanceTo(Date.parse(`${day}T${desk.arrivesAt}:00Z`));
      },
    },
    end: { line: content.end, catalog: 'Volver al catálogo', playground: 'Ir al Playground' },
    playground: playground
      ? { manual: solidPlayground.manual, welcome: solidPlayground.welcome }
      : undefined,
    // Its code is Act 5's: before that, it would give everything away.
    onPlayground:
      PLAYGROUND_ACT !== undefined && state.act >= PLAYGROUND_ACT ? onPlayground : undefined,
    onLogout,
    restartOnOpen,
    fromOtherTab,
  });
  /** Nothing of a request is suggested before it comes. */
  const arrived = story.isResting ? NO_DESK : desk;
  const { onFocusChange: storyFocus, onVisibleChange: storyVisible } = story.desktop;
  const onFocusChange = useCallback(
    (app: string | null) => {
      storyFocus(app);
      if (app === lastFocus.current) return;
      lastFocus.current = app;
      if (app) wentTo(app as AppId);
    },
    [storyFocus, wentTo],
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
  const openedFiles = useMemo(
    () =>
      new Set(
        state.events.flatMap((event) => (event.type === 'project.opened' ? [event.path] : [])),
      ),
    [state.events],
  );
  const map = useMemo(
    () => mapProps({ world, view }, layers, openedFiles),
    [world, view, layers, openedFiles],
  );

  const attachmentOf = (id: string): ChatAttachment | undefined => {
    const file = content.attachments[id];
    if (!file) return undefined;
    const { name, alt, device = 'phone' } = file;
    return { name, alt, ...SCREENS[device], picture: <Screenshot file={file} /> };
  };

  // The code is ready, or there is none to write, and the mission waits for an answer.
  const waitsForAnswer =
    !playground &&
    !desk.pullRequest &&
    story.chat.conversations.some(({ question }) => question?.open === true);
  const waitingNote = waitsForAnswer ? 'Falta tu respuesta en la Charla.' : undefined;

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
            ¿Ya cambiaste otras cosas y no era por ahí? En el Editor, «Volver atrás» y «Deshacer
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
      name: 'Editor',
      icon: ProjectIcon,
      defaultSize: { width: 820, height: 640 },
      defaultFrame: PROJECT_PLACE,
      onDesktop: true,
      pinned: true,
      render: (ctx) => (
        <div className="solid-app">
          <ProjectWindow
            workspace={workspace}
            state={work}
            closed={work.undo?.mission !== missionId || (!playground && state.actDone)}
            teamVersion={!playground && state.act > 1 && !state.actDone && isUntouched(world)}
            pull={pull || null}
            code={{
              ...results,
              ...(waitingNote && results.summary && results.status.kind === 'ok'
                ? { summary: `${results.summary} ${waitingNote}` }
                : {}),
              ...code,
              baseline: committed,
              others: OTHERS,
              inside: INSIDE,
              ...(work.tabs ? { initialTabs: work.tabs } : {}),
              ...(openRequest ? { openRequest } : {}),
              panelRequest,
              onChange,
              onSave: workspace.run,
              onRestore: (to) =>
                to === 'start' ? workspace.restartMission() : workspace.restoreLastGood(),
              onSearch: (text) => report([{ type: 'project.searched', text }]),
              onTabsChange,
              publish: (
                <PublishPanel
                  release={release}
                  changed={changed}
                  example={arrived.commitExample}
                  branch={arrived.branch}
                  template={arrived.pullTemplate}
                  problems={
                    results.status.kind === 'problems'
                      ? 'En tu máquina hay problemas. Lo podés subir, pero el CI va a dar rojo.'
                      : results.status.kind === 'unsaved'
                        ? 'Hay cambios sin guardar: se guardan con el commit.'
                        : undefined
                  }
                  onPublish={(message, branch) => {
                    workspace.publish(message, branch, AUTHOR);
                    const open = openPull(workspace.getState().world.release);
                    if (!open) return;
                    go(`${REPO}/pulls/${open.number}`);
                    ctx.openApp('navegador');
                  }}
                  onOpenPr={(about) => {
                    openPr(about);
                    ctx.openApp('navegador');
                  }}
                  onShowPr={(number) => {
                    go(`${REPO}/pulls/${number}`);
                    ctx.openApp('navegador');
                  }}
                />
              ),
              terminal: (isAsked) => (
                <Terminals
                  terminals={workspace.terminals}
                  focused={isAsked && ctx.focused}
                  onAdd={workspace.addTerminal}
                />
              ),
              foot: (
                <StatusBar
                  release={release}
                  changed={changed}
                  isLocalUp={world.isLocalUp}
                  onChanges={() => showPanel('changes')}
                  onTerminal={() => showPanel('terminal')}
                  onLocal={() => openLink(LOCAL, ctx)}
                  onPr={(number) => openLink(`${REPO}/pulls/${number}`, ctx)}
                  onProduction={() => openLink(STORE, ctx)}
                />
              ),
            }}
          />
        </div>
      ),
    },
    {
      id: 'navegador',
      name: 'Navegador',
      icon: BrowserIcon,
      defaultSize: { width: 900, height: 600 },
      defaultFrame: BROWSER_PLACE,
      onDesktop: true,
      pinned: true,
      render: (ctx) => (
        <Browser
          company={LUMEN.name}
          sites={wiki}
          bookmarks={bookmarks}
          request={browserRequest}
          onLoad={onLoad}
          onShow={setAddress}
          renderOther={(url) => siteAt(url, ctx)}
        />
      ),
    },
    {
      ...CHAT_APP,
      render: (ctx) => (
        <Chat
          {...story.chat}
          placeholder="Acá aparecen tus respuestas"
          waitingText="Vas a poder responder cuando lo hayas mirado."
          onOpenLink={(url) => openLink(url, ctx)}
          attachmentOf={attachmentOf}
        />
      ),
    },
    {
      ...GUIDE_APP,
      // The map goes from left to right. On the left, the notifications do not cover its buttons.
      defaultSize: { width: 960, height: 640 },
      defaultFrame: GUIDE_PLACE,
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
              <ProjectMap {...map} inside={INSIDE} onOpen={(file) => openPlace({ file }, ctx)} />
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
      notifications={[...story.desktop.notifications, ...notices]}
      onDismissNotification={(id) => {
        story.desktop.onDismissNotification(id);
        setNotices((all) => all.filter((one) => one.id !== id));
      }}
      apps={apps}
      showUtc={showUtc}
      initial={layout.map((id) => ({ id }))}
      onFocusChange={onFocusChange}
      onVisibleChange={onVisibleChange}
      onUseApp={onUseApp}
    />
  );
}

const OTHERS = { files: OTHER_FILES, why: whoseIs };

/** What the desktop says of the player's change while they look at something else. */
function noticeOf(event: WorkflowEvent, lead: string): { number: number; body: string } | null {
  switch (event.type) {
    case 'ci.finished':
      return event.ok
        ? null
        : { number: event.number, body: 'El CI dio rojo. En la PR está el log con el motivo.' };
    case 'review.changesRequested':
      return { number: event.number, body: `${lead} pidió cambios en tu PR.` };
    case 'review.asked':
      return event.where === 'pr'
        ? { number: event.number, body: `${lead} te hizo una pregunta en tu PR.` }
        : null;
    case 'review.approved':
      return { number: event.number, body: `${lead} aprobó tu PR.` };
    case 'deployed':
      return { number: event.number, body: 'Tu cambio ya está en producción.' };
    default:
      return null;
  }
}
