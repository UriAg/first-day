/**
 * The player's project while the course is open: the world, what is being asked to the judge and
 * the answers that the windows show. It lives outside React: a keystroke, an answer that arrives
 * and an effect of the story change it at once, and the engine always sees the last one.
 *
 * Everything that changes the world goes through `src/chapters/solid/world.ts`. What the engine
 * hears comes after the change (`report`).
 */
import {
  answerPr,
  applyCi,
  applyEffect,
  applyJudged,
  applyRed,
  applySolution,
  ciRequest,
  decidePullRequest,
  EMAILS,
  fromRepo,
  hasDrafts,
  hearAnswers,
  isJudged,
  judgeRequest,
  notAskedFor,
  openPr,
  openPullRequest,
  OTHER_FILES,
  passTime,
  publish,
  PULL_REQUESTS,
  restartMission,
  restoreLastGood,
  setFiles,
  solution,
  undoRestore,
  save,
  buy,
  orderPath,
  purchaseOf,
  turnLocal,
  toRepo,
  type JudgeRequest,
  type Judgement,
  type LumenProjectEvent,
  type Reviewer,
  type SolidJudge,
  type SolidWorld,
  type TeamSolution,
} from '../../chapters/solid';
import type { Entry } from '../../engine';
import type { Project } from '../../simulators/typescript/project';
import {
  DevTerminal,
  mergePull,
  reviewAgain,
  type Checked,
  type DevHost,
} from '../../simulators/workflow';
import type { OpenTabs, TestCount } from '../project';
import { count, nameOf } from '../project/text';
import { saveWorkspace, type SavedWorkspace } from './savedWorkspace';

/** What the store and the map draw: the last answer there is about a version of the code. */
interface View {
  judgement: Judgement;
  /** What it was asked about. */
  key: string;
  /** The purchases of the notebook that it has, with their amounts. */
  placed: string;
}

/** What the last way out left, and how to take it back. */
export interface Undo {
  what: 'last-good' | 'mission' | 'solution' | 'red';
  /** The mission it was for. */
  mission: string | null;
  /** What the player had, and what was put in its place. */
  before: Project;
  after: Project;
}

/** What the workspace has to know of the story, besides the world. */
export interface Story {
  /** Tells the engine what happened, once the world has it. */
  report: (events: LumenProjectEvent[]) => void;
  /** The mission that is open: whose answer the next one is. */
  mission: string | null;
  /** The orders that the pages of the act show, by their id. */
  samples: readonly string[];
  /** Who decides on the pull request of this mission. */
  review: Reviewer | undefined;
  /** The questions of the act that were answered, by id. */
  answers: Readonly<Record<string, string>>;
}

export interface WorkspaceState extends SavedWorkspace {
  /** The compiler and the checks: they are heavy, and come after the desktop opens. */
  judge: 'loading' | 'ready' | 'failed';
  /** The player's save that is being tried. */
  running: boolean;
  /** Of the saved code: the map. */
  view: View | null;
  /** What the notebook's store shows: the last saved code that compiles. */
  local: View | null;
  /** Of the deployed code. */
  production: View | null;
  /** The code in the notebook never ended. */
  isStuck: boolean;
  /** The last save closed its mission: what it gave is in view until the next one. */
  justClosed: boolean;
  undo: Undo | null;
  /** The browser has no room for the project. */
  unsaved: boolean;
}

const SAVE_MS = 400;

type Moved = { world: SolidWorld; events: LumenProjectEvent[] };

export const newWorkspace = (world: SolidWorld, effectSeq = 0): SavedWorkspace => ({
  world,
  effectSeq,
  answer: null,
  settled: world.save,
  asked: null,
  compared: [],
  tabs: null,
  terminals: [],
});

export class Workspace {
  private state: WorkspaceState;
  private readonly listeners = new Set<() => void>();
  private judge: SolidJudge | null = null;
  /** Goes up when the project is another one: an answer about the one before is ignored. */
  private epoch = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** What was asked to look at, so that it is not asked twice. */
  private looking: string | null = null;
  private lookingAtLocal: string | null = null;
  private lookingAtProduction: string | null = null;
  /** The commit that the CI is trying. */
  private ciOf: string | null = null;
  /** A save is with the judge now. */
  private asking = false;
  private readonly trying = new Set<string>();

  private story: Story = {
    report: () => undefined,
    mission: null,
    samples: [],
    review: undefined,
    answers: {},
  };
  /** The terminals of the project's window. They go on while the window is closed. */
  private shells: DevTerminal[] = [];

  constructor(
    private readonly slug: string,
    saved: SavedWorkspace,
    private readonly createJudge: () => SolidJudge,
    story: Partial<Story> = {},
  ) {
    this.story = { ...this.story, ...story };
    this.state = {
      ...saved,
      judge: 'loading',
      running: false,
      view: null,
      local: null,
      production: null,
      isStuck: false,
      justClosed: false,
      undo: null,
      unsaved: false,
    };
    this.bringTerminals();
    const judged = saved.answer?.judged;
    const asked = this.samples.join();
    const isAboutThese =
      judged?.status === 'done' &&
      judged.save === saved.world.save &&
      judged.orders.map(({ id }) => id).join() === asked;
    if (isAboutThese) this.state = { ...this.state, ...this.seen(judged, this.key, '') };
  }

  getState = (): WorkspaceState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(change: Partial<WorkspaceState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  connect(story: Story): void {
    this.story = story;
    // A question that the reviewer asked in the chat may have been answered now.
    this.tell(hearAnswers(this.state.world, story.answers));
  }

  private report(events: LumenProjectEvent[]): void {
    this.story.report(events);
  }

  private get samples(): readonly string[] {
    return this.story.samples.length > 0 ? this.story.samples : this.state.world.orders;
  }

  // --- Opening and closing ---

  open(): void {
    this.judge = this.createJudge();
    this.load();
  }

  /** Brings the judge, again if it failed, and goes on with what was waiting for it. */
  load = (): void => {
    const { judge } = this;
    if (!judge) return;
    this.set({ judge: 'loading' });
    judge.load().then(
      () => {
        if (this.judge !== judge) return;
        this.set({ judge: 'ready' });
        // A reload in the middle of a save: its answer still has to come.
        if (this.state.asked === this.state.world.save && !this.asking) this.ask();
        else this.look();
        this.runCi();
        for (const [id, decision] of Object.entries(this.state.world.pullRequests)) {
          if (decision !== 'open' && !this.state.compared.includes(id)) this.compare(id);
        }
      },
      () => this.failed(judge),
    );
  };

  private failed(judge: SolidJudge): void {
    if (this.judge !== judge) return;
    this.forgetAsked();
    this.set({ judge: 'failed', running: false });
  }

  private forgetAsked(): void {
    this.looking = null;
    this.lookingAtLocal = null;
    this.lookingAtProduction = null;
    this.ciOf = null;
    this.asking = false;
  }

  close(): void {
    this.persist();
    this.judge?.dispose();
    this.judge = null;
    this.forgetAsked();
    this.trying.clear();
  }

  // --- Saving ---

  /** Now, and not in a moment. */
  persist = (): void => {
    clearTimeout(this.timer);
    this.timer = undefined;
    const { world, effectSeq, answer, settled, asked, compared, tried, tabs } = this.state;
    const saved = saveWorkspace(this.slug, {
      world,
      effectSeq,
      answer,
      settled,
      asked,
      compared,
      ...(tried ? { tried } : {}),
      tabs,
      terminals: this.shells.map((terminal) => terminal.save()),
    });
    if (saved === this.state.unsaved) this.set({ unsaved: !saved });
  };

  private persistSoon(): void {
    this.timer ??= setTimeout(this.persist, SAVE_MS);
  }

  setTabs = (tabs: OpenTabs): void => {
    this.state = { ...this.state, tabs };
    this.persistSoon();
  };

  /** The story's time goes on, and with it the CI, the reviewer and the deploy. */
  tick(now: number): void {
    const { release } = this.state.world;
    const moved = passTime(this.state.world, now);
    if (moved.world.release !== release) {
      this.set({ world: moved.world });
      this.persist();
      this.report(moved.events);
      this.look();
    } else {
      // Nothing in the windows depends on the time alone, so nobody is told.
      this.state = { ...this.state, world: moved.world };
    }
  }

  // --- Writing ---

  /** The whole project as the editor has it: each keystroke, and files created or gone. */
  write = (next: Project): void => {
    const { world } = this.state;
    const kept = Object.entries(world.files).filter(([path]) => path in next);
    const gone = kept.length < Object.keys(world.files).length;
    const files = gone ? setFiles(world, Object.fromEntries(kept)) : world;
    const drafts = Object.entries(next).filter(([path, text]) => files.files[path] !== text);
    this.set({ world: { ...files, drafts: Object.fromEntries(drafts) }, undo: null });
    this.persistSoon();
  };

  /** «Guardar»: the files go to the disk, and the notebook tries them. */
  run = (): void => {
    if (this.state.running) return;
    const { world } = this.state;
    for (const path of Object.keys(world.drafts)) this.devLog(`[api] Cambió ${nameOf(path)}\n`);
    this.set({ world: save(world), undo: null });
    this.ask();
    if (this.state.judge === 'failed') this.load();
  };

  /** Asks about the files as they are. The answer goes to the world, and then to the engine. */
  private ask(): void {
    const { judge, epoch } = this;
    const { world } = this.state;
    if (!judge) return;
    const { key, placed } = this;
    this.asking = true;
    this.set({ running: true, asked: world.save, justClosed: false });
    this.persist();
    judge.ask(this.request(), { replaces: 'save' }).then(
      (result) => {
        // Closed, or it is about files that are not there any more.
        if (this.judge !== judge || epoch !== this.epoch) return;
        this.asking = false;
        const next = applyJudged(this.state.world, world.save, result);
        const { judged } = next.world;
        if (next.events.length === 0 || !judged) {
          if (this.state.asked === world.save) this.set({ running: false, asked: null });
          return;
        }
        this.set({
          world: next.world,
          answer: { judged, mission: this.story.mission },
          settled: world.save,
          running: false,
          asked: null,
          isStuck: judged.status !== 'done',
        });
        if (judged.status === 'done') this.set(this.seen(judged, key, placed));
        this.persist();
        this.devLog(
          judged.status !== 'done'
            ? '[api] El código no terminaba nunca.\n'
            : judged.errors.length > 0
              ? `[api] No compila: ${count(judged.errors.length, 'error', 'errores')} de tipos. Sigo con la versión anterior.\n`
              : '[api] Listo: la página se recargó.\n',
        );
        this.report(next.events);
        this.look();
      },
      () => this.failed(judge),
    );
  }

  // --- What the windows show without anybody saving ---

  private get key(): string {
    const { save, step, act } = this.state.world;
    return [act, save, step, ...this.samples].join(' ');
  }

  /** The purchases of the notebook, as a text: the code of the player may charge them another way. */
  private get placed(): string {
    return this.state.world.placed.map(({ id, discount, total }) => [id, discount, total]).join();
  }

  private get localKey(): string {
    const { act, served } = this.state.world;
    return [act, served.save, ...this.samples].join(' ');
  }

  private request(): JudgeRequest {
    const { world } = this.state;
    return { ...judgeRequest(world), orders: this.samples, placed: world.placed };
  }

  /** The notebook's store goes on with what it had while the code does not compile. */
  private seen(judgement: Judgement, key: string, placed: string): Partial<WorkspaceState> {
    const { world } = this.state;
    const view = { judgement, key, placed };
    const isServed =
      judgement.errors.length === 0 && key === this.key && world.served.save === world.save;
    return { view, ...(isServed ? { local: { ...view, key: this.localKey } } : {}) };
  }

  /** The store of the notebook, when the last answer is not about it. */
  private lookAtLocal(): void {
    const { judge, epoch, localKey: key, placed } = this;
    const { world, local } = this.state;
    const of = `${key} ${placed}`;
    if (local?.key === key && local.placed === placed) return this.lookAtProduction();
    if (!judge || this.lookingAtLocal === of) return;
    this.lookingAtLocal = of;
    const request = { ...this.request(), files: world.served.files, step: null };
    judge.ask(request, { replaces: 'local' }).then(
      (result) => {
        if (this.judge !== judge || epoch !== this.epoch || this.lookingAtLocal !== of) return;
        this.lookingAtLocal = null;
        if (result?.status === 'done')
          this.set({ local: { judgement: result.answer, key, placed } });
        // It could not be tried: the next save asks again.
        else return this.lookAtProduction();
        this.lookAtLocal();
      },
      () => this.failed(judge),
    );
  }

  /** «Comprar», in the notebook: the page of the new order, or null if the code broke. */
  buy = (sample: string): string | null => {
    const { world, local } = this.state;
    const purchase = purchaseOf(sample, local?.judgement.orders ?? []);
    if (!purchase) return null;
    const next = buy(world, purchase);
    this.set({ world: next.world });
    this.persist();
    this.devLog(`[api] Pedido ${next.id} creado\n`);
    this.look();
    return orderPath(next.id);
  };

  /** The pages of production: the deployed code, which most of the time is not the notebook's. */
  private lookAtProduction(): void {
    const { judge, epoch } = this;
    const { world, view, production } = this.state;
    const { files, sha } = world.release.production;
    const key = [world.act, sha, ...this.samples].join(' ');
    if (!judge || production?.key === key || this.lookingAtProduction === key) return;
    const deployed = fromRepo(files);
    const isTheSame =
      view?.key === this.key &&
      Object.keys(deployed).length === Object.keys(world.files).length &&
      Object.entries(deployed).every(([path, text]) => world.files[path] === text);
    if (isTheSame) return this.set({ production: { judgement: view.judgement, key, placed: '' } });
    this.lookingAtProduction = key;
    const request = { ...this.request(), files: deployed, step: null, placed: [] };
    judge.ask(request, { replaces: 'production' }).then(
      (result) => {
        if (this.judge !== judge || epoch !== this.epoch || this.lookingAtProduction !== key)
          return;
        this.lookingAtProduction = null;
        if (result?.status === 'done')
          this.set({ production: { judgement: result.answer, key, placed: '' } });
        this.lookAtProduction();
      },
      () => this.failed(judge),
    );
  }

  /**
   * The orders and the map of the code as it is, when no save has given them: a mission begins, or
   * the course opens. The engine does not hear of it: the player did not try anything.
   */
  look = (): void => {
    const { judge, epoch, key } = this;
    const { world, view, answer, running } = this.state;
    if (!judge || running || this.looking === key) return;
    // With the notebook's answer at hand, production may need none of its own.
    if (view?.key === key) return this.lookAtLocal();
    // The last save never ended: it would not end now either.
    if (
      answer &&
      answer.judged.status !== 'done' &&
      isJudged({ ...world, judged: answer.judged })
    ) {
      if (!this.state.isStuck) this.set({ isStuck: true });
      return this.lookAtLocal();
    }
    this.looking = key;
    const { placed } = this;
    judge.ask({ ...this.request(), step: null }, { replaces: 'look' }).then(
      (result) => {
        if (this.judge !== judge || epoch !== this.epoch || this.looking !== key) return;
        this.looking = null;
        if (this.key !== key) return this.look();
        if (result?.status === 'done') this.set(this.seen(result.answer, key, placed));
        this.lookAtLocal();
      },
      () => this.failed(judge),
    );
  };

  // --- The story ---

  /** The effects of the transcript that the world does not have yet, in order. */
  applyEffects(transcript: readonly Entry[]): void {
    const fresh = transcript.flatMap((entry) =>
      entry.kind === 'effect' && entry.seq > this.state.effectSeq ? [entry] : [],
    );
    const last = fresh.at(-1);
    if (!last) return;
    let { world, settled } = this.state;
    const { answer } = this.state;
    const closes = fresh.some(({ effect }) => effect.startsWith('step:'));
    const justClosed = closes && answer?.judged.status === 'done' && answer.judged.passes;
    for (const { effect } of fresh) {
      const next = applyEffect(world, effect);
      // The files that the story adds are not a change of the player's.
      if (settled === world.save) settled = next.save;
      world = next;
    }
    this.set({ world, settled, effectSeq: last.seq, ...(closes ? { justClosed } : {}) });
    this.persist();
  }

  /**
   * The project of the start of an act. It may be called while React draws, which reads it at once:
   * nobody is told, and `look` comes after.
   */
  reset(world: SolidWorld, effectSeq: number): void {
    this.epoch += 1;
    this.forgetAsked();
    this.state = {
      ...this.state,
      ...newWorkspace(world, effectSeq),
      running: false,
      view: null,
      local: null,
      production: null,
      isStuck: false,
      justClosed: false,
      undo: null,
    };
    this.bringTerminals();
  }

  /** The Playground's «Volver a empezar»: as `reset`, from a click. */
  restart(world: SolidWorld): void {
    this.reset(world, 0);
    this.set({});
    this.persist();
    this.look();
  }

  // --- Ways out: each one tells the engine and tries what it left ---

  private move(moved: Moved, what?: Undo['what']): void {
    const { files, drafts } = this.state.world;
    const undo = what && {
      what,
      mission: this.story.mission,
      before: { ...files, ...drafts },
      after: moved.world.files,
    };
    this.set({ world: moved.world, undo: undo ?? null });
    this.report(moved.events);
    this.ask();
  }

  restoreLastGood = (): void => this.move(restoreLastGood(this.state.world), 'last-good');

  restartMission = (): void => this.move(restartMission(this.state.world), 'mission');

  /** With `redFirst`, the first time it puts only the test that fails. */
  applySolution = ({ id, redFirst }: TeamSolution): void => {
    const { world } = this.state;
    if (redFirst && !world.red) this.move(applyRed(world, id), 'red');
    else this.move(applySolution(world, id), 'solution');
  };

  /**
   * Takes back the last way out. Once it closed its mission nobody offers it: the player's old code
   * would come back into the next one, with what was solved broken again.
   */
  undo = (): void => {
    const { undo, world } = this.state;
    if (!undo) return;
    const back = undoRestore(world);
    if (back) this.move(back);
  };

  dismissUndo = (): void => this.set({ undo: null });

  // --- From the notebook to production ---

  private tell({ world, events }: Moved): void {
    if (events.length === 0) return;
    this.set({ world });
    this.persist();
    this.report(events);
  }

  /** «Commit y push»: what is written is saved first. */
  publish = (message: string, branch: string | undefined, author: string): void => {
    if (hasDrafts(this.state.world)) {
      this.set({ world: save(this.state.world), undo: null });
      this.ask();
    }
    // What the last way out left is in the commit now.
    this.set({ undo: null });
    this.tell(publish(this.state.world, { message, author, ...(branch ? { branch } : {}) }));
    this.runCi();
  };

  openPr = (about: Parameters<typeof openPr>[1]): number | undefined => {
    this.tell(openPr(this.state.world, about));
    this.runCi();
    return this.state.world.release.pulls.at(-1)?.number;
  };

  answerReview = (option: string): void => {
    const { world, events } = answerPr(this.state.world, option);
    // A wrong answer is no news for the story, and its reply has to be seen.
    this.set({ world });
    this.persist();
    if (events.length > 0) this.report(events);
  };

  merge = (): void => {
    const { world } = this.state;
    this.set({ world: { ...world, release: mergePull(world.release, world.now) } });
    this.persist();
  };

  askReviewAgain = (): void => {
    const { world } = this.state;
    this.set({ world: { ...world, release: reviewAgain(world.release, world.now) } });
    this.persist();
    this.runCi();
  };

  /** Asks what the version of the pull request gives. Its steps go on with the clock. */
  private runCi(): void {
    const { judge, epoch } = this;
    const asked = ciRequest(this.state.world);
    if (!judge || !asked || this.ciOf === asked.sha) return;
    this.ciOf = asked.sha;
    judge.ask(asked.request, { replaces: 'ci' }).then(
      (result) => {
        if (this.judge !== judge || epoch !== this.epoch || this.ciOf !== asked.sha) return;
        this.ciOf = null;
        if (!result) return;
        const { review = notAskedFor, answers } = this.story;
        this.set({ world: applyCi(this.state.world, asked.sha, result, review, answers) });
        this.persist();
        // Another push came meanwhile.
        this.runCi();
      },
      () => this.failed(judge),
    );
  }

  // --- The terminals ---

  get terminals(): readonly DevTerminal[] {
    return this.shells;
  }

  private bringTerminals(): void {
    this.shells.forEach((one) => one.dispose());
    const saved = this.state.terminals;
    this.shells = saved.length
      ? saved.map((one) => new DevTerminal(this.host, one))
      : [new DevTerminal(this.host)];
    // Whoever ran it is gone: the environment is too.
    const { world } = this.state;
    if (world.isLocalUp && !this.shells.some(({ runsDev }) => runsDev))
      this.state = { ...this.state, world: turnLocal(world, false) };
  }

  addTerminal = (): void => {
    this.shells = [...this.shells, new DevTerminal(this.host)];
    this.set({});
    this.persistSoon();
  };

  private devLog(text: string): void {
    for (const terminal of this.shells) terminal.devLog(text);
  }

  private readonly host: DevHost = {
    disk: () => ({ ...OTHER_FILES, ...toRepo(this.state.world.files) }),
    own: () => toRepo(this.state.world.files),
    release: () => this.state.world.release,
    apply: (release, events) => {
      this.set({ world: { ...this.state.world, release } });
      this.persist();
      if (events.length > 0) this.report([...events]);
      this.runCi();
    },
    now: () => this.state.world.now,
    check: () => this.check(),
    isRunning: () => this.state.world.isLocalUp,
    setRunning: (isLocalUp) => {
      this.set({ world: turnLocal(this.state.world, isLocalUp) });
      this.persist();
      this.report([{ type: isLocalUp ? 'local.started' : 'local.stopped' }]);
      this.look();
    },
    author: { name: 'dev', email: 'dev@lumen.example' },
    emails: EMAILS,
  };

  /** What the disk gives, for the terminal. */
  private async check(): Promise<Checked> {
    const { judge } = this;
    if (!judge) throw new Error('The course was closed');
    const asked = await judge.ask({ ...judgeRequest(this.state.world), step: null, orders: [] });
    if (!asked) throw new Error('The judge gave no answer');
    return asked.status === 'done'
      ? {
          status: 'done',
          inside: 'api/',
          errors: asked.answer.errors,
          tests: asked.answer.tests.files,
        }
      : { status: asked.status };
  }

  // --- The pull requests of the story ---

  openPullRequest = (id: string): void => this.tell(openPullRequest(this.state.world, id));

  decide = (id: string, decision: 'merged' | 'closed'): void => {
    this.tell(decidePullRequest(this.state.world, id, decision));
    this.compare(id);
  };

  /** Tries the next request on both versions, and only then shows what it cost. */
  private compare(id: string): void {
    const { judge, epoch } = this;
    const next = PULL_REQUESTS[id]?.next;
    if (!judge || !next || this.trying.has(id)) return;
    this.trying.add(id);
    const { act } = this.state.world;
    const tries = [next.merged, next.closed].map((one) => {
      const files = solution(one);
      return judge.ask({ files, before: files, act, step: null, red: null, orders: [] });
    });
    // Both are the team's, with their costs known: without a judge there is still what to compare.
    void Promise.allSettled(tries).then(([merged, closed]) => {
      this.trying.delete(id);
      if (this.judge !== judge || epoch !== this.epoch) return;
      const tests = {
        ...countOf('merged', merged),
        ...countOf('closed', closed),
      };
      this.set({
        compared: [...this.state.compared, id],
        tried: { ...this.state.tried, [id]: tests },
      });
      this.persist();
      this.report([{ type: 'pr.compared', id }]);
    });
  }
}

/** How many tests of a version passed. Nothing, if it could not be tried. */
function countOf(
  side: 'merged' | 'closed',
  tried: PromiseSettledResult<Awaited<ReturnType<SolidJudge['ask']>>> | undefined,
): Partial<Record<'merged' | 'closed', TestCount>> {
  if (tried?.status !== 'fulfilled' || tried.value?.status !== 'done') return {};
  const all = tried.value.answer.tests.files.flatMap(({ tests }) => tests);
  const passed = all.filter(({ status }) => status === 'passed').length;
  return all.length === 0 ? {} : { [side]: { passed, total: all.length } };
}

/** Something changed since the last answer, or since the start if there is none. */
export const hasChanges = ({ world, settled }: WorkspaceState): boolean =>
  hasDrafts(world) || world.save !== settled;
