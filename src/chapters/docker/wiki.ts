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
  /** It replaces the anchor's line, goes after it, or goes before it (a new first bullet). */
  mode: 'replace' | 'after' | 'before';
}

const SLOW_SERVICE = '| Un servicio se cuelga y no responde |';
const MAILS = '| Algo raro con los mails';
const W4_START = '| Un contenedor queda en `Restarting`';
const W7_START = '| Deploy de la API |';
const W8_START = '| Un deploy queda `unhealthy` |';
const W10_START = '| Backup de la base |';
const W14_START = '| Disco lleno |';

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
    line: '| Un contenedor queda en `Restarting` | Mirá `docker logs` y `docker inspect` (`OOMKilled`, `RestartCount`) antes de tocar. Para cortar el loop: `docker stop <contenedor>` lo frena ya; `docker update --restart=no <contenedor>` además cambia la política |',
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
  // Act 6's close (section 9, "Act close: the Wiki update").
  'wiki.w9': {
    anchor: '3. **Nunca `docker compose down` en prod**',
    line: '3. **Nunca `docker compose down` en prod** sin coordinarlo: baja _todo_, incluida la base. Y **`down -v` en ningún server sin un backup**: `-v` borra los volúmenes, o sea, los datos.',
    mode: 'replace',
  },
  // "New runbook rows as the table's last row" (D151).
  'wiki.w10': {
    anchor: [W8_START, W7_START, W4_START, MAILS],
    line: '| Backup de la base | En prod-01: `docker exec lumen-db sh -c \'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen\' > /srv/backups/lumen-<fecha>.sql` (sin `-t`). Mirá que no pese 0 (`ls -lh`) y que empiece con `-- MySQL dump`. Cada tanto, probá restaurarlo en un MySQL aparte (`docker run` + `docker exec -i … < archivo`) y borralo al terminar. |',
    mode: 'after',
  },
  // "A new first bullet" of "Lo que todavía no tenemos".
  'wiki.w11': {
    anchor: '- **Alertas automáticas.**',
    line: '- **Backups automáticos.** Por ahora son a mano (ver el runbook) y viven en `/srv/backups` de prod-01, o sea, en el mismo server: si se muere el disco, se mueren con él. Está en la lista, arriba de todo.',
    mode: 'before',
  },
  // Act 7's close (section 10, "W12"): three edits, highlighted together. Rule 3 replaces W9's
  // line (or the original one, on a page without W9).
  'wiki.w12': {
    anchor: '3. **Nunca `docker compose down` en prod**',
    line: '3. **Para aplicar un cambio o deployar, `docker compose up -d`: nunca `down` en prod.** `down` baja _todo_, y Compose levanta solo lo que le nombres. Y **`down -v` en ningún server sin un backup**: `-v` borra los volúmenes, o sea, los datos.',
    mode: 'replace',
  },
  // "Dónde corre", a new bullet after the path (W2's line, or the original TODO).
  'wiki.w12-project': {
    anchor: '- Ruta del proyecto en el servidor:',
    line: '- Proyecto de Compose: `lumen`, fijado con `name: lumen` en el `compose.yaml`, y su red se llama `lumen` (`networks: default: name: lumen`). Todo `compose.yaml` del server lleva su propio `name:` (el de prueba del repo es `lumen-dev`), y ninguno más declara la red `lumen`.',
    mode: 'after',
  },
  // "Cómo está armado", a new row after `worker` (the diagram is not changed).
  'wiki.w12-recos': {
    anchor: '| `worker`',
    line: '| `recos` | Recomendaciones de productos (la API le pregunta por cada producto) | Node |',
    mode: 'after',
  },
  // Act 8's close (section 11, "Act close: the Wiki update"). W13 is Lucía's, after the version
  // line (W6's, W1's or the original one).
  'wiki.w13': {
    anchor: '- **Versión en producción:**',
    line: '- **Imágenes guardadas:** de cada servicio nuestro (API, web, recos), la que corre y las dos versiones anteriores que anduvieron, con su commit en el tag (para volver atrás). Lo de prueba (como `lumen-recos:dev`) y las demás se borran con `docker rmi`. Nunca `image prune -a` ni `system prune -a`: se llevan las de volver.',
    mode: 'after',
  },
  // "A new runbook row" (D151: the table's last row).
  'wiki.w14': {
    anchor: [W10_START, W8_START, W7_START, W4_START, MAILS],
    line: '| Disco lleno | Medí: `df -h`, `docker system df` y los logs (`sudo du -h -d 1 /var/lib/docker/containers`: `system df` no los cuenta). Logs: `logging` en el `compose.yaml` y `docker compose up -d`; de emergencia, `sudo truncate -s 0` del log, nunca `rm`. Si la base se quedó esperando disco, tarda hasta un minuto en darse cuenta de que volvió. Imágenes: `docker image prune` y `docker rmi` de las que no guardamos. Caché: `docker builder prune -a`. |',
    mode: 'after',
  },
  // "Convenciones", a new last bullet: after the secrets line.
  'wiki.w15': {
    anchor: '- **Configuración y secretos:**',
    line: '- **Logs:** todo servicio lleva `logging` (`json-file`, `max-size: "10m"`, `max-file: "3"`). Docker no rota solo. `LOG_LEVEL: debug` en prod, solo un rato y avisando.',
    mode: 'after',
  },
  // Act 9's close (section 12, "Act close: the Wiki update"). W17 is Lucía's: "Convenciones", a
  // new last bullet (after W15's, or the secrets line on a page without it).
  'wiki.w17': {
    anchor: ['- **Logs:**', '- **Configuración y secretos:**'],
    line: '- **Memoria:** todo servicio lleva `mem_limit` en el `compose.yaml`: lo que usa en su pico, con margen. La suma de los techos tiene que entrar holgada en la memoria del server (prod-01: 8 GB). Cambiarle el techo a la base o a redis las recrea: eso va de noche, con backup antes.',
    mode: 'after',
  },
  // "A new runbook row (at the table's end)" (D151). The pipe inside the code is escaped, as a
  // Markdown table needs it.
  'wiki.w16': {
    anchor: [W14_START, W10_START, W8_START, W7_START, W4_START, MAILS],
    line: '| La tienda se arrastra, o un contenedor se reinició solo | Medí: `free -h` y `docker stats --no-stream` dos veces, un rato entre una y otra: ¿alguien crece sin parar? Si algo murió, el log del kernel dice quién y por qué: `sudo journalctl -k \\| grep -i oom` (`Out of memory`: el server entero; `Memory cgroup out of memory`: el techo del contenedor). Para contener: techo en caliente con `docker update --memory … --memory-swap …`, y después en el `compose.yaml`. |',
    mode: 'after',
  },
};

export const WIKI_EFFECTS = Object.keys(WIKI_EDITS);

/** The MVP close's edits (Act 3): the page as the Playground keeps it. */
export const MVP_WIKI_EFFECTS = ['wiki.w1', 'wiki.w2', 'wiki.w3', 'wiki.w4'];

/**
 * The edits an act starts with when the user jumps straight to it (D127): every earlier act's
 * close, at its canonical time (the MVP close at the Playground's Wednesday 09:30, Act 5's close
 * at Thursday 15:30). The desktop adds the ones its transcript does not have.
 */
const CLOSES: { before: string[]; effects: string[]; at: number }[] = [
  {
    before: ['act4', 'act5', 'act6', 'act7', 'act8', 'act9'],
    effects: MVP_WIKI_EFFECTS,
    at: Date.UTC(2025, 11, 10, 9, 30),
  },
  {
    before: ['act6', 'act7', 'act8', 'act9'],
    effects: ['wiki.w5', 'wiki.w6', 'wiki.w7', 'wiki.w8'],
    at: Date.UTC(2025, 11, 11, 15, 30),
  },
  // Act 6's close. script gap: its time is not given; Act 7 shows "Última edición: hace 3 días"
  // on Monday 09:40, which takes 72 hours: Friday 09:40.
  {
    before: ['act7', 'act8', 'act9'],
    effects: ['wiki.w9', 'wiki.w11', 'wiki.w10'],
    at: Date.UTC(2025, 11, 12, 9, 40),
  },
  // Act 7's close. script gap: Act 8 shows "Última edición: hace 2 días" on Wednesday 09:30, but
  // Act 7 starts on Monday 09:40, so its close is less than 48 hours before: Monday 10:25, the
  // canonical end of its challenge and Wiki close ("hace 1 día" by the page's own count).
  {
    before: ['act8', 'act9'],
    effects: ['wiki.w12', 'wiki.w12-project', 'wiki.w12-recos'],
    at: Date.UTC(2025, 11, 15, 10, 25),
  },
  // Act 8's close. script gap: its time is not given; Act 9 shows "Última edición: hace 1 día"
  // on Thursday 15:20. Wednesday 10:00, the canonical end of Act 8 (its Playground's start).
  {
    before: ['act9'],
    effects: ['wiki.w13', 'wiki.w14', 'wiki.w15'],
    at: Date.UTC(2025, 11, 17, 10, 0),
  },
];

/** Act 7's close: the user's rule 3 and Lucía's two lines, together (section 10, W12). */
export const W12_EFFECTS = ['wiki.w12', 'wiki.w12-project', 'wiki.w12-recos'];

/** Act 9's close (W16–W17): not on the page before it. */
export const ACT9_WIKI_EFFECTS = ['wiki.w16', 'wiki.w17'];

/** Every edit up to Act 8's close: the page as the Playground after Act 8 keeps it (W1–W15). */
export const ALL_WIKI_EFFECTS = WIKI_EFFECTS.filter((e) => !ACT9_WIKI_EFFECTS.includes(e));

export const canonicalWikiEdits = (actId: string): WikiEdit[] =>
  CLOSES.filter((c) => c.before.includes(actId)).flatMap((c) =>
    c.effects.map((effect) => ({ effect, at: c.at })),
  );

/**
 * The edits to show: the act's canonical ones the transcript lacks (a jump), then the
 * transcript's own, in order.
 */
export function wikiEditsFor(actId: string, made: readonly WikiEdit[]): WikiEdit[] {
  const have = new Set(made.map((e) => e.effect));
  return [...canonicalWikiEdits(actId).filter((e) => !have.has(e.effect)), ...made];
}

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
    const keep = def.mode === 'replace' ? at + 1 : at + (def.mode === 'after' ? 1 : 0);
    const head = def.mode === 'after' ? at + 1 : at;
    lines = [...lines.slice(0, head), def.line, ...lines.slice(keep)];
  }
  const last = Math.max(...known.map((e) => e.at));
  return lines
    .join('\n')
    .replace(LAST_EDIT, `Última edición: ${editedAgo(Math.max(0, now - last))}`);
}

/** The line an edit writes: the block to highlight for 5 s if the page is open. */
export const wikiEditLine = (effect: string): string | undefined => WIKI_EDITS[effect]?.line;
