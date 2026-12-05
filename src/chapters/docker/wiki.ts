/**
 * Lumen's intranet Wiki, as the Browser shows it. Read from chapters/docker/lumen-wiki.md, its
 * source of truth (the HTML comment with design notes is dropped when rendering).
 *
 * The MVP close edits the page in the story (script, section 4, "MVP close — the Wiki update"):
 * Lucía applies W1 and W2 at her message, and each correct runbook answer adds its row (W3, W4).
 * The engine records them as world effects (`wiki.w1`…`wiki.w4`) in the transcript; whoever shows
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
  /** The line it changes (W1, W2) or the line it goes after (W3, W4). */
  anchor: string;
  /** The new line. */
  line: string;
  mode: 'replace' | 'after';
}

const SLOW_SERVICE = '| Un servicio se cuelga y no responde |';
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
    anchor: '| Algo raro con los mails',
    line: '| Un contenedor queda en `Restarting` | Mirá `docker logs` y `docker inspect` (`OOMKilled`, `RestartCount`) antes de tocar. Para cortar el loop: `docker update --restart=no <contenedor>` |',
    mode: 'after',
  },
};

export const WIKI_EFFECTS = Object.keys(WIKI_EDITS);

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
    const at = lines.findIndex((l) => l.startsWith(def.anchor));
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
