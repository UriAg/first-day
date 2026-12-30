/**
 * The player's project in localStorage: what they wrote, saved or not, and where the course stands
 * on it. Apart from the engine's progress, under its own key and version.
 */
import type { Judged, SolidWorld } from '../../chapters/solid';
import type { OpenTabs, PullRequestTests } from '../project';
import type { SavedTerminal } from '../../simulators/workflow';
import { storage } from '../storage';

/** 3: the world has what the notebook serves, and what was bought in it. */
const VERSION = 3;
const key = (slug: string) => `primer-dia.project.${slug}`;

/** What the last save gave. It stays in view when the next mission begins. */
export interface Answer {
  judged: Judged;
  /** The mission it was for. */
  mission: string | null;
}

export interface SavedWorkspace {
  world: SolidWorld;
  /** Seq of the last effect of the transcript that the world already has. */
  effectSeq: number;
  answer: Answer | null;
  /** The save that has nothing pending: with another one in the world, something changed since. */
  settled: number;
  /** A save that was asked and had no answer yet. */
  asked: number | null;
  /** Pull requests whose comparison was already seen. */
  compared: readonly string[];
  /** By pull request, the tests of its two versions. A save from before this has none. */
  tried?: Readonly<Record<string, PullRequestTests>>;
  tabs: OpenTabs | null;
  terminals: readonly SavedTerminal[];
}

/**
 * The saved project of an act, or null. `seq` is the progress's last one: a project that already
 * has effects past it is of some other progress (reset, replaced). The Prologue and Act 1 share
 * their world, which is why the act is the world's.
 */
export function loadWorkspace(slug: string, act: string, seq: number): SavedWorkspace | null {
  try {
    const raw = storage()?.getItem(key(slug));
    if (!raw) return null;
    const { version, ...saved } = JSON.parse(raw) as { version?: number } & SavedWorkspace;
    if (version !== VERSION || saved.world?.act !== act || !(saved.effectSeq <= seq)) return null;
    return saved;
  } catch {
    return null;
  }
}

/** The Playground's project is saved apart from the acts'. It has no effects, and one world. */
export const PLAYGROUND_SLUG = 'solid-playground';
export const loadPlayground = () => loadWorkspace(PLAYGROUND_SLUG, 'act5', Infinity);

/** False when there was no room. */
export function saveWorkspace(slug: string, saved: SavedWorkspace): boolean {
  const store = storage();
  if (!store) return false;
  // The answers can be asked again; the code cannot.
  const light: SavedWorkspace = {
    ...saved,
    world: {
      ...saved.world,
      judged: null,
      reviewed: null,
      replaced: null,
      replacedRelease: null,
    },
    answer: null,
  };
  for (const one of [saved, light]) {
    try {
      store.setItem(key(slug), JSON.stringify({ version: VERSION, ...one }));
      return true;
    } catch {
      // Without the answers it may fit.
    }
  }
  // An older one would pass as good, under a progress that went on.
  forgetWorkspace(slug);
  return false;
}

export function forgetWorkspace(slug: string): void {
  try {
    storage()?.removeItem(key(slug));
  } catch {
    // Nothing to forget.
  }
}
