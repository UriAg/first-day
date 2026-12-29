/**
 * Plays a chapter in Node as the desktop does it: the engine, the world, and the real judge in a
 * thread. Each action answers with what the characters said because of it.
 *
 *     const play = playChapter(solidChapter, { judge });
 *     play.write('src/cart/cart-summary.ts', (text) => text.replace('…', '…'));
 *     expect(await play.save()).toEqual(['caro: …']);
 */
import {
  answer,
  createEngine,
  currentMission,
  goalOf,
  nextAct,
  observe,
  pendingQuestion,
  requestHint,
  shownHints,
  startAct,
  type EngineState,
} from '../../../engine';
import type { SolidChapter } from '../content';
import type { LumenProjectEvent } from '../events';
import type { Project } from '../../../simulators/typescript';
import type { SolidJudge } from '../judge';
import { projectMap } from '../map';
import type { SolutionId, StepId } from '../project';
import {
  applyEffect,
  applyJudged,
  applyRed,
  applySolution,
  decidePullRequest,
  edit,
  judgeRequest,
  openPullRequest,
  restartMission,
  restoreLastGood,
  save,
  setFiles,
  undoRestore,
  type SolidWorld,
} from '../world';

export type { SolidChapter };
type State = EngineState<SolidWorld, LumenProjectEvent>;

export function playChapter(
  chapter: SolidChapter,
  { judge, act = 0 }: { judge: SolidJudge; act?: number },
) {
  let state: State =
    act === 0 ? createEngine(chapter) : startAct(chapter, createEngine(chapter), act);
  let world = state.initial;
  let appliedSeq = 0;

  /** The changes that the story made to the world, in the order of the transcript. */
  const applyEffects = () => {
    for (const entry of state.transcript) {
      if (entry.seq <= appliedSeq) continue;
      appliedSeq = entry.seq;
      if (entry.kind === 'effect') world = applyEffect(world, entry.effect);
    }
  };
  applyEffects();

  /** Runs something that moves the engine, and gives the lines it caused: `nico: Eso.` */
  const saying = (move: () => void): string[] => {
    const from = state.transcript.length;
    move();
    applyEffects();
    return state.transcript
      .slice(from)
      .flatMap((entry) => (entry.kind === 'message' ? [`${entry.from}: ${entry.text}`] : []));
  };
  const emit = (...events: LumenProjectEvent[]) =>
    saying(() => {
      state = observe(chapter, state, world, events);
    });

  const judgeNow = async (): Promise<string[]> => {
    const asked = world.save;
    const result = await judge.ask(judgeRequest(world));
    const next = applyJudged(world, asked, result);
    world = next.world;
    return emit(...next.events);
  };
  const restore = async (next: { world: SolidWorld; events: LumenProjectEvent[] } | null) => {
    if (!next) throw new Error('There is nothing to take back');
    world = next.world;
    return [...emit(...next.events), ...(await judgeNow())];
  };

  return {
    get world() {
      return world;
    },
    get state() {
      return state;
    },
    get mission() {
      return currentMission(chapter, state)?.id;
    },
    get goal() {
      return goalOf(chapter, state, world);
    },
    get question() {
      return pendingQuestion(chapter, state, world);
    },
    get map() {
      return projectMap(world);
    },
    /** Every line so far. */
    get chat() {
      return state.transcript.flatMap((entry) =>
        entry.kind === 'message' ? [`${entry.from}: ${entry.text}`] : [],
      );
    },

    emit,
    open: (path: string) => emit({ type: 'project.opened', path }),
    search: (text: string) => emit({ type: 'project.searched', text }),
    /** Writes without saving. The change must change something: a test must not pass by accident. */
    write(path: string, text: string | ((now: string) => string)) {
      const now = world.drafts[path] ?? world.files[path] ?? '';
      const next = typeof text === 'string' ? text : text(now);
      if (next === now) throw new Error(`Nothing changed in ${path}`);
      world = edit(world, path, next);
    },
    /** Writes a whole project, as a player who reached that code by hand. */
    bring(files: Project) {
      const kept = Object.entries(world.files).filter(([path]) => path in files);
      if (kept.length < Object.keys(world.files).length)
        world = setFiles(world, Object.fromEntries(kept));
      for (const [path, text] of Object.entries(files)) world = edit(world, path, text);
    },
    remove(path: string) {
      world = setFiles(
        world,
        Object.fromEntries(Object.entries(world.files).filter(([name]) => name !== path)),
      );
    },
    /** «Guardar y probar». */
    save() {
      world = save(world);
      return judgeNow();
    },
    answer: (question: string, option: string) =>
      saying(() => {
        state = answer(chapter, state, world, question, option);
      }),
    /** Asks for one more hint, and gives the ones in view. */
    hint(): string[] {
      state = requestHint(chapter, state);
      return shownHints(chapter, state, world);
    },
    solution: (id: SolutionId) => restore(applySolution(world, id)),
    /** The first half of a solution: only its test, failing. */
    red: (id: SolutionId) => restore(applyRed(world, id)),
    lastGood: () => restore(restoreLastGood(world)),
    restart: () => restore(restartMission(world)),
    undo: () => restore(undoRestore(world)),
    openPullRequest(id: StepId) {
      const next = openPullRequest(world, id);
      world = next.world;
      return emit(...next.events);
    },
    /** «Mergear» or «Cerrar». */
    decide(id: StepId, decision: 'merged' | 'closed') {
      const next = decidePullRequest(world, id, decision);
      world = next.world;
      return emit(...next.events);
    },
    /** Both versions were tried, and the comparison is in view. */
    compare: (id: StepId) => emit({ type: 'pr.compared', id }),
    /** The course closed and opened again: only what can be saved is left. */
    reload() {
      world = JSON.parse(JSON.stringify(world)) as SolidWorld;
      state = JSON.parse(JSON.stringify(state)) as State;
    },
    /** The clock goes on, a second at a time, as on the desktop. */
    wait: (ms: number) =>
      saying(() => {
        for (let left = ms; left > 0; left -= 1000) {
          world = { ...world, now: world.now + Math.min(1000, left) };
          state = observe(chapter, state, world, []);
          applyEffects();
        }
      }),
    nextAct: () =>
      saying(() => {
        state = nextAct(chapter, state);
        world = state.initial;
      }),
  };
}
