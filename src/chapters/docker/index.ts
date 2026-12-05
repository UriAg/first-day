/**
 * Executable content of the Docker chapter, derived from chapters/docker/script.md.
 * See docs/architecture/technical-design.md §5.
 */
import type { Chapter } from '../../engine';
import type { DockerWorld } from '../../simulators/docker';
import { act1 } from './acts/act1';
import { act2 } from './acts/act2';
import { prologue } from './acts/prologue';
import type { LumenEvent } from './events';

export const DOCKER_CHAPTER = 'docker';

export const dockerChapter: Chapter<DockerWorld, LumenEvent> = {
  slug: DOCKER_CHAPTER,
  title: 'Docker',
  // Reactions that wait (M2.3's nudges, the store being down) count the server's simulated time.
  clock: (world) => world.now,
  acts: [prologue, act1, act2],
};

export { MANUAL, manualEntry, type ManualEntry } from './manual';
export { WIKI_ONBOARDING_URL, WIKI_PAGES } from './wiki';
export { lucia, type DesktopEvent, type LumenEvent } from './events';
export { lumenMap, type LumenMapInput } from './map';
export { serverFiles } from './world/files';
export { ENV_PATH, WORLD_EFFECTS, applyEffect, readFile } from './world/effects';

/** The act that comes next in the script but is not implemented yet. */
export const NEXT_ACT_SOON = 'Acto 3 — Una noche movida';
