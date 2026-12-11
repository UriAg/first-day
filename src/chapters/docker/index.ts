/**
 * Executable content of the Docker chapter, derived from chapters/docker/script.md.
 * See docs/architecture/technical-design.md §5.
 */
import type { Chapter } from '../../engine';
import type { DockerWorld } from '../../simulators/docker';
import { act1 } from './acts/act1';
import { act2 } from './acts/act2';
import { act3 } from './acts/act3';
import { act4 } from './acts/act4';
import { act5 } from './acts/act5';
import { act6 } from './acts/act6';
import { act7 } from './acts/act7';
import { act8 } from './acts/act8';
import { act9 } from './acts/act9';
import { prologue } from './acts/prologue';
import type { LumenEvent } from './events';
import { dockerPlayground } from './playground';

export const DOCKER_CHAPTER = 'docker';

export const dockerChapter: Chapter<DockerWorld, LumenEvent> = {
  slug: DOCKER_CHAPTER,
  title: 'Docker',
  // Reactions that wait (M2.3's nudges, the store being down) count the server's simulated time.
  clock: (world) => world.now,
  acts: [prologue, act1, act2, act3, act4, act5, act6, act7, act8, act9],
  playground: dockerPlayground,
};

export { MANUAL, manualEntry, type ManualEntry } from './manual';
export {
  WIKI_EFFECTS,
  WIKI_ONBOARDING_URL,
  WIKI_PAGES,
  editedAgo,
  isWikiEffect,
  wikiEditLine,
  wikiEditsFor,
  wikiSource,
  type WikiEdit,
} from './wiki';
export {
  BROWSER_AGENT,
  BROWSER_ERRORS,
  PROD01_NAME,
  browseServer,
  isServerUrl,
  storeProduct,
  parseUrl,
  type ServerPage,
} from './browser';
export {
  PLAYGROUND_IDEAS,
  PLAYGROUND_INTRO,
  PLAYGROUND_RUN_ATTACHED,
  dockerPlayground,
  dockerPlayground5,
  dockerPlayground8,
  dockerPlayground9,
  newerPlayground,
  playgroundAt,
  playgroundOpen,
  playgroundMilestone,
  type DockerPlayground,
  type PlaygroundMilestone,
} from './playground';
export {
  lucia,
  type BrowserOutcome,
  type DesktopEvent,
  type LumenEvent,
  type ServedBy,
} from './events';
export { lumenMap, type LumenMapInput } from './map';
export { serverFiles } from './world/files';
export { stagingFor } from './world/act6';
export { PROD_SUDOER, prodSudoer } from './world/act8';
export {
  COMPOSE_PATH,
  ENV_PATH,
  WORLD_EFFECTS,
  applyEffect,
  applyWorldEffect,
  readFile,
} from './world/effects';
export { lumenBuildHooks } from './apps/build';

/**
 * The act that comes next in the script but is not implemented yet. Act 9 is the chapter's last
 * (script, section 12): there is none, so the label is the chapter's end (see `CHAPTER_END`).
 * Act 8's card names Act 9 (P9-9): the desktop takes the next act's title.
 */
export const NEXT_ACT_SOON = 'Volver al catálogo';

/**
 * Primer Día's card after Act 9, the chapter's end (script, section 12, "Act close": the
 * engine's `state.finished`): a closing line and three buttons.
 */
export const CHAPTER_END = {
  line: 'Terminaste «Primer día en Lumen».',
  review: 'Repasar el Manual',
  playground: 'Ir al Playground',
  catalog: 'Volver al catálogo',
} as const;

/** Every act is implemented: the chapter ends with its last act (Act 9). */
export const isLastAct = (index: number): boolean => index === dockerChapter.acts.length - 1;
