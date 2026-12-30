/**
 * Plays a chapter in Node as the desktop does it: the engine, the world, and the real judge in a
 * thread. Each action answers with what the characters said because of it.
 *
 *     const play = playChapter(solidChapter, { judge });
 *     play.write('src/cart/cart-summary.ts', (text) => text.replace('…', '…'));
 *     expect(await play.save()).toEqual(['caro: …']);
 *     expect(await play.publish()).toEqual(['caro: …']); // up to production, if it is approved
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
import {
  answerPr,
  applyCi,
  ciRequest,
  hearAnswers,
  notAskedFor,
  openPr,
  publish,
  type Reviewer,
} from '../publishing';
import { mergePull, openPull } from '../../../simulators/workflow';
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
  passTime,
  restartMission,
  restoreLastGood,
  save,
  setFiles,
  turnLocal,
  undoRestore,
  type SolidWorld,
} from '../world';

export type { SolidChapter };
type State = EngineState<SolidWorld, LumenProjectEvent>;

export function playChapter(
  chapter: SolidChapter,
  {
    judge,
    act = 0,
    reviewers = {},
  }: {
    judge: SolidJudge;
    act?: number;
    /** By the mission's id: the ones of `SolidContent.desks`. */
    reviewers?: Readonly<Record<string, { review?: Reviewer }>>;
  },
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

  /** The clock goes on, a second at a time, as on the desktop. */
  const wait = (ms: number) =>
    saying(() => {
      for (let left = ms; left > 0; left -= 1000) {
        const passed = passTime(world, world.now + Math.min(1000, left));
        const heard = hearAnswers(passed.world, state.answers);
        world = heard.world;
        state = observe(chapter, state, world, [...passed.events, ...heard.events]);
        applyEffects();
      }
    });
  /** The CI tries what was pushed, and the reviewer reads it, unless something happens before. */
  const reviewed = async (then = () => wait(40_000)): Promise<string[]> => {
    const asked = ciRequest(world);
    if (!asked) return [];
    const result = await judge.ask(asked.request);
    if (!result) throw new Error('The judge did not answer');
    const review = reviewers[currentMission(chapter, state)?.id ?? '']?.review ?? notAskedFor;
    world = applyCi(world, asked.sha, result, review, state.answers);
    return then();
  };

  return {
    get world() {
      return world;
    },
    /** The open pull request, or the last one. */
    get pull() {
      const { pulls } = world.release;
      return openPull(world.release) ?? pulls.at(-1);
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
    /** «Guardar»: it is tried in the notebook. */
    save() {
      world = save(world);
      return judgeNow();
    },
    /** Saves, commits, pushes and opens the pull request if there is none: up to the verdict. */
    async publish(message = 'api: un cambio') {
      world = save(world);
      const said = await judgeNow();
      const pushed = publish(world, { message, author: 'dev' });
      world = pushed.world;
      said.push(...emit(...pushed.events));
      if (!openPull(world.release)) {
        const about = { title: message, description: '', author: 'dev', reviewer: 'Marina' };
        const opened = openPr(world, about);
        world = opened.world;
        said.push(...emit(...opened.events));
      }
      return [...said, ...(await reviewed())];
    },
    /** `publish`, up to when the CI has its answer: the clock has not moved yet. */
    async push(message = 'api: un cambio') {
      world = save(world);
      const said = await judgeNow();
      const pushed = publish(world, { message, author: 'dev' });
      world = pushed.world;
      said.push(...emit(...pushed.events));
      const about = { title: message, description: '', author: 'dev', reviewer: 'Marina' };
      const opened = openPr(world, about);
      world = opened.world;
      said.push(...emit(...opened.events));
      return [...said, ...(await reviewed(() => []))];
    },
    /** «Mergear en main», and the deploy. */
    merge() {
      world = { ...world, release: mergePull(world.release, world.now) };
      return wait(40_000);
    },
    /** The store of the notebook goes up, or down. */
    local(isUp = true) {
      world = turnLocal(world, isUp);
      return emit({ type: isUp ? 'local.started' : 'local.stopped' });
    },
    /** That conversation is in front, and its last message arrived. */
    read: (who: string) => emit({ type: 'chat.read', with: who }),
    /** Answers the question that the reviewer left in the pull request. */
    answerReview(option: string) {
      const next = answerPr(world, option);
      world = next.world;
      return [...emit(...next.events), ...wait(40_000)];
    },
    /** A page of the store comes into view. */
    visit: (path: string, env: 'production' | 'local' = 'production') =>
      emit({ type: 'page.opened', env, path }),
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
    /** The whole game, to go on from there as many times as it takes. */
    keep: () => JSON.stringify({ world, state, appliedSeq }),
    goBack(kept: string) {
      ({ world, state, appliedSeq } = JSON.parse(kept) as {
        world: SolidWorld;
        state: State;
        appliedSeq: number;
      });
    },
    wait,
    nextAct: () =>
      saying(() => {
        state = nextAct(chapter, state);
        world = state.initial;
      }),
  };
}
