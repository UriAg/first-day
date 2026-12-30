/**
 * Generic mission engine: acts, missions, conditions, hints and progress.
 * It knows no concrete simulator. See docs/architecture/technical-design.md §3.
 */
export type * from './types';
export type * from './mapModel';
export { actParts } from './actTitle';
export { all, answered, any, happened, not, world } from './conditions';
export { inChannel, sayIn } from './channel';
export {
  answer,
  blocked,
  context,
  createEngine,
  currentAct,
  currentMission,
  guard,
  actManual,
  isCorrect,
  missionsOf,
  optionsOf,
  nextAct,
  observe,
  goalOf,
  pendingQuestion,
  requestHint,
  restartAct,
  revealed,
  moreHints,
  shownHints,
  stepsOf,
  startAct,
  type EngineState,
  type Entry,
} from './engine';
export {
  PROGRESS_KEY,
  PROGRESS_VERSION,
  clearProgress,
  loadProgress,
  restoreEngine,
  saveProgress,
  type ChapterProgress,
  type LoadResult,
  type ProgressStorage,
} from './progress';
