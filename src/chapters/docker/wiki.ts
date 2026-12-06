/**
 * Lumen's intranet Wiki, as the Browser shows it. Read from chapters/docker/lumen-wiki.md, its
 * source of truth (the HTML comment with design notes is dropped when rendering).
 *
 * The MVP close edits the page in the story (script, section 4, "MVP close — the Wiki update"):
 * Lucía applies W1 and W2 at her message, and each correct runbook answer adds its row (W3, W4).
 * Act 5's close (section 6, "Act close: the Wiki update") adds W5–W8 the same way.
 * The engine records them as world effects (`wiki.w1`…`wiki.w8`) in the transcript; whoever shows
 * the page applies them with `wikiSource`, with the time of each, for "Última edición".
 */
import onboarding from '../../../chapters/docker/lumen-wiki.md?raw';
import { LUMEN } from '../../companies/lumen';

export const WIKI_ONBOARDING_URL = `${LUMEN.sites.wiki}/plataforma/onboarding`;

export const WIKI_PAGES = [
  {
    url: WIKI_ONBOARDING_URL,
    title: 'Wiki · Onboarding',
    trail: ['Plataforma', 'Onboarding'],
    source: onboarding,
  },
];

interface WikiEditDef {
  /**
   * The line it changes (W1, W2) or the line it goes after (W3, W4): the start of that line. With
   * several, the first one the page has.
   */
  anchor: string | string[];
  /** The new line. */
  line: string;
  mode: 'replace' | 'after';
}

const SLOW_SERVICE = '| Un servicio se cuelga y no responde |';
const MAILS = '| Algo raro con los mails';
const W4_START = '| Un contenedor queda en `Restarting`';
const W7_START = '| Deploy de la API |';

/** The page's line that starts with `start`, with `from` replaced by `to` (W5 edits a sentence). */
const editedLine = (start: string, from: string, to: string): string =>
  (onboarding.split('\n').find((l) => l.startsWith(start)) ?? start).replace(from, to);

const IMAGES = '- **Imágenes:**';
const W3_ROW =
  '| Cambió algo en el `.env` o en el `compose.yaml` | `docker compose up -d` desde `/srv/lumen` (`restart` no lo toma) y avisá en el chat |';

/** The four edits, by effect id (script: W1–W4, their exact texts). */
export const WIKI_EDITS: Record<string, WikiEditDef> = {
  'wiki.w1': {
    anchor: '- **Versión en producción:** `9c1d2e0`',
    line: '- **Versión en producción:** `4f2a91c` (para ver la que corre de verdad: columna IMAGE de `docker ps`)',
    mode: 'replace',
  },
  'wiki.w2': {
    anchor: '- Ruta del proyecto en el servidor: _TODO: completar_ 🙃',
    line: '- Ruta del proyecto en el servidor: `/srv/lumen` (ahí están el `compose.yaml` y el `.env`).',
    mode: 'replace',
  },
  // "A new runbook row after «Un servicio se cuelga…»"; that row stays.
  'wiki.w3': { anchor: SLOW_SERVICE, line: W3_ROW, mode: 'after' },
  // script gap: W4's place in the table is not given ("a new runbook row"): the table's last row.
  'wiki.w4': {
    anchor: MAILS,
    line: '| Un contenedor queda en `Restarting` | Mirá `docker logs` y `docker inspect` (`OOMKilled`, `RestartCount`) antes de tocar. Para cortar el loop: `docker update --restart=no <contenedor>` |',
    mode: 'after',
  },
  // Act 5's close. W5 changes one sentence of the "Imágenes" convention; the rest of the line stays.
  'wiki.w5': {
    anchor: IMAGES,
    line: editedLine(
      IMAGES,
      '`latest` apunta a la última build.',
      'El tag que se deploya es siempre el commit. `latest` no se usa para deployar: se mueve con cada build.',
    ),
    mode: 'replace',
  },
  // W1's line, or the original one if the page never got W1 (a jump straight to Act 5).
  'wiki.w6': {
    anchor: '- **Versión en producción:**',
    line: '- **Versión en producción:** la que dice `API_TAG` en el `.env` (hoy, `d2f6b18`). Para ver la que corre de verdad: columna IMAGE de `docker ps`.',
    mode: 'replace',
  },
  // script gap: W7's and W8's place is not given ("a new runbook row"): the table's last row.
  'wiki.w7': {
    anchor: [W4_START, MAILS],
    line: '| Deploy de la API | En `/srv/build/lumen/api`: `git pull`, `docker build -t lumen-api:<commit> .` y mirala por dentro (`docker run --rm`). Después, `API_TAG=<commit>` en el `.env` de `/srv/lumen` y `docker compose up -d --wait api worker` (no corre las migraciones: si la versión trae, antes `docker compose up -d migrations` y mirá sus logs). Al final, probá una compra. |',
    mode: 'after',
  },
  'wiki.w8': {
    anchor: [W7_START, W4_START, MAILS],
    line: '| Un deploy queda `unhealthy` | Mirá rápido `docker logs`. Volvé al commit anterior: `API_TAG=<anterior> docker compose up -d --wait api worker` y después `API_TAG=<anterior>` en el `.env`. Recién ahí, investigá. |',
    mode: 'after',
  },
};

export const WIKI_EFFECTS = Object.keys(WIKI_EDITS);

/** The MVP close's edits (Act 3): the page as the Playground keeps it. */
export const MVP_WIKI_EFFECTS = ['wiki.w1', 'wiki.w2', 'wiki.w3', 'wiki.w4'];

export const isWikiEffect = (effect: string): boolean => effect in WIKI_EDITS;

/** An edit already made, and when (simulated ms). */
export interface WikiEdit {
  effect: string;
  at: number;
}

const LAST_EDIT = /Última edición: [^_]*/;

/**
 * "hace unos segundos", "hace 3 minutos"… as the Wiki says how long ago the page was edited.
 * Written from the script's two examples; the longer ones follow the same voice.
 */
export function editedAgo(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'hace unos segundos';
  if (minutes < 60) return minutes === 1 ? 'hace 1 minuto' : `hace ${minutes} minutos`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? 'hace 1 hora' : `hace ${hours} horas`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}

/**
 * The page with the edits made so far, at `now`: each edit changes its line, and "Última edición"
 * counts from the last one. Unknown effects are ignored; applying one twice changes nothing.
 */
export function wikiSource(edits: readonly WikiEdit[], now: number, source = onboarding): string {
  const known = edits.filter((e) => isWikiEffect(e.effect));
  if (known.length === 0) return source;
  let lines = source.split('\n');
  for (const { effect } of known) {
    const def = WIKI_EDITS[effect];
    if (!def || lines.includes(def.line)) continue;
    const anchors = typeof def.anchor === 'string' ? [def.anchor] : def.anchor;
    const anchor = anchors.find((a) => lines.some((l) => l.startsWith(a)));
    const at = anchor === undefined ? -1 : lines.findIndex((l) => l.startsWith(anchor));
    if (at === -1) continue;
    lines =
      def.mode === 'replace'
        ? [...lines.slice(0, at), def.line, ...lines.slice(at + 1)]
        : [...lines.slice(0, at + 1), def.line, ...lines.slice(at + 1)];
  }
  const last = Math.max(...known.map((e) => e.at));
  return lines
    .join('\n')
    .replace(LAST_EDIT, `Última edición: ${editedAgo(Math.max(0, now - last))}`);
}

/** The line an edit writes: the block to highlight for 5 s if the page is open. */
export const wikiEditLine = (effect: string): string | undefined => WIKI_EDITS[effect]?.line;
