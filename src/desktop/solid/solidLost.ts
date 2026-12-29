import { solidChapter, type LumenProjectEvent, type SolidChapter } from '../../chapters/solid';
import { currentAct, loadProgress, restoreEngine } from '../../engine';
import { storage } from '../storage';
import { loadWorkspace } from './savedWorkspace';

/**
 * The progress is in the middle of an act where the player already changed the code, and that code
 * is not saved (no room, a crash before saving, or erased).
 */
export function solidLost(chapter: SolidChapter = solidChapter): boolean {
  const store = storage();
  if (!store) return false;
  const loaded = loadProgress<LumenProjectEvent>(store, chapter.slug);
  if (loaded.status !== 'ok') return false;
  const state = restoreEngine(chapter, loaded.progress.engine);
  // With the act closed, the next one starts from its own project.
  if (!state || state.actDone || state.finished) return false;
  const changed = state.events.some(
    (event) =>
      event.type === 'project.restored' ||
      (event.type === 'project.saved' && event.touched.length > 0),
  );
  const { act } = currentAct(chapter, state).initialState();
  return changed && !loadWorkspace(chapter.slug, act, state.seq);
}
