/**
 * Act 1 — Reconnaissance. Source of truth: chapters/docker/script.md, "ACT 1": "Act 1
 * conventions (engine)", the "Executable detail" of M1.1–M1.7, the challenge and the act close.
 */
import { answered, type Act, type Ctx, type Mission } from '../../../engine';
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
  resolveContainer,
  showsField,
  type Look,
} from './look';
import { dockerOnNotebook, firstConnection, neverComposeDown, readOnly } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenCtx = Ctx<DockerWorld, LumenEvent>;

const API = 'lumen-api';
const WEB = 'lumen-web';
const WORKER = 'lumen-worker';
/** Containers created from the API's image. */
const API_IMAGE_USERS = [API, WORKER, 'lumen-migrations'];

// --- M1.1 -------------------------------------------------------------------------------------

/** Any successful `docker ps` (any flags) or `docker compose ps` on project lumen. */
const listed = looked((l) => l.kind === 'ps' || (l.kind === 'compose ps' && l.project === 'lumen'));

/** A listing with the stopped containers too: where a sixth one shows up. */
const listedAll = looked(
  (l) =>
    (l.kind === 'ps' && flag(l, 'all')) ||
    (l.kind === 'compose ps' && l.project === 'lumen' && flag(l, 'all')),
);

/** `docker images` ran: the tags that are downloaded, `latest` among them. */
const listedImages = looked((l) => l.kind === 'images' && !flag(l, 'quiet'));

const m11: LumenMission = {
  id: 'M1.1',
  title: '¿Qué hay corriendo?',
  type: 'answer',
  trigger: [
    lucia('¡Bien! Primera tarea, tranqui.'),
    lucia('Para arrancar, fijate qué hay corriendo en prod-01.'),
  ],
  goal: 'Listá los contenedores que están corriendo en prod-01 y contale a Lucía cuántos son.',
  questions: [
    {
      id: 'm11-running',
      ask: [lucia('¿Cuántos contenedores hay corriendo?')],
      gate: listed,
      askWhenOpen: true,
      options: [
        {
          id: '5',
          text: '5',
          correct: true,
          reply: [
            lucia(
              'Eso: web, api, worker, redis y db. Fijate que solo `lumen-web` tiene un puerto publicado, `0.0.0.0:80->80/tcp`: es la puerta de entrada desde internet. Los demás se hablan entre ellos por adentro.',
            ),
          ],
        },
        {
          id: '6',
          text: '6',
          // Six containers only show up with the stopped ones (`ps -a`).
          when: listedAll,
          reply: [
            lucia(
              'Seis contenedores hay, sí (y seis servicios en la wiki), pero ¿están todos corriendo? Mirá bien la columna STATUS.',
            ),
          ],
        },
        {
          id: '1',
          text: '1',
          reply: [
            lucia(
              '`lumen-web` es el único con un puerto publicado al servidor, pero no el único que corre. Contá las filas de `docker ps`.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Cada servicio de Lumen corre en un contenedor. Docker te puede listar los contenedores que están corriendo en el servidor.',
    'Conectado a prod-01, escribí `docker ps`. Cada fila es un contenedor que está corriendo.',
    '`docker ps` muestra cinco filas: `lumen-web`, `lumen-api`, `lumen-worker`, `lumen-redis` y `lumen-db`, todas con STATUS `Up`. La respuesta es 5. Mirá también la columna PORTS: solo `lumen-web` tiene flechas (`0.0.0.0:80->80/tcp, [::]:80->80/tcp`: el mismo puerto, en IPv4 e IPv6), o sea, un puerto del servidor conectado al contenedor.',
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
  goal: 'Mirá también los contenedores que no están corriendo y contale a Lucía qué encontraste.',
  questions: [
    {
      id: 'm12-broken',
      ask: [lucia('¿Está roto `lumen-migrations`?')],
      gate: seenMigrations,
      askWhenOpen: true,
      options: [
        {
          id: 'no-exit-0',
          text: 'No: terminó con código 0, hizo su trabajo y salió',
          correct: true,
          reply: [
            lucia(
              'Exacto. `migrations` corre en cada deploy, actualiza el esquema de la base y termina. `Exited` solo dice que el proceso terminó; el número dice cómo: 0 es que terminó bien. Si dijera `Exited (1)`, ahí sí me preocuparía.',
            ),
          ],
        },
        {
          id: 'yes-exited',
          text: 'Sí: está `Exited`, se cayó',
          reply: [
            lucia(
              '`Exited` no quiere decir error: quiere decir que el proceso terminó. Lo importante es el número entre paréntesis, el código de salida. ¿Cuál tiene?',
            ),
          ],
        },
        {
          id: 'yes-should-be-up',
          text: 'Sí: tendría que estar `Up` como los demás',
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
    '`docker ps -a` (de _all_) lista todos los contenedores, también los que terminaron. Mirá la columna STATUS. En el Mapa, un contenedor que hizo su trabajo y terminó aparece como «tarea de una sola vez».',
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

const inspectsApi = (l: Look) => l.kind === 'inspect' && names(l, API);
const fullInspectOfApi = (l: Look) => inspectsApi(l) && flagValue(l, 'format') === undefined;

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
      id: 'm14-policy',
      ask: [lucia('¿Qué política de reinicio (restart policy) tiene `lumen-api`?')],
      gate: looked(inspectsApi),
      askWhenOpen: true,
      options: [
        {
          id: 'unless-stopped',
          text: '`unless-stopped`',
          correct: true,
          reply: [
            lucia(
              'Así es. Si el proceso se muere, Docker la vuelve a arrancar sola. Y si la frenaste a mano, queda frenada, aunque se reinicie el server.',
            ),
          ],
        },
        {
          id: 'always',
          text: '`always`',
          reply: [
            lucia(
              'Casi. Las dos la levantan si se cae; la diferencia aparece cuando Docker vuelve a arrancar, por ejemplo después de reiniciar el server, con un contenedor que alguien frenó a mano. Fijate el valor exacto en la ficha.',
            ),
          ],
        },
        {
          id: 'no',
          text: '`no`',
          reply: [
            lucia(
              'Con `no`, si el proceso se muere queda `Exited` y nadie lo levanta. Tiene sentido para algo que corre una vez y termina, pero no para la API. Mirá de nuevo la ficha.',
            ),
          ],
        },
        {
          id: 'on-failure',
          text: '`on-failure`',
          reply: [
            lucia(
              '`on-failure` la levantaría solo si sale con un código distinto de 0. Existe, pero no es la que tiene la API. Mirá el valor exacto.',
            ),
          ],
        },
      ],
    },
    {
      id: 'm14-health',
      ask: [lucia('¿Y cómo está de salud?')],
      options: [
        {
          id: 'healthy',
          text: '`healthy`',
          correct: true,
          reply: [
            lucia(
              'Bien. Docker le pregunta a la API cada 30 segundos si está bien, y viene contestando que sí. Ojo: si un día dijera `unhealthy`, Docker no la reinicia por su cuenta; eso lo tenemos que ver nosotros.',
            ),
          ],
        },
        {
          id: 'starting',
          text: '`starting`',
          reply: [
            lucia(
              '`starting` es lo que muestra en los primeros segundos, antes de confirmar el primer chequeo. Esta API lleva días arriba.',
            ),
          ],
        },
        {
          id: 'unhealthy',
          text: '`unhealthy`',
          reply: [
            lucia(
              'Si estuviera `unhealthy`, los chequeos estarían fallando y yo estaría nerviosa 😅 Fijate bien el estado.',
            ),
          ],
        },
        {
          id: 'no-healthcheck',
          text: 'No tiene chequeo de salud',
          reply: [
            lucia(
              'La API sí tiene. Mirá `docker ps`: al lado del `Up` hay algo entre paréntesis, y eso solo aparece cuando hay un chequeo de salud.',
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
      id: 'm14-lost-in-json',
      when: (e, ctx) =>
        isLook(fullInspectOfApi)(e, ctx) &&
        !answered<DockerWorld, LumenEvent>('m14-policy')(ctx) &&
        ctx.missionEvents.filter((m) => isLook(fullInspectOfApi)(m, ctx)).length >= 2,
      say: [
        lucia(
          'Es mucho JSON, ¿no? 😄 Con `-f` le pedís a `inspect` un solo campo. Lo vas a usar todo el tiempo.',
        ),
      ],
    },
  ],
  closing: [],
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
 * A `docker exec` (or `docker compose exec`) ran a process in `lumen-api` or `lumen-worker`.
 * The process may exit non-zero (`printenv DB` with no such variable): it still ran inside.
 */
const execInto = (l: Look, ctx: LumenCtx) => {
  if (l.kind !== 'exec' && !(l.kind === 'compose exec' && l.project === 'lumen')) return false;
  if (l.command.length === 0 || !names(l, ...DB_HOST_CONTAINERS)) return false;
  const running = l.containers.some(
    (name) => resolveContainer(ctx.world, name)?.state.status === 'running',
  );
  return running && (l.event.exitCode === 0 || l.event.exitCode === 1);
};

const inspectShowedEnv = (l: Look) =>
  l.kind === 'inspect' &&
  names(l, ...DB_HOST_CONTAINERS) &&
  showsField(l, '.Config.Env', 'json .Config}}');

/** "After the trigger": only this mission's commands open it. */
const lookedInside: LumenCondition = (ctx) =>
  ctx.missionEvents.some(
    (e) => isLook(execInto, false)(e, ctx) || isLook(inspectShowedEnv)(e, ctx),
  );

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
      id: 'm16-db-host',
      ask: [lucia('¿Qué host de base de datos usa la API?')],
      gate: lookedInside,
      askWhenOpen: true,
      disabledText: 'Vas a poder responder cuando lo hayas mirado desde adentro del contenedor.',
      options: [
        {
          id: 'db',
          text: '`db`',
          correct: true,
          // The script varies this reply when only the inspect route ran; see the B3 report.
          reply: [lucia('Correcto. Ahora, la pregunta del millón:')],
        },
        {
          id: 'localhost',
          text: '`localhost`',
          reply: [
            lucia(
              'Mirá bien lo que dice la variable `DB_HOST` adentro del contenedor. No es lo que uno pondría en su notebook 😉',
            ),
          ],
        },
        {
          id: 'lumen-db',
          text: '`lumen-db`',
          reply: [
            lucia(
              'Casi: ese es el nombre del contenedor de la base. Pero la API no usa ese nombre: fijate qué dice exactamente `DB_HOST`.',
            ),
          ],
        },
        {
          id: 'prod-01',
          text: '`prod-01`',
          reply: [
            lucia(
              'La base corre en este mismo servidor, sí, pero la API no la busca por el nombre del servidor. Fijate qué dice `DB_HOST`.',
            ),
          ],
        },
      ],
    },
    {
      id: 'm16-why',
      ask: [lucia('¿Y por qué `db` y no `localhost`?')],
      options: [
        {
          id: 'own-localhost',
          text: 'Porque `localhost` sería el propio contenedor de la API',
          correct: true,
          reply: [
            lucia(
              'Exacto. Cada contenedor tiene su propio `localhost`. Para hablar con otro, usa su nombre en la red y Docker lo traduce a una IP. De dónde sale ese `db`, lo ves en la próxima.',
            ),
          ],
        },
        {
          id: 'other-server',
          text: 'Porque la base está en otro servidor',
          reply: [
            lucia(
              'No, todo corre en prod-01: lo dice la wiki y lo viste en `docker ps`. La razón es otra: ¿qué es `localhost` adentro de un contenedor?',
            ),
          ],
        },
        {
          id: 'same',
          text: 'Es lo mismo, podría ser cualquiera de los dos',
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
    '`docker exec lumen-api printenv | grep DB` muestra `DB_HOST=db` (el `printenv` corre adentro del contenedor y el `grep`, en prod-01). También podés entrar con `docker exec -it lumen-api sh` y escribir `printenv` ahí; `exit` te devuelve al servidor. No es `localhost` porque adentro del contenedor `localhost` es la propia API: `db` es el nombre de la base en la red de Docker. Respuestas: `db`, y «porque `localhost` sería el propio contenedor de la API».',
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
  complete: looked(composePsOnLumen, 'mission'),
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
    lucia(
      'Eso. Todo esto lo levantó Docker Compose con ese `compose.yaml`: cada bloque es un servicio, y cada servicio, un contenedor.',
    ),
    lucia(
      'Y lo del reinicio: Compose no queda corriendo, hace su trabajo y termina. Si el server se reinicia, el que vuelve a levantar todo es Docker, que arranca con el sistema y cumple la política `unless-stopped` que viste en la API (la tienen todos menos `migrations`). Compose la escribió; Docker la cumple.',
    ),
    lucia('Ah, y ahora sabés algo que la wiki no: dónde está el proyecto 😉'),
  ],
  manual: ['what-is-compose', 'service-vs-container'],
  mapReveal: ['compose'],
};

// --- Challenge --------------------------------------------------------------------------------

/** Each question needs a command run after the challenge's trigger. */
const lookedAgain = (match: (l: Look) => boolean) => looked(match, 'mission');

const NOTED = lucia('Anotado.');

const challenge: LumenMission = {
  id: 'M1.challenge',
  title: 'El reporte para Lucía',
  type: 'challenge',
  trigger: [
    lucia('Para cerrar la recorrida, armame un mini reporte. Tres preguntas, sin ayudita 😉'),
  ],
  goal: 'Armale a Lucía el mini reporte: tres preguntas, mirando el servidor otra vez.',
  questions: [
    {
      id: 'r-worker',
      ask: [lucia('¿Qué versión corre el worker y cuál es su restart policy?')],
      gate: lookedAgain(
        (l) =>
          (l.kind === 'inspect' && names(l, WORKER)) ||
          (l.kind === 'compose config' && l.project === 'lumen'),
      ),
      options: [
        {
          id: '4f2a91c-unless-stopped',
          text: '`4f2a91c`, `unless-stopped`',
          correct: true,
          reply: [NOTED],
        },
        {
          id: '9c1d2e0-unless-stopped',
          text: '`9c1d2e0`, `unless-stopped`',
          reply: [lucia('Esa versión está en el server, pero ¿la usa el worker?')],
        },
        {
          id: '4f2a91c-no',
          text: '`4f2a91c`, `no`',
          reply: [
            lucia('La versión está bien. La política, revisala en el contenedor del worker.'),
          ],
        },
        {
          // D244: the real slip (`docker images` shows `latest` on the same ID).
          id: 'latest-unless-stopped',
          text: '`latest`, `unless-stopped`',
          reply: [
            lucia(
              'La política está bien. ¿`latest` te dice qué versión es? Mirá la imagen con la que se creó el contenedor.',
            ),
          ],
        },
      ],
    },
    {
      id: 'r-untouched',
      ask: [lucia('¿Qué contenedores no se tocaron en el último deploy?')],
      gate: lookedAgain(
        (l) =>
          listingShows(l, '.Status', '.RunningFor', '.State') ||
          (l.kind === 'inspect' && names(l, 'lumen-redis', 'lumen-db')),
      ),
      options: [
        {
          id: 'redis-db',
          text: '`lumen-redis` y `lumen-db`',
          correct: true,
          reply: [
            lucia('Anotado. Están `Up 3 weeks`: el deploy recreó solo lo que cambió de imagen.'),
          ],
        },
        {
          id: 'none',
          text: 'Ninguno: el deploy recrea todo',
          reply: [lucia('Fijate cuánto hace que está arriba cada uno.')],
        },
        {
          id: 'migrations',
          text: '`lumen-migrations`',
          reply: [lucia('Ese corrió en el deploy y terminó. Mirá los que siguen `Up`.')],
        },
        {
          id: 'web-api',
          text: '`lumen-web` y `lumen-api`',
          reply: [lucia('Mirá la columna STATUS de esos dos.')],
        },
      ],
    },
    {
      id: 'r-unused',
      ask: [lucia('¿Hay alguna versión de la API descargada que **no** esté en uso?')],
      gate: lookedAgain((l) => l.kind === 'images'),
      options: [
        {
          id: '9c1d2e0',
          text: 'Sí: `9c1d2e0`',
          correct: true,
          reply: [
            lucia(
              'Anotado. Esa es la versión anterior: la guardamos por si hay que volver atrás. Algún día habrá que limpiar, pero con cuidado.',
            ),
          ],
        },
        {
          id: 'latest',
          text: 'Sí: `latest`',
          reply: [lucia('Fijate bien a qué imagen apunta `latest`.')],
        },
        {
          id: 'none',
          text: 'No: todas están en uso',
          reply: [lucia('Compará lo que hay descargado con lo que está corriendo.')],
        },
      ],
    },
  ],
  // Only the conceptual hint of each question, in order (see the B3 report).
  hints: [
    'La versión sale de la imagen con la que se creó el contenedor; la política de reinicio, de su configuración.',
    'Lo que recrea un deploy arranca de cero: fijate hace cuánto está arriba cada contenedor.',
    'Que una imagen esté descargada no quiere decir que algún contenedor la use.',
  ],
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
  reactions: [dockerOnNotebook, firstConnection],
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
  estimatedMinutes: 25,
};
