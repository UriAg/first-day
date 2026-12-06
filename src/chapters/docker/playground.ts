/**
 * The Playground (script, section 4, "Playground"; principle 17): the same prod-01 from the
 * canonical end of Act 3 (Wednesday 09:30), outside the story. No missions, hints, reactions or
 * guards; the Map fully revealed; every Manual entry from the Prologue to Act 3; the Wiki already
 * updated (W1–W4). The desktop runs it from this definition and saves its server apart from the
 * acts' progress.
 */
import type { Playground } from '../../engine';
import type { DockerWorld } from '../../simulators/docker';
import { MANUAL } from './manual';
import { MVP_WIKI_EFFECTS } from './wiki';
import { PLAYGROUND_ID } from './world/files';
import { playgroundWorld } from './world/act3';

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

export const dockerPlayground: Playground<DockerWorld> & { id: string } = {
  /** Its server's files and saved state go by this id (`serverFiles(PLAYGROUND_ID)`). */
  id: PLAYGROUND_ID,
  initialState: playgroundWorld,
  manual: MANUAL.filter((e) => e.act <= 3).map((e) => e.id),
  // The whole Map: every box, the project frame, the `.env` node and Act 3's pieces.
  mapLayers: ['all', 'env-file', 'act3', 'resources'],
  effects: MVP_WIKI_EFFECTS,
  notices: [PLAYGROUND_INTRO, PLAYGROUND_IDEAS],
  resetConfirm:
    '¿Volver al estado del final del Acto 3? Se pierde lo que hiciste en el Playground.',
};
