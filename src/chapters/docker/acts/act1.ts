/**
 * Act 1 — Reconnaissance. Source of truth: chapters/docker/script.md, "ACT 1": "Act 1
 * conventions (engine)", the "Executable detail" of M1.1–M1.7, the challenge and the act close.
 */
import {
  answered,
  type Act,
  type Ctx,
  type Mission,
  type Question,
  type Reaction,
} from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
import { lucia, type LumenCondition, type LumenEvent } from '../events';
import { act1World } from '../world/act1';
import {
  flag,
  flagValue,
  follows,
  isLook,
  listingShows,
  looked,
  names,
  showsField,
  type Look,
} from './look';
import { opensInEditor } from './edits';
import { readsFile } from './incident';
import { lineLooks, printed } from './resources';
import {
  dockerOnNotebook,
  firstConnection,
  neverComposeDown,
  nextCommandOr45s,
  onlyLooking,
  readOnly,
} from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenCtx = Ctx<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenQuestion = Question<DockerWorld, LumenEvent>;

const API = 'lumen-api';
const WEB = 'lumen-web';
const WORKER = 'lumen-worker';
const COMPOSE_FILE = '/srv/lumen/compose.yaml';
const VERSION = 'lumen-api:4f2a91c';
const POLICY = 'unless-stopped';
/** Containers created from the API's image. */
const API_IMAGE_USERS = [API, WORKER, 'lumen-migrations'];

// --- M1.1 -------------------------------------------------------------------------------------

/** What a line printed, with the looks (docker commands by meaning) that ran in it. */
interface Seen {
  text: string;
  looks: Look[];
  /** It went through a pipe (`| grep`). */
  piped: boolean;
  index: number;
}

/** The outputs the Terminal showed that match, in the act or in this mission only. */
function seen(
  ctx: LumenCtx,
  match: (s: Seen) => boolean,
  scope: 'act' | 'mission' = 'mission',
): Seen[] {
  const from = scope === 'act' ? 0 : ctx.events.length - ctx.missionEvents.length;
  const out: Seen[] = [];
  for (let index = from; index < ctx.events.length; index++) {
    const e = ctx.events[index];
    if (e?.type !== 'terminal.output' || e.line === null) continue;
    // The line that closed the previous mission prints after this one's trigger: it is not a look
    // made in this one.
    if (ctx.events.findLastIndex((x, i) => i < index && x.type === 'shell.line') < from) continue;
    const s = {
      text: printed(e),
      looks: lineLooks(ctx, index).filter((l) => l.event.exitCode === 0),
      piped: /[^|]\|[^|]/.test(e.line),
      index,
    };
    if (match(s)) out.push(s);
  }
  return out;
}

const isListing = (l: Look) => listingShows(l) || l.kind === 'ps';
/** A listing's row for a container (undefined: the output is not a listing, or has no such row). */
const rowOf = (s: Seen, container: string): string | undefined =>
  s.looks.some(isListing)
    ? s.text.split('\n').find((row) => row.split(/\s+/).includes(container))
    : undefined;

const RUNNING = [WEB, API, WORKER, 'lumen-redis', 'lumen-db'];

/** A listing that printed the five running containers, at any point of the act. */
const sawTheFive: LumenCondition = (ctx) =>
  seen(ctx, (s) => RUNNING.every((name) => rowOf(s, name) !== undefined), 'act').length > 0;

/** `docker images` ran: the tags that are downloaded, `latest` among them. */
const listedImages = looked((l) => l.kind === 'images' && !flag(l, 'quiet'));

const m11: LumenMission = {
  id: 'M1.1',
  title: '¿Qué hay corriendo?',
  type: 'answer',
  // Already listed during the Prologue: the ask is skipped.
  trigger: (ctx) =>
    sawTheFive(ctx)
      ? [lucia('¡Bien! La primera tarea era mirar qué corre, y ya la hiciste 👌')]
      : [
          lucia('¡Bien! Primera tarea, tranqui.'),
          lucia('Para arrancar, fijate qué hay corriendo en prod-01.'),
        ],
  goal: 'Listá los contenedores que están corriendo en prod-01 y fijate por cuál se entra desde afuera.',
  questions: [
    {
      id: 'm11-door',
      ask: [lucia('¿Por cuál se entra desde afuera del server?')],
      askWhen: sawTheFive,
      gate: sawTheFive,
      asking: () => [
        lucia('Esos cinco son la tienda entera.'),
        lucia('¿Por cuál se entra desde afuera del server?'),
      ],
      options: [
        {
          id: 'web',
          text: '`lumen-web`',
          correct: true,
          reply: [
            lucia(
              'Eso. Es el único con un puerto publicado: la flecha en PORTS conecta el 80 del server con el del contenedor.',
            ),
          ],
        },
        {
          id: 'api',
          text: '`lumen-api`',
          reply: [
            lucia(
              'La API escucha en un puerto, pero solo para los otros contenedores. Compará su columna PORTS con la de los demás.',
            ),
          ],
        },
        {
          id: 'all',
          text: 'Por cualquiera de los cinco',
          reply: [lucia('Mirá la columna PORTS: no todos dicen lo mismo.')],
        },
      ],
    },
  ],
  hints: [
    'Cada servicio de Lumen corre en un contenedor. Docker te puede listar los contenedores que están corriendo en el servidor.',
    'Conectado a prod-01, escribí `docker ps`. Cada fila es un contenedor que está corriendo.',
    '`docker ps` muestra cinco filas: `lumen-web`, `lumen-api`, `lumen-worker`, `lumen-redis` y `lumen-db`, todas con STATUS `Up`. Mirá también la columna PORTS: solo `lumen-web` tiene flechas (`0.0.0.0:80->80/tcp, [::]:80->80/tcp`: el mismo puerto, en IPv4 e IPv6), o sea, un puerto del servidor conectado al contenedor.',
  ],
  closing: [],
  manual: ['what-is-a-container', 'reading-docker-ps'],
};

// --- M1.2 -------------------------------------------------------------------------------------

/** `lumen-migrations` was seen: a listing with stopped containers, or its `inspect`. */
const showsMigrations = (l: Look) =>
  (l.kind === 'ps' &&
    (flag(l, 'all') || (l.flags.values.get('filter') ?? []).includes('status=exited'))) ||
  (l.kind === 'compose ps' && l.project === 'lumen' && flag(l, 'all')) ||
  (l.kind === 'inspect' && names(l, 'lumen-migrations'));

/** The question names the container, so it is sent (with its options) once it has been seen. */
const seenMigrations = looked(showsMigrations);

const m12: LumenMission = {
  id: 'M1.2',
  title: '¿Hay algo que no esté corriendo?',
  type: 'answer',
  trigger: [
    lucia('Perfecto. Ahora fijate si hay algo que no esté corriendo.'),
    lucia('A veces lo que no está corriendo dice más.'),
  ],
  goal: 'Mirá también los contenedores que no están corriendo y decidí si hay que hacer algo.',
  questions: [
    {
      id: 'm12-broken',
      ask: [lucia('¿Qué hacemos con `lumen-migrations`?')],
      gate: seenMigrations,
      askWhenOpen: true,
      options: [
        {
          id: 'nothing',
          text: 'Nada, terminó bien',
          correct: true,
          reply: [
            lucia(
              'Exacto. `migrations` corre en cada deploy, actualiza el esquema de la base y termina. `Exited` solo dice que el proceso terminó; el número dice cómo: 0 es que terminó bien. Si dijera `Exited (1)`, ahí sí me preocuparía.',
            ),
          ],
        },
        {
          id: 'why-it-died',
          text: 'Ver por qué se cayó',
          reply: [
            lucia(
              '`Exited` no quiere decir error: quiere decir que el proceso terminó. Lo importante es el número entre paréntesis, el código de salida. ¿Cuál tiene?',
            ),
          ],
        },
        {
          id: 'start-again',
          text: 'Arrancarlo de nuevo',
          reply: [
            lucia(
              'No todos los contenedores son para quedarse corriendo. En la wiki, la tabla de servicios dice qué hace `migrations`: ¿se queda corriendo, o hace algo y termina? Y fijate qué número tiene al lado del `Exited`.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    '`docker ps` muestra solo lo que está corriendo. Los contenedores que terminaron siguen existiendo: hay que pedirle a Docker que los muestre también.',
    '`docker ps -a` (de _all_) lista todos los contenedores, también los que terminaron. Mirá la columna STATUS.',
    '`docker ps -a` muestra `lumen-migrations` con `Exited (0) 2 days ago`. `Exited` quiere decir que su proceso terminó, y el `0` es el código de salida: terminó bien. Es un trabajo que corre una vez en cada deploy y termina, así que no está roto.',
  ],
  closing: [],
  manual: ['container-lifecycle', 'exit-codes'],
};

// --- M1.3 -------------------------------------------------------------------------------------

/** The output showed the API's image: IMAGE column, `docker images`, or an `inspect`. */
const showsApiImage = (l: Look) =>
  listingShows(l, '.Image') ||
  (l.kind === 'images' &&
    !flag(l, 'quiet') &&
    showsField(l, '.Tag') &&
    (l.operands.length === 0 || l.operands.some((r) => r.startsWith('lumen-api')))) ||
  (l.kind === 'inspect' &&
    names(l, ...API_IMAGE_USERS) &&
    showsField(l, '.Config.Image', 'json .Config}}'));

const m13: LumenMission = {
  id: 'M1.3',
  title: '¿De qué está hecho cada uno?',
  type: 'answer',
  trigger: [lucia('Otra: fijate qué versión de la API tenemos en prod.')],
  goal: 'Averiguá de qué imagen, y con qué tag, salió el contenedor de la API.',
  questions: [
    {
      id: 'm13-version',
      ask: [lucia('¿Qué versión de la API está corriendo?')],
      gate: looked(showsApiImage),
      askWhenOpen: true,
      options: [
        {
          id: '4f2a91c',
          text: '`4f2a91c`',
          correct: true,
          // `images` vs `ps` only for whoever listed the images; the rest, a pointer to them.
          reply: (ctx) => [
            lucia(
              listedImages(ctx)
                ? '¡Ahí está! Y fijate dos cosas: `docker images` muestra tres tags de `lumen-api`, pero `images` es lo que hay descargado y `ps` es lo que corre. Y la wiki dice `9c1d2e0`… está vieja 😅 Manda el servidor.'
                : '¡Ahí está! `ps` te dice lo que corre; lo que hay descargado lo ves con `docker images`, y no siempre es lo mismo. Y la wiki dice `9c1d2e0`… está vieja 😅 Manda el servidor.',
            ),
            lucia(
              'Otra cosa: `worker` y `migrations` usan la misma imagen que la API. Una imagen, varios contenedores.',
            ),
          ],
        },
        {
          id: '9c1d2e0',
          text: '`9c1d2e0`',
          reply: [
            lucia('Eso dice la wiki… ¿y el servidor qué dice?'),
            lucia(
              'Ojo que `docker images` te muestra lo que está descargado, no lo que está corriendo.',
            ),
          ],
        },
        {
          id: 'latest',
          text: '`latest`',
          when: listedImages,
          reply: [
            lucia(
              '`latest` es una etiqueta más: hoy apunta a la misma imagen que otra, pero mañana puede apuntar a cualquier cosa. Fijate con qué tag se creó el contenedor de la API.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Cada contenedor se crea a partir de una imagen, y la imagen tiene un nombre y una etiqueta (tag). ¿De qué imagen salió el contenedor de la API?',
    'Mirá la columna IMAGE de `docker ps`. Si querés ver todas las imágenes del servidor, `docker images` (ojo: hay más de las que se usan).',
    '`docker ps` muestra `lumen-api` con IMAGE `lumen-api:4f2a91c`: esa es la versión que corre. `docker images` muestra además `latest`, con el mismo ID (es la misma imagen con otra etiqueta), y `9c1d2e0`, una imagen anterior que no usa ningún contenedor. La wiki dice `9c1d2e0` porque está desactualizada. La respuesta es `4f2a91c`.',
  ],
  closing: [],
  manual: ['image-vs-container', 'image-tags', 'docs-vs-system'],
};

// --- M1.4 -------------------------------------------------------------------------------------

/** The whole ficha: no `-f`, or one that prints the whole object. */
const wholeFormat = (l: Look): boolean => {
  const format = flagValue(l, 'format')?.trim();
  return format === undefined || format === 'json' || /^\{\{\s*json\s+\.\s*\}\}$/.test(format);
};
const inspectsApi = (l: Look) => l.kind === 'inspect' && names(l, API);

/** The full `docker inspect lumen-api`, on screen. */
const isDump = (s: Seen): boolean =>
  !s.piped && s.looks.some((l) => inspectsApi(l) && wholeFormat(l));
/** A `docker inspect lumen-api` that printed only a part: with `-f`, or through a pipe. */
const isFiltered = (s: Seen): boolean =>
  s.looks.some((l) => inspectsApi(l) && (s.piped || !wholeFormat(l)));

const HEALTHY = /\bhealthy\b/;
const readsPolicy = (s: Seen) => isFiltered(s) && s.text.includes(POLICY);
const readsHealth = (s: Seen) =>
  (isFiltered(s) && HEALTHY.test(s.text)) || HEALTHY.test(rowOf(s, API) ?? '');

const pickedAField: LumenCondition = (ctx) =>
  seen(ctx, (s) => isFiltered(s) && (readsPolicy(s) || readsHealth(s))).length > 0;
const sawPolicy: LumenCondition = (ctx) => seen(ctx, (s) => isDump(s) || readsPolicy(s)).length > 0;
const sawHealth: LumenCondition = (ctx) => seen(ctx, (s) => isDump(s) || readsHealth(s)).length > 0;

/** Both values were on screen, in the ficha or by fields. */
const sawBoth: LumenCondition = (ctx) => sawPolicy(ctx) && sawHealth(ctx);
const API_CARE = lucia('¿Qué me decís de la API? Si se cae, ¿se levanta? ¿Y está sana?');

const m14: LumenMission = {
  id: 'M1.4',
  title: 'La ficha técnica',
  type: 'answer',
  trigger: [
    lucia('Ahora una de fondo: quiero saber si la API se levanta sola si se cae, y si está sana.'),
    lucia('Docker guarda la ficha completa de cada contenedor; ahí está todo.'),
  ],
  goal: 'Usá la ficha de `lumen-api` para ver su política de reinicio y cómo está de salud.',
  questions: [
    {
      id: 'm14-care',
      ask: [API_CARE],
      askWhen: sawBoth,
      gate: sawBoth,
      // A whole ficha has both values somewhere: the user still has to find them (D260).
      asking: (ctx) =>
        pickedAField(ctx)
          ? [API_CARE]
          : [
              lucia(
                'Está todo ahí, pero es mucho JSON 😄 Fijate si `inspect` te puede dar un solo campo.',
              ),
              API_CARE,
            ],
      options: [
        {
          id: 'unless-stopped-healthy',
          text: '`unless-stopped` y `healthy`',
          correct: true,
          reply: [
            lucia(
              'Eso: si se muere, Docker la levanta. Y si un día queda `unhealthy`, no la reinicia: eso lo miramos nosotros.',
            ),
          ],
        },
        {
          id: 'always-healthy',
          text: '`always` y `healthy`',
          reply: [
            lucia(
              'Sana, sí. La política es parecida, pero no es esa: buscá el valor exacto en la ficha.',
            ),
          ],
        },
        {
          id: 'no-healthy',
          text: '`no` y `healthy`',
          reply: [
            lucia(
              'Sana, sí. Pero con `no`, si se cae queda caída. Buscá `RestartPolicy` en la ficha.',
            ),
          ],
        },
        {
          id: 'unless-stopped-unchecked',
          text: '`unless-stopped`, sin chequeo',
          reply: [
            lucia(
              'La política, sí. Chequeo tiene: en `docker ps`, mirá qué dice entre paréntesis al lado del `Up`.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Docker guarda todo lo que sabe de cada contenedor: con qué configuración se creó y cómo está ahora. Hay un comando para ver esa ficha.',
    "`docker inspect lumen-api` muestra la ficha completa, en JSON. Es larga: buscá `RestartPolicy` y `Health`, o pedí un solo campo con `-f`, por ejemplo `docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-api`.",
    "`docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-api` devuelve `unless-stopped`: si el proceso muere, Docker lo vuelve a arrancar, y si lo frenaste a mano, queda frenado incluso después de reiniciar el server. `docker inspect -f '{{.State.Health.Status}}' lumen-api` devuelve `healthy`: su chequeo de salud viene pasando. El `(healthy)` también se ve en la columna STATUS de `docker ps`.",
  ],
  reactions: [
    {
      id: 'm14-half',
      holds: (ctx) => sawPolicy(ctx) !== sawHealth(ctx),
      for: 30_000,
      say: (ctx) => [
        lucia(
          sawPolicy(ctx)
            ? 'Eso es si se cae. ¿Y ahora está sana?'
            : 'Sana, sí. ¿Y si se cae, se levanta sola?',
        ),
      ],
    },
  ],
  closing: (ctx) =>
    pickedAField(ctx)
      ? []
      : [
          lucia(
            "Con `-f` le pedís un solo campo: `docker inspect -f '{{.State.Health.Status}}' lumen-api`. Lo vas a usar todo el tiempo.",
          ),
        ],
  manual: ['what-inspect-stores', 'healthchecks', 'restart-policies'],
  mapReveal: ['details'],
};

// --- M1.5 -------------------------------------------------------------------------------------

/** A request that `lumen-api` logs (the healthcheck does not log). */
const apiRequest = (e: LumenEvent) =>
  e.type === 'http.request' && e.to === API && e.path !== '/health';

const followIndex = (ctx: LumenCtx, container: string): number =>
  ctx.missionEvents.findIndex((e) => isLook((l) => follows(l, container))(e, ctx));

/**
 * A follow stream on the API's logs started in the mission, and then the API logged a new
 * request (from the Browser, or a `curl` from a container).
 */
const followedARequest: LumenCondition = (ctx) => {
  const from = followIndex(ctx, API);
  return from !== -1 && ctx.missionEvents.slice(from + 1).some(apiRequest);
};

const snapshotOfApi = (l: Look) =>
  (l.kind === 'logs' || (l.kind === 'compose logs' && l.project === 'lumen')) &&
  !flag(l, 'follow') &&
  l.containers.includes(API);

const m15: LumenMission = {
  id: 'M1.5',
  title: 'Fijate los logs',
  type: 'verify',
  trigger: [
    lucia('Ahora fijate los logs.'),
    lucia(
      'Abrí la tienda en el navegador (https://lumen.example) y mirá qué registra la API mientras navegás.',
    ),
  ],
  goal: 'Seguí en vivo los logs de `lumen-api` mientras navegás la tienda en el Navegador.',
  complete: followedARequest,
  hints: [
    'Lo que un programa escribe en pantalla, adentro de un contenedor, Docker lo guarda. Necesitás leer eso, y verlo mientras pasa.',
    '`docker logs lumen-api --tail 20` muestra las últimas 20 líneas. `docker logs -f lumen-api` se queda mostrando las nuevas en vivo: dejalo corriendo y navegá la tienda en el Navegador.',
    'Con `docker logs -f lumen-api` la terminal queda siguiendo los logs. Poné la Terminal y el Navegador lado a lado, abrí https://lumen.example y entrá a algún producto: por cada request aparece una línea con el método (GET), la ruta, el status (200) y el tiempo. Ctrl+C corta el seguimiento; la API sigue corriendo.',
  ],
  reactions: [
    {
      id: 'm15-snapshot',
      // A request from the Browser (through nginx) after a `docker logs` without `-f`.
      when: (e, ctx) =>
        apiRequest(e) &&
        e.type === 'http.request' &&
        e.from === WEB &&
        followIndex(ctx, API) === -1 &&
        ctx.missionEvents.some((m) => isLook(snapshotOfApi)(m, ctx)),
      say: [
        lucia(
          'Lo que te mostró `docker logs` es una foto de ese momento: lo nuevo no aparece solo. ¿Y si lo querés ver mientras pasa?',
        ),
      ],
    },
    {
      id: 'm15-wrong-container',
      when: (e, ctx) =>
        e.type === 'http.request' &&
        e.to === WEB &&
        followIndex(ctx, WEB) !== -1 &&
        followIndex(ctx, API) === -1,
      say: [
        lucia(
          'Eso es nginx, la puerta de entrada: anota cada request que llega. Ahora mirá qué hace la API con esos requests: `lumen-api`.',
        ),
      ],
    },
  ],
  closing: [
    lucia(
      '¿Viste? Cada vez que navegás aparece una línea: método, ruta, status y cuánto tardó. Es lo primero que vas a mirar cuando algo falle.',
    ),
    lucia('Cortalo con Ctrl+C cuando quieras: corta el seguimiento, no la API.'),
  ],
  manual: ['where-logs-come-from'],
};

// --- M1.6 -------------------------------------------------------------------------------------

/** Both have `DB_HOST`; `lumen-migrations` too, but it is not running. */
const DB_HOST_CONTAINERS = [API, WORKER];

/**
 * How the value of `DB_HOST` was first printed in this mission: from inside one of the two
 * containers (`docker exec`, or a session opened with it), or from its ficha.
 */
function sawDbHost(ctx: LumenCtx): 'exec' | 'inspect' | undefined {
  for (const { text, looks, index } of seen(ctx, () => true)) {
    const e = ctx.events[index];
    const line = e?.type === 'terminal.output' ? (e.line ?? '') : '';
    const typed = ctx.events
      .slice(0, index)
      .findLast((x) => x.type === 'shell.line' && x.line === line);
    const container = typed?.type === 'shell.line' ? typed.container : undefined;
    const inside =
      (container !== undefined && DB_HOST_CONTAINERS.includes(container)) ||
      looks.some(
        (l) =>
          (l.kind === 'exec' || (l.kind === 'compose exec' && l.project === 'lumen')) &&
          names(l, ...DB_HOST_CONTAINERS),
      );
    if (inside && (/DB_HOST=db\b/.test(text) || (/DB_HOST/.test(line) && /^db$/m.test(text))))
      return 'exec';
    if (
      /DB_HOST=db\b/.test(text) &&
      looks.some((l) => l.kind === 'inspect' && names(l, ...DB_HOST_CONTAINERS))
    )
      return 'inspect';
  }
  return undefined;
}

const m16: LumenMission = {
  id: 'M1.6',
  title: 'Adentro del contenedor',
  type: 'answer',
  trigger: [
    lucia('Ahora quiero saber con qué base de datos habla la API.'),
    lucia('Fijate desde adentro.'),
  ],
  goal: 'Mirá desde adentro del contenedor de la API con qué base de datos habla.',
  questions: [
    {
      id: 'm16-host',
      ask: [lucia('¿Con qué host habla?')],
      askWhen: (ctx) => sawDbHost(ctx) !== undefined,
      gate: (ctx) => sawDbHost(ctx) !== undefined,
      options: [
        {
          id: 'db',
          text: '`db`',
          correct: true,
          reply: (ctx) => [
            lucia(
              sawDbHost(ctx) === 'inspect'
                ? 'Eso. La sacaste de la ficha, que también vale. Desde adentro es `docker exec lumen-api printenv DB_HOST`; lo vas a usar mucho. Ahora, la pregunta del millón:'
                : 'Eso. Ahora, la pregunta del millón:',
            ),
          ],
        },
        {
          id: 'lumen-db',
          text: '`lumen-db`',
          reply: [
            lucia(
              'Casi: ese es el nombre del contenedor de la base. Fijate qué dice exactamente `DB_HOST`.',
            ),
          ],
        },
        {
          id: 'localhost',
          text: '`localhost`',
          reply: [
            lucia(
              'Es lo que uno pondría en su notebook 😉 Fijate qué dice `DB_HOST` adentro del contenedor.',
            ),
          ],
        },
      ],
    },
    {
      id: 'm16-why',
      ask: [lucia('¿Y por qué no dice `localhost`?')],
      options: [
        {
          id: 'own-localhost',
          text: 'Sería la propia API',
          correct: true,
          reply: [
            lucia(
              'Exacto. Cada contenedor tiene su propio `localhost`. Para hablar con otro, usa su nombre en la red y Docker lo traduce a una IP. De dónde sale ese `db`, lo ves en la próxima.',
            ),
          ],
        },
        {
          id: 'other-server',
          text: 'Está en otro server',
          reply: [
            lucia(
              'No, todo corre en prod-01: lo dice la wiki y lo viste en `docker ps`. La razón es otra: ¿qué es `localhost` adentro de un contenedor?',
            ),
          ],
        },
        {
          id: 'same',
          text: 'Es lo mismo que `db`',
          reply: [
            lucia(
              'Probá esto: `docker exec lumen-api curl -s localhost:3000/health`. Contesta la API, no el servidor: adentro del contenedor, `localhost` es el contenedor. ¿Ahí está la base?',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'La API sabe a qué base conectarse por su configuración, y esa configuración le llega como variables de entorno. Hay que mirarlas desde adentro del contenedor.',
    '`docker exec lumen-api printenv` corre `printenv` adentro del contenedor y te muestra sus variables. Buscá `DB_HOST`.',
    '`docker exec lumen-api printenv | grep DB` muestra `DB_HOST=db` (el `printenv` corre adentro del contenedor y el `grep`, en prod-01). También podés entrar con `docker exec -it lumen-api sh` y escribir `printenv` ahí; `exit` te devuelve al servidor. No es `localhost` porque adentro del contenedor `localhost` es la propia API: `db` es el nombre de la base en la red de Docker. Respuesta: «Sería la propia API».',
  ],
  reactions: [
    {
      id: 'm16-sh-without-it',
      when: isLook(
        (l) =>
          l.kind === 'exec' &&
          names(l, ...DB_HOST_CONTAINERS) &&
          l.command.length === 1 &&
          (l.command[0] === 'sh' || l.command[0] === '/bin/sh') &&
          !flag(l, 'interactive') &&
          !flag(l, 'tty'),
      ),
      say: [
        lucia(
          'Sin `-it`, `sh` arranca, no tiene teclado del cual leer y termina al toque. Para quedarte adentro: `docker exec -it lumen-api sh`.',
        ),
      ],
    },
  ],
  closing: [],
  manual: ['docker-exec', 'container-localhost'],
  mapReveal: ['db-link'],
};

// --- M1.7 -------------------------------------------------------------------------------------

const composePsOnLumen = (l: Look) => l.kind === 'compose ps' && l.project === 'lumen';

const sawTheProject = looked(composePsOnLumen, 'mission');
const REBOOT = lucia(
  '¿Y entonces? Si mañana se reinicia el server, ¿quién vuelve a levantar todo?',
);

const m17: LumenMission = {
  id: 'M1.7',
  title: '¿Quién levantó todo esto?',
  type: 'answer',
  trigger: [
    lucia(
      'Última de la recorrida: ¿cómo se levanta este sistema? Si mañana se reinicia el server, ¿qué lo vuelve a poner en pie?',
    ),
    lucia(
      'La ruta del proyecto en la wiki es un TODO, ya sé 😅 Encontrá en qué carpeta del server vive el proyecto. Ahí vas a encontrar el archivo que describe todo el sistema: mostrá su contenido en la terminal y mirá el estado del proyecto desde esa carpeta.',
    ),
  ],
  goal: 'Encontrá dónde vive el proyecto en el server y mirá su estado desde ahí.',
  questions: [
    {
      id: 'm17-reboot',
      ask: [REBOOT],
      askWhen: sawTheProject,
      gate: sawTheProject,
      asking: () => [
        lucia(
          'Eso. Todo esto lo levantó Docker Compose con ese `compose.yaml`: cada bloque es un servicio, y cada servicio, un contenedor.',
        ),
        REBOOT,
      ],
      options: [
        {
          id: 'docker',
          text: 'Docker, por la política de reinicio',
          correct: true,
          reply: [
            lucia(
              'Eso. Docker arranca con el sistema y cumple la `unless-stopped` que viste en la API (la tienen todos menos `migrations`). Compose la escribió; Docker la cumple.',
            ),
          ],
        },
        {
          id: 'compose',
          text: 'Compose, leyendo el `compose.yaml`',
          reply: [
            lucia(
              'Compose no queda corriendo: hace su trabajo y termina. ¿Quién sigue ahí, cuidando los contenedores?',
            ),
          ],
        },
        {
          id: 'nobody',
          text: 'Nadie, hay que entrar a levantarlo',
          reply: [
            lucia(
              'Por suerte no 😅 Acordate de la ficha de la API: algo decía sobre levantarse sola.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Si los contenedores los creó una herramienta, seguro les dejó su firma. La wiki no sabe dónde está el proyecto, pero los contenedores sí.',
    "`docker inspect -f '{{json .Config.Labels}}' lumen-api` muestra las etiquetas (labels) del contenedor. Buscá la que termina en `working_dir`, andá a esa carpeta con `cd` y probá `docker compose ps`.",
    'Las labels de `lumen-api` incluyen `com.docker.compose.project.working_dir`: `/srv/lumen`. Ahí está el `compose.yaml` que describe todo el sistema (`cat compose.yaml` para verlo). `docker compose` busca ese archivo en la carpeta donde estás, así que: `cd /srv/lumen` y `docker compose ps`.',
  ],
  reactions: [
    {
      id: 'm17-wrong-folder',
      // No `compose.yaml` here or above, and nothing named the project or the file.
      when: isLook(
        (l) =>
          l.kind === 'compose ps' &&
          l.event.exitCode !== 0 &&
          l.project === undefined &&
          !l.event.argv.some((a) => /^(-f|--file|-p|--project-name|--project-directory)/.test(a)),
        false,
      ),
      say: [
        lucia(
          'Compose busca el `compose.yaml` en la carpeta donde estás parado. ¿Dónde está el del proyecto?',
        ),
      ],
    },
    {
      id: 'm17-compose-ls',
      when: isLook((l) => l.kind === 'compose ls'),
      say: [
        lucia(
          'Eso, `compose ls` te dice dónde está el archivo. Ahora mirá el estado del proyecto desde ahí.',
        ),
      ],
    },
  ],
  closing: [
    lucia('Ah, y ahora sabés algo que la wiki no: que el proyecto está en `/srv/lumen` 😉'),
  ],
  manual: ['what-is-compose', 'service-vs-container'],
  mapReveal: ['compose'],
};

// --- Challenge --------------------------------------------------------------------------------

/** A look made after the mission's trigger. */
const lookedAgain = (match: (l: Look) => boolean) => looked(match, 'mission');

/** Each question needs a command run after the challenge's trigger. */
const lookedAtUptime = lookedAgain(
  (l) =>
    listingShows(l, '.Status', '.RunningFor', '.State') ||
    (l.kind === 'inspect' && names(l, 'lumen-redis', 'lumen-db')),
);

/** The worker's image, on screen: a listing's row or its `inspect`. */
const sawWorkerImage: LumenCondition = (ctx) =>
  seen(
    ctx,
    (s) =>
      (rowOf(s, WORKER) ?? '').includes(VERSION) ||
      (s.text.includes(VERSION) && s.looks.some((l) => l.kind === 'inspect' && names(l, WORKER))),
  ).length > 0;
/** Its restart policy, from its `inspect`. */
const sawWorkerPolicy: LumenCondition = (ctx) =>
  seen(
    ctx,
    (s) => s.text.includes(POLICY) && s.looks.some((l) => l.kind === 'inspect' && names(l, WORKER)),
  ).length > 0;
const sawWorker: LumenCondition = (ctx) => sawWorkerImage(ctx) && sawWorkerPolicy(ctx);

const worker: LumenQuestion = {
  id: 'r-worker',
  ask: [lucia('¿Qué anoto del worker?')],
  askWhen: sawWorker,
  gate: sawWorker,
  options: [
    {
      id: '4f2a91c-unless-stopped',
      text: '`4f2a91c`, `unless-stopped`',
      correct: true,
      reply: [lucia('Anotado.')],
    },
    {
      id: '9c1d2e0-unless-stopped',
      text: '`9c1d2e0`, `unless-stopped`',
      reply: [lucia('Esa versión está en el server, pero ¿la usa el worker?')],
    },
    {
      id: '4f2a91c-no',
      text: '`4f2a91c`, `no`',
      reply: [lucia('La versión está bien. La política, revisala en el contenedor del worker.')],
    },
    {
      // The real slip: `docker images` shows `latest` on the same ID.
      id: 'latest-unless-stopped',
      text: '`latest`, `unless-stopped`',
      reply: [
        lucia(
          'La política está bien. ¿`latest` te dice qué versión es? Mirá la imagen con la que se creó el contenedor.',
        ),
      ],
    },
  ],
};

const untouched: LumenQuestion = {
  id: 'r-untouched',
  ask: [lucia('¿Qué contenedores no se tocaron en el último deploy?')],
  gate: lookedAtUptime,
  options: [
    {
      id: 'redis-db',
      text: '`lumen-redis` y `lumen-db`',
      correct: true,
      reply: [lucia('Anotado. Están `Up 3 weeks`: el deploy recreó solo lo que cambió de imagen.')],
    },
    {
      id: 'none',
      text: 'Ninguno, se recrean todos',
      reply: [lucia('Fijate cuánto hace que está arriba cada uno.')],
    },
    {
      id: 'migrations',
      text: '`lumen-db` y `lumen-migrations`',
      reply: [lucia('`migrations` corrió en el deploy y terminó. Mirá los que siguen `Up`.')],
    },
    {
      id: 'web-api',
      text: '`lumen-web` y `lumen-api`',
      reply: [lucia('Mirá la columna STATUS de esos dos.')],
    },
  ],
};

const unused: LumenQuestion = {
  id: 'r-unused',
  ask: [lucia('¿Qué versión de la API está descargada y no se usa?')],
  gate: lookedAgain((l) => l.kind === 'images'),
  options: [
    {
      id: '9c1d2e0',
      text: '`9c1d2e0`',
      correct: true,
      reply: [
        lucia(
          'Anotado. Esa es la versión anterior: la guardamos por si hay que volver atrás. Algún día habrá que limpiar, pero con cuidado.',
        ),
      ],
    },
    {
      id: 'latest',
      text: '`latest`',
      reply: [lucia('Fijate bien a qué imagen apunta `latest`.')],
    },
    {
      id: 'none',
      text: 'Ninguna',
      reply: [lucia('Compará lo que hay descargado con lo que está corriendo.')],
    },
  ],
};

const answeredBoth = answered<DockerWorld, LumenEvent>('r-unused');
/** The act closes on the user's next command, or 10 s after the last answer (D238). */
const afterReport = nextCommandOr45s('m1-challenge', answeredBoth, 10_000);

/** The only help level: the conceptual hint of what is being asked now. */
type Stage = 'worker' | 'untouched' | 'unused';
const stageOf = (ctx: LumenCtx): Stage =>
  !answered<DockerWorld, LumenEvent>('r-worker')(ctx)
    ? 'worker'
    : answered('r-untouched')(ctx)
      ? 'unused'
      : 'untouched';
const STAGE_HINTS: Record<Stage, string> = {
  worker:
    'La versión sale de la imagen con la que se creó el contenedor; la política de reinicio, de su configuración.',
  untouched:
    'Lo que recrea un deploy arranca de cero: fijate hace cuánto está arriba cada contenedor.',
  unused: 'Que una imagen esté descargada no quiere decir que algún contenedor la use.',
};

const challengeReactions: LumenReaction[] = [
  {
    id: 'r-half',
    holds: (ctx) => sawWorkerImage(ctx) !== sawWorkerPolicy(ctx),
    for: 30_000,
    say: (ctx) => [
      lucia(
        sawWorkerImage(ctx)
          ? 'Esa es la mitad. ¿Y la política de reinicio?'
          : 'Esa es la mitad. ¿Y la imagen?',
      ),
    ],
  },
  {
    // The file says what was asked for, not what the container runs.
    id: 'r-from-the-file',
    when: (e, ctx) =>
      !sawWorker(ctx) &&
      (readsFile(e, COMPOSE_FILE) ||
        (e.type === 'shell.line' && opensInEditor(e.line, e.cwd, COMPOSE_FILE)) ||
        isLook((l) => l.kind === 'compose config' && l.project === 'lumen')(e, ctx)),
    say: [lucia('Eso es lo que pide el archivo. ¿Y el contenedor del worker, con qué corre?')],
  },
  ...afterReport.reactions,
];

const challenge: LumenMission = {
  id: 'M1.challenge',
  title: 'El reporte para Lucía',
  type: 'challenge',
  trigger: [
    lucia(
      'Para cerrar la recorrida, un mini reporte sin ayudita 😉 Fijate con qué imagen y qué política de reinicio corre el worker, y después te pregunto un par de cosas más.',
    ),
  ],
  goal: 'Armá el mini reporte para Lucía, mirando el servidor otra vez.',
  questions: [worker, untouched, unused],
  complete: afterReport.done,
  hints: [(ctx) => STAGE_HINTS[stageOf(ctx)]],
  hintStage: stageOf,
  reactions: challengeReactions,
  closing: [],
};

export const act1: Act<DockerWorld, LumenEvent> = {
  id: 'act1',
  title: 'Acto 1 — Reconocimiento',
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'Tu primer día en Lumen. Entrás al servidor de producción y, sin tocar nada, armás el mapa de lo que corre: qué contenedores hay, de qué imagen sale cada uno y cómo se cuidan solos.',
    topics: [
      'Qué es un contenedor y cómo leer su estado',
      'Imagen y contenedor: no son lo mismo',
      'Healthchecks y políticas de reinicio',
      'Compose: servicios y contenedores',
    ],
    commands: ['ssh', 'docker ps', 'docker logs', 'docker inspect', 'docker exec', 'docker images'],
  },
  initialState: act1World,
  // None: Act 1 follows the Prologue on the same Monday morning.
  transition: [],
  reactions: [dockerOnNotebook, firstConnection, onlyLooking],
  guards: [neverComposeDown, readOnly],
  missions: [m11, m12, m13, m14, m15, m16, m17],
  challenge,
  // "The map is complete" (script, act close).
  mapReveal: ['all'],
  closing: [
    lucia(
      'Buen reporte 👌 En un rato aprendiste qué corre en prod-01, de qué está hecho, cómo está configurado y quién lo levanta.',
    ),
    lucia(
      'Y encontraste dos cosas para arreglar en la wiki: una versión vieja y la ruta que faltaba. Anotalas, que después la actualizamos.',
    ),
    lucia(
      'El resto del día tenés las charlas de onboarding con RR. HH. 🙃 Mañana arrancás en serio.',
    ),
  ],
  estimatedMinutes: 20,
};
