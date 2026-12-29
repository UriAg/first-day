import { dockerChapter, stagingFor } from '../chapters/docker';
import { currentAct, loadProgress, restoreEngine } from '../engine';
import type { LumenEvent } from '../chapters/docker/events';
import { loadServer, stagingSlugOf } from './serverState';
import { storage } from './storage';

/** The Prologue and Act 1 only look at the server: there is nothing of the user's to lose. */
const READ_ONLY_ACTS = new Set(['prologue', 'act1']);

/**
 * The saved progress is in the middle of an act, and the server it stands on is not saved (the
 * browser had no room, crashed before saving, or it was erased): the act would go on over its
 * first snapshot, without what the user did.
 */
export function serverLost(): boolean {
  const store = storage();
  if (!store) return false;
  const { slug } = dockerChapter;
  const loaded = loadProgress<LumenEvent>(store, slug);
  if (loaded.status !== 'ok') return false;
  const state = restoreEngine(dockerChapter, loaded.progress.engine);
  // With the act closed, the next one starts from its own snapshot.
  if (!state || state.actDone || state.finished) return false;
  const act = currentAct(dockerChapter, state);
  if (READ_ONLY_ACTS.has(act.id)) return false;
  // In its first mission, only if the user already ran something on a server.
  const ranOnServer = state.events.some((e) => e.type === 'shell.line' && e.host !== undefined);
  if (state.mission === 0 && !ranOnServer) return false;
  if (!loadServer(slug, state.act, state.seq)) return true;
  return !!stagingFor(act.id) && !loadServer(stagingSlugOf(slug), state.act, state.seq);
}
