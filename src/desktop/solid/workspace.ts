/**
 * The player's project while the course is open: the world, what is being asked to the judge and
 * the answers that the windows show. It lives outside React: a keystroke, an answer that arrives
 * and an effect of the story change it at once, and the engine always sees the last one.
 *
 * Everything that changes the world goes through `src/chapters/solid/world.ts`. What the engine
 * hears comes after the change (`report`).
 */
import {
  applyEffect,
  applyJudged,
  applyRed,
  applySolution,
  decidePullRequest,
  hasDrafts,
  isJudged,
  judgeRequest,
  openPullRequest,
  PULL_REQUESTS,
  restartMission,
  restoreLastGood,
  setFiles,
  solution,
  undoRestore,
  save,
  type Judgement,
  type LumenProjectEvent,
  type SolidJudge,
  type SolidWorld,
  type TeamSolution,
} from '../../chapters/solid';
import type { Entry } from '../../engine';
import type { Project } from '../../simulators/typescript/project';
import type { OpenTabs, TestCount } from '../project';
import { saveWorkspace, type SavedWorkspace } from './savedWorkspace';

/** What the orders and the map draw: the last answer there is about the code. */
interface View {
  judgement: Judgement;
  /** What it was asked about. */
  key: string;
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

/** What the save that closed a mission gave: in view until the player gets to the next request. */
export type Solved = Pick<Judgement, 'orders'> & { earlier: Judgement | null };

export interface WorkspaceState extends SavedWorkspace {
  /** The compiler and the checks: they are heavy, and come after the desktop opens. */
  judge: 'loading' | 'ready' | 'failed';
  /** The player's save that is being tried. */
  running: boolean;
  view: View | null;
  /** The view of the save before, for what changed. */
  earlier: Judgement | null;
  solved: Solved | null;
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
  /** A save is with the judge now. */
  private asking = false;
  private readonly trying = new Set<string>();

  /** Tells the engine what happened, once the world has it. */
  private report: (events: LumenProjectEvent[]) => void = () => undefined;
  /** The mission that is open: whose answer the next one is. */
  private mission: string | null = null;

  constructor(
    private readonly slug: string,
    saved: SavedWorkspace,
    private readonly createJudge: () => SolidJudge,
  ) {
    this.state = {
      ...saved,
      judge: 'loading',
      running: false,
      view: null,
      earlier: null,
      solved: null,
      undo: null,
      unsaved: false,
    };
    const judged = saved.answer?.judged;
    // An answer that closed its mission is not about the orders of the one that is open.
    const asked = saved.world.orders.join();
    const isAboutThese =
      judged?.status === 'done' &&
      judged.save === saved.world.save &&
      judged.orders.map(({ id }) => id).join() === asked;
    if (isAboutThese) {
      this.state.view = { judgement: judged, key: this.key };
    }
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

  connect(report: (events: LumenProjectEvent[]) => void, mission: string | null): void {
    this.report = report;
    this.mission = mission;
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
        for (const [id, decision] of Object.entries(this.state.world.pullRequests)) {
          if (decision !== 'open' && !this.state.compared.includes(id)) this.compare(id);
        }
      },
      () => this.failed(judge),
    );
  };

  private failed(judge: SolidJudge): void {
    if (this.judge !== judge) return;
    this.looking = null;
    this.asking = false;
    this.set({ judge: 'failed', running: false });
  }

  close(): void {
    this.persist();
    this.judge?.dispose();
    this.judge = null;
    this.asking = false;
    this.looking = null;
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

  /** The story's time goes on. Nothing in the windows depends on it, so nobody is told. */
  tick(now: number): void {
    this.state = { ...this.state, world: { ...this.state.world, now } };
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

  /** «Guardar y probar». */
  run = (): void => {
    if (this.state.running) return;
    this.set({ world: save(this.state.world), undo: null });
    this.ask();
    if (this.state.judge === 'failed') this.load();
  };

  /** Asks about the files as they are. The answer goes to the world, and then to the engine. */
  private ask(): void {
    const { judge, epoch } = this;
    const { world } = this.state;
    if (!judge) return;
    const { key } = this;
    this.asking = true;
    this.set({ running: true, asked: world.save, solved: null });
    this.persist();
    judge.ask(judgeRequest(world), { replaces: 'save' }).then(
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
          answer: { judged, mission: this.mission },
          settled: world.save,
          running: false,
          asked: null,
          ...(judged.status === 'done' ? this.seen(judged, key) : {}),
        });
        this.persist();
        this.report(next.events);
      },
      () => this.failed(judge),
    );
  }

  // --- What the windows show without anybody saving ---

  private get key(): string {
    const { save, step, act, orders } = this.state.world;
    return [act, save, step, ...orders].join(' ');
  }

  private seen(judgement: Judgement, key: string): Partial<WorkspaceState> {
    const { view } = this.state;
    const sameCode = view?.key.split(' ')[1] === key.split(' ')[1];
    return {
      view: { judgement, key },
      // Against the last version that worked: one that did not compile changed everything.
      earlier: sameCode || !view?.judgement.works ? this.state.earlier : view.judgement,
    };
  }

  /**
   * The orders and the map of the code as it is, when no save has given them: a mission begins, or
   * the course opens. The engine does not hear of it: the player did not try anything.
   */
  look = (): void => {
    const { judge, epoch, key } = this;
    const { world, view, answer, running } = this.state;
    if (!judge || running || view?.key === key || this.looking === key) return;
    // The last save never ended: it would not end now either.
    if (answer && answer.judged.status !== 'done' && isJudged({ ...world, judged: answer.judged }))
      return;
    this.looking = key;
    judge.ask({ ...judgeRequest(world), step: null }, { replaces: 'look' }).then(
      (result) => {
        if (this.judge !== judge || epoch !== this.epoch || this.looking !== key) return;
        this.looking = null;
        if (this.key !== key) return this.look();
        if (result?.status === 'done') this.set(this.seen(result.answer, key));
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
    const { answer, view, earlier } = this.state;
    // The next mission brings its own orders: what the player has just fixed must be seen first.
    const judged = answer?.judged;
    const closes = fresh.some(({ effect }) => effect.startsWith('step:'));
    const solved =
      closes && judged?.status === 'done' && judged.passes && view?.judgement === judged
        ? { orders: judged.orders, earlier }
        : null;
    for (const { effect } of fresh) {
      const next = applyEffect(world, effect);
      // The files that the story adds are not a change of the player's.
      if (settled === world.save) settled = next.save;
      world = next;
    }
    this.set({ world, settled, effectSeq: last.seq, ...(closes ? { solved } : {}) });
    this.persist();
  }

  /** The player got to the next request: its orders come in. */
  release = (): void => {
    if (this.state.solved) this.set({ solved: null });
  };

  /**
   * The project of the start of an act. It may be called while React draws, which reads it at once:
   * nobody is told, and `look` comes after.
   */
  reset(world: SolidWorld, effectSeq: number): void {
    this.epoch += 1;
    this.looking = null;
    this.asking = false;
    this.state = {
      ...this.state,
      ...newWorkspace(world, effectSeq),
      running: false,
      view: null,
      earlier: null,
      solved: null,
      undo: null,
    };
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
      mission: this.mission,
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

  // --- Pull requests ---

  private tell({ world, events }: Moved): void {
    if (events.length === 0) return;
    this.set({ world });
    this.persist();
    this.report(events);
  }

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
