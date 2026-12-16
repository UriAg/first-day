/**
 * The Playground (script, section 4, "Playground"; principle 17): the same prod-01 from the
 * canonical end of Act 3 (Wednesday 09:30), outside the story. No missions, hints, reactions or
 * guards; the Map fully revealed; every Manual entry from the Prologue to Act 3; the Wiki already
 * updated (W1–W4). The desktop runs it from this definition and saves its server apart from the
 * acts' progress.
 */
import {
  currentAct,
  type Chapter,
  type EngineEvent,
  type EngineState,
  type Playground,
} from '../../engine';
import type { DockerWorld } from '../../simulators/docker';
import { MANUAL } from './manual';
import { ALL_WIKI_EFFECTS, MVP_WIKI_EFFECTS, WIKI_EFFECTS } from './wiki';
import { PLAYGROUND_ID } from './world/files';
import { PLAYGROUND_START, playgroundWorld } from './world/act3';
import { PLAYGROUND5_ID, PLAYGROUND5_START, playground5World } from './world/act6';
import { PLAYGROUND8_ID, PLAYGROUND8_START, playground8World } from './world/act8';
import { PLAYGROUND9_ID, PLAYGROUND9_START, playground9Prod } from './world/playground9';

/** Primer Día's strip on entering (dismissible). */
export const PLAYGROUND_INTRO =
  'Playground: el mismo prod-01, sin misiones. Probá lo que quieras: acá nada llega a los clientes. Si algo queda roto, «Reiniciar el servidor» lo deja como al final del Acto 3.';

/** The ideas strip, below the first one (dismissible). */
export const PLAYGROUND_IDEAS =
  'Ideas para probar: `docker compose down` y mirá el Mapa · un `docker run -m 50m` que se quede sin memoria · `-p 127.0.0.1:8081:80`';

/**
 * The strip the first time a `docker run` without `-d` holds the Terminal in the Playground
 * (characters are silent there; in M3.5 Lucía says it). Script, section 7, `run` variants.
 */
export const PLAYGROUND_RUN_ATTACHED =
  'Sin `-d`, el contenedor quedó pegado a la terminal. `Ctrl+C` lo frena.';

export type DockerPlayground = Playground<DockerWorld> & {
  id: string;
  /** The act whose canonical end it starts from (D126). */
  milestone: PlaygroundMilestone;
  /** Its clock's start: the snapshot's time. */
  start: number;
};

/** The acts whose end opens a Playground (D126): Act 3's, Act 5's, Act 8's, then Act 9's (D190). */
export type PlaygroundMilestone = 3 | 5 | 8 | 9;

export const dockerPlayground: DockerPlayground = {
  /** Its server's files and saved state go by this id (`serverFiles(PLAYGROUND_ID)`). */
  id: PLAYGROUND_ID,
  milestone: 3,
  start: PLAYGROUND_START,
  initialState: playgroundWorld,
  manual: MANUAL.filter((e) => e.act <= 3).map((e) => e.id),
  // The whole Map: every box, the project frame, the `.env` node and Act 3's pieces.
  mapLayers: ['all', 'env-file', 'act3', 'resources'],
  effects: MVP_WIKI_EFFECTS,
  notices: [PLAYGROUND_INTRO, PLAYGROUND_IDEAS],
  resetConfirm:
    '¿Volver al estado del final del Acto 3? Se pierde lo que hiciste en el Playground.',
};

/** Primer Día's strip on entering the Playground after Act 5 (dismissible). */
export const PLAYGROUND5_INTRO =
  'Playground: prod-01 como quedó al final del Acto 5, con la v2 andando. Probá lo que quieras: acá nada llega a los clientes. «Reiniciar el servidor» lo deja como al final del Acto 5.';

export const PLAYGROUND5_IDEAS =
  'Ideas para probar: deployá la `c5a09f3` con `--wait` y mirá cómo queda `unhealthy`; después volvé · `docker build --no-cache` y compará el tiempo · `docker history lumen-api:d2f6b18` · `docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite`';

/** The Playground after Act 5 (script, section 6, "The Playground after Act 5"; D126, D162). */
export const dockerPlayground5: DockerPlayground = {
  id: PLAYGROUND5_ID,
  milestone: 5,
  start: PLAYGROUND5_START,
  initialState: playground5World,
  manual: MANUAL.filter((e) => e.act <= 5).map((e) => e.id),
  // Acts 4 and 5's pieces too: the build bench, layer stacks, tag chips.
  mapLayers: ['all', 'env-file', 'act3', 'resources', 'images', 'act5', 'deploy'],
  effects: WIKI_EFFECTS.filter((e) => /^wiki\.w[1-8]$/.test(e)),
  notices: [PLAYGROUND5_INTRO, PLAYGROUND5_IDEAS],
  resetConfirm:
    '¿Volver al estado del final del Acto 5? Se pierde lo que hiciste en el Playground.',
};

/** Primer Día's strip on entering the Playground after Act 8 (dismissible). */
export const PLAYGROUND8_INTRO =
  'Playground: prod-01 y staging-01, como quedaron al final del Acto 8. Probá lo que quieras: acá nada llega a los clientes. «Reiniciar el servidor» los deja como al final del Acto 8.';

export const PLAYGROUND8_IDEAS =
  'Ideas para probar: `docker compose down` y `up -d` en staging: ¿qué pasa con el volumen de redis? · `docker run --rm alpine nslookup db` en prod-01, con y sin `--network lumen` (en staging, la red es `lumen_default`) · un backup de staging y `down -v` · `docker system df -v`';

/**
 * The Playground after Act 8 (script, section 11, "The Playground after Act 8"; D126): both
 * hosts, which reset together. staging-01's snapshot: `stagingFor(PLAYGROUND8_ID)`; `dev` is a
 * sudoer on prod-01 (`prodSudoer`).
 */
export const dockerPlayground8: DockerPlayground = {
  id: PLAYGROUND8_ID,
  milestone: 8,
  start: PLAYGROUND8_START,
  initialState: playground8World,
  // Every entry up to Act 8 (Act 9's come with its own milestone).
  manual: MANUAL.filter((e) => e.act <= 8).map((e) => e.id),
  // The whole Map: every act's pieces (Acts 6 to 8 included).
  mapLayers: [
    'all',
    'env-file',
    'act3',
    'resources',
    'images',
    'act5',
    'deploy',
    'storage',
    'act6',
    'act6-storage',
    'act6-backups',
    'act6-restore',
    'act7',
    'act7-missing',
    'act7-dns',
    'act7-project',
    'act8',
    'act8-disk',
    'act8-logs',
    'act8-pins',
    'act8-done',
  ],
  effects: ALL_WIKI_EFFECTS,
  notices: [PLAYGROUND8_INTRO, PLAYGROUND8_IDEAS],
  resetConfirm:
    '¿Volver al estado del final del Acto 8? Se pierde lo que hiciste en el Playground.',
};

/** Primer Día's strip on entering the Playground after Act 9 (dismissible). */
export const PLAYGROUND9_INTRO =
  'Playground: prod-01 y staging-01, como quedaron al final del Acto 9: recos arreglado y con techo, como la web, la API y el worker. La base y redis todavía esperan el suyo. Probá lo que quieras: acá nada llega a los clientes. «Reiniciar el servidor» los deja como al final del Acto 9.';

export const PLAYGROUND9_IDEAS =
  'Ideas para probar: lo de esta noche, `docker compose up -d`, y después `docker stats --no-stream` · `docker update --memory 100m --memory-swap 100m lumen-api` y después `sudo journalctl -k | grep -i oom` · `docker update --memory 40m --memory-swap 40m lumen-recos` · `free -h` antes y después de un `docker compose down`';

/**
 * The Playground after Act 9 (script, section 12, "The Playground after Act 9"; D175, D190): both
 * hosts at Thursday 16:30, with the host's memory and kernel model; every Manual entry.
 */
export const dockerPlayground9: DockerPlayground = {
  id: PLAYGROUND9_ID,
  milestone: 9,
  start: PLAYGROUND9_START,
  initialState: () => playground9Prod().world,
  manual: MANUAL.map((e) => e.id),
  mapLayers: [
    ...dockerPlayground8.mapLayers,
    'act9',
    'act9-restarts',
    'act9-replay',
    'act9-live-limit',
    'act9-ceilings',
    'act9-done',
  ],
  effects: WIKI_EFFECTS,
  notices: [PLAYGROUND9_INTRO, PLAYGROUND9_IDEAS],
  resetConfirm:
    '¿Volver al estado del final del Acto 9? Se pierde lo que hiciste en el Playground.',
};

export const playgroundAt = (milestone: PlaygroundMilestone): DockerPlayground =>
  milestone === 9
    ? dockerPlayground9
    : milestone === 8
      ? dockerPlayground8
      : milestone === 5
        ? dockerPlayground5
        : dockerPlayground;

/** The act is done in this progress (its close reached, or a later act started). */
function actDone<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  id: string,
): boolean {
  const index = chapter.acts.findIndex((a) => a.id === id);
  if (index < 0) return false;
  return (
    state.act > index ||
    (state.act === index && (state.actDone || state.finished)) ||
    (currentAct(chapter, state).id === id && state.finished)
  );
}

/** The Playground opens once Act 3 is done (D126): its first milestone. */
export const playgroundOpen = <W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): boolean => actDone(chapter, state, 'act3');

/** The furthest milestone the progress completed (Act 3's while Act 5 is not done). */
export function playgroundMilestone<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
): PlaygroundMilestone {
  if (actDone(chapter, state, 'act9')) return 9;
  if (actDone(chapter, state, 'act8')) return 8;
  return actDone(chapter, state, 'act5') ? 5 : 3;
}

/** The strip when the saved Playground is from an earlier milestone (D126). */
export const newerPlayground = (milestone: PlaygroundMilestone): string =>
  `Hay un Playground más nuevo: «Reiniciar el servidor» te lleva al final del Acto ${milestone}.`;
