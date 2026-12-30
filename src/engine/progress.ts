/**
 * Progress in localStorage, with a versioned schema (technical design §3.4).
 *
 * What is saved is the engine state without the world: on return, the world is rebuilt from the
 * act's snapshot (plus a replay of the act's lines, which the caller saves in `replay`).
 */
import { missionsOf, type EngineState } from './engine';
import type { Chapter, EngineEvent } from './types';

export const PROGRESS_VERSION = 1;
export const PROGRESS_KEY = 'primer-dia.progress';

export type SavedEngine<E extends EngineEvent> = Omit<EngineState<unknown, E>, 'initial'>;

export interface ChapterProgress<E extends EngineEvent> {
  engine: SavedEngine<E>;
  /** Lines the user ran in the act, so the caller can rebuild the world. */
  replay: string[];
  /** Simulated time, so the clock does not go back. */
  now: number;
}

interface ProgressFile {
  version: number;
  chapters: Record<string, ChapterProgress<EngineEvent>>;
}

/** The part of `Storage` used, so tests can pass a fake. */
export type ProgressStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function readFile(storage: ProgressStorage): ProgressFile | null {
  const raw = storage.getItem(PROGRESS_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ProgressFile>;
    if (parsed.version !== PROGRESS_VERSION || typeof parsed.chapters !== 'object') return null;
    return parsed as ProgressFile;
  } catch {
    return null;
  }
}

export type LoadResult<E extends EngineEvent> =
  | { status: 'none' }
  /** Saved with another schema version: it was discarded and the user should be told. */
  | { status: 'reset' }
  | { status: 'ok'; progress: ChapterProgress<E> };

export function loadProgress<E extends EngineEvent>(
  storage: ProgressStorage,
  slug: string,
): LoadResult<E> {
  const raw = storage.getItem(PROGRESS_KEY);
  if (!raw) return { status: 'none' };
  const file = readFile(storage);
  if (!file) {
    storage.removeItem(PROGRESS_KEY);
    return { status: 'reset' };
  }
  const progress = file.chapters[slug];
  return progress ? { status: 'ok', progress: progress as ChapterProgress<E> } : { status: 'none' };
}

export function saveProgress<W, E extends EngineEvent>(
  storage: ProgressStorage,
  slug: string,
  state: EngineState<W, E>,
  replay: string[],
  now: number,
): void {
  const file = readFile(storage) ?? { version: PROGRESS_VERSION, chapters: {} };
  const engine: Partial<EngineState<W, E>> = { ...state };
  delete engine.initial;
  file.chapters[slug] = { engine: engine as SavedEngine<EngineEvent>, replay, now };
  try {
    storage.setItem(PROGRESS_KEY, JSON.stringify(file));
  } catch {
    // Full or blocked storage: the game goes on, it just will not survive a refresh.
  }
}

export function clearProgress(storage: ProgressStorage, slug: string): void {
  const file = readFile(storage);
  if (!file) return;
  const chapters = Object.fromEntries(Object.entries(file.chapters).filter(([k]) => k !== slug));
  storage.setItem(PROGRESS_KEY, JSON.stringify({ ...file, chapters }));
}

/**
 * The saved engine, back with its act's snapshot. A saved act that no longer exists (the content
 * changed) starts the chapter over.
 */
export function restoreEngine<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  saved: SavedEngine<E>,
): EngineState<W, E> | null {
  const act = chapter.acts[saved.act];
  if (!act) return null;
  if (saved.mission > missionsOf(act).length) return null;
  // The course was finished, and it has more acts now: the next one can start.
  const finished = saved.finished && saved.act >= chapter.acts.length - 1;
  return { ...saved, finished, initial: act.initialState() };
}
