/**
 * Executable content of the Docker chapter, derived from chapters/docker/script.md.
 * See docs/architecture/technical-design.md §5.
 */
import type { Chapter } from '../../engine';
import type { DockerWorld } from '../../simulators/docker';
import { act1 } from './acts/act1';
import { prologue } from './acts/prologue';
import type { LumenEvent } from './events';

export const DOCKER_CHAPTER = 'docker';

export const dockerChapter: Chapter<DockerWorld, LumenEvent> = {
  slug: DOCKER_CHAPTER,
  title: 'Docker',
  acts: [prologue, act1],
};

export { MANUAL, manualEntry, type ManualEntry } from './manual';
export { WIKI_ONBOARDING_URL, WIKI_PAGES } from './wiki';
export { lucia, type DesktopEvent, type LumenEvent } from './events';
export { lumenMap, type LumenMapInput } from './map';

/** The act that comes next in the script but is not implemented yet. */
export const NEXT_ACT_SOON = 'Acto 2 — Error en el checkout';
