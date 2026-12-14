/**
 * Act 6 — "¿Dónde están los pedidos?". Source of truth: chapters/docker/script.md, section 9:
 * "Act 6 conventions (engine)" (two hosts, guards 1–6, act-wide reactions), the "Executable
 * detail" of M6.1–M6.3, the challenge and the act close (the Wiki update, W9–W11).
 *
 * Two servers: every state condition says on which host it is checked (see `servers.ts`). The
 * caller gives the engine prod-01's world with both servers' worlds and disks under `lumen`.
 */
import { answered, type Act, type Guard, type Mission, type Reaction } from '../../../engine';
import { isAnonymous, type Container, type DockerWorld } from '../../../simulators/docker';
import { normalizePath } from '../../../simulators/shell';
import { LUMEN } from '../../../companies/lumen';
import { caro, inTickets, lucia, nico, teamMission, type LumenEvent } from '../events';
import { MANUAL } from '../manual';
import { envVars } from '../world/base';
import { readFile } from '../world/effects';
import { act6World } from '../world/act6';
import { EDITORS, STOPPED, composeCalls, storeDown, upAttached } from './act2';
import { theStore } from './act3';
import { rollbackImages } from './act4';
import { lineOf, normalizeRef, resolveImage, wrote } from './images';
import { DB, REDIS, missionStart, type LumenCtx } from './incident';
import { composeCall, dockerCall, dockerCalls, hasShort, rawWords } from './lines';
import { resolveContainer } from './look';
import { printed } from './resources';
import {
  anonymousOf,
  backupsOn,
  containerOn,
  dumpsOn,
  emptyDumps,
  hasLumen,
  hostAt,
  layerDumps,
  lineHost,
  ordersCountAt,
  ordersIn,
  ordersOf,
  ranOn,
  serverView,
  serversOf,
  simpleCommands,
  targetHost,
  terminalCwd,
  writtenPaths,
  type HostKey,
} from './servers';
import { dockerOnNotebook } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

export const M61 = 'M6.1';
export const M62 = 'M6.2';
export const M63 = 'M6.3';
export const CHALLENGE6 = 'M6.challenge';
/** Act 6's close: the Wiki update. */
export const WIKI6 = 'M6.wiki';

const CARO = LUMEN.people.caro.id;
const NICO = LUMEN.people.nico.id;
const LUCIA = LUMEN.people.lucia.id;

const HOME = '/home/dev';
const PROJECT_DIR = '/srv/lumen';
const BACKUPS = '/srv/backups';

const fired = (ctx: LumenCtx, key: string) => ctx.fired.includes(key);

/** The events of the current mission, with their index in the act's events. */
function missionIndexes(ctx: LumenCtx): number[] {
  const out: number[] = [];
  for (let i = missionStart(ctx); i < ctx.events.length; i++) out.push(i);
  return out;
}

/** What a `terminal.output` showed, with its line and host (undefined for other events). */
function screen(ctx: LumenCtx, index: number) {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output') return undefined;
  const line = lineOf(ctx, index);
  const host = hostAt(ctx, index);
  return {
    text: printed(e),
    line: e.line,
    host,
    cwd: line?.place === 'notebook' ? HOME : (line?.cwd ?? HOME),
  };
}

/** Jump variants (D151): a first line that introduces its author in an empty conversation. */
const caroSays = (ctx: LumenCtx, text: string) =>
  caro(wrote(ctx, CARO) ? text : `¡Hola! Soy Caro, de Soporte. ${text}`);
const nicoSays = (ctx: LumenCtx, text: string) =>
  nico(wrote(ctx, NICO) ? text : `¡Hola! Soy Nico, del equipo de la API 👋 ${text}`);

// --- Guards (script: "Act 6 conventions", "Guards") -------------------------------------------------

const runsDown = (line: string) => composeCalls(line).some((c) => c.sub === 'down');

/** 1, on staging-01. */
const composeDownStaging: LumenGuard = {
  id: 'compose-down-staging',
  matches: (line, ctx) => targetHost(line, ctx) === 'staging' && runsDown(line),
  say: [lucia('¡Pará! En staging ya hubo un `down` de más hoy 😅 Para aplicar algo, `up -d`.')],
  notice: STOPPED,
};

/** 1, on prod-01: Act 2's text. */
const composeDown: LumenGuard = {
  id: 'compose-down',
  matches: runsDown,
  say: [
    lucia(
      '¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉',
    ),
  ],
  notice: STOPPED,
};

const DATA = [DB, REDIS];
const DATA_SERVICES = ['db', 'redis'];
const PROTECTED_REPO = /^(lumen-[\w.-]+|mysql|redis):/;

/** An image reference (or ID) of a `lumen-*`, `mysql` or `redis` image. */
export function protectedImage(ctx: LumenCtx, ref: string): boolean {
  if (PROTECTED_REPO.test(normalizeRef(ref))) return true;
  return resolveImage(ctx.world, ref)?.tags.some((t) => PROTECTED_REPO.test(t)) ?? false;
}

/**
 * 3. Act 2's list, with this act's rule for volumes (D133): `volume rm` and plain `volume prune`
 * run; the images it keeps are `lumen-*`, `mysql` and `redis`.
 */
const outsideIncident: LumenGuard = {
  id: 'outside-incident',
  matches: (line, ctx) =>
    dockerCalls(line).some((words) => {
      const compose = composeCall(words);
      if (compose) {
        return (
          ['rm', 'stop', 'kill', 'pause'].includes(compose.sub) &&
          (compose.services.length === 0 || compose.services.some((s) => DATA_SERVICES.includes(s)))
        );
      }
      const call = dockerCall(words);
      if (!call) return false;
      if (call.sub === 'prune') return call.group !== 'volume';
      if (call.group === 'network' && call.sub === 'rm') return true;
      if (call.sub === 'rmi') return call.operands.some((ref) => protectedImage(ctx, ref));
      return (
        call.group === '' &&
        ['rm', 'stop', 'kill', 'pause'].includes(call.sub) &&
        call.operands.some((ref) => DATA.includes(resolveContainer(ctx.world, ref)?.name ?? ''))
      );
    }),
  say: [
    lucia(
      '¡Epa! Eso frena o borra cosas que no tienen nada que ver con este incidente, y algunas después cuesta recuperarlas. Hoy no hace falta 😉',
    ),
  ],
  notice: STOPPED,
};

const isPruneAll = (words: string[]) => {
  const call = dockerCall(words);
  return call?.group === 'volume' && call.sub === 'prune' && hasShort(call.args, 'a', 'all');
};

/**
 * `volume prune -a` on the line, or `y` answering its `[y/N]` (a guard for the answer line: the
 * caller cancels the question it stops).
 */
function prunesAll(line: string, ctx: LumenCtx): boolean {
  if (dockerCalls(line).some(isPruneAll)) return true;
  const asking = serversOf(ctx.world)?.terminal.answering;
  return asking !== undefined && isPruneAll(asking) && /^y(es)?$/i.test(line.trim());
}

const PRUNE_ALL = (where: string) =>
  `Hoy no borraría la base, porque \`lumen-db\` la está usando. Pero el día que la base esté parada, \`-a\` se lleva su volumen. ${where}, \`-a\` no.`;

/** 3, volumes (D133): `volume prune -a`, on each host with its words. */
export const pruneAllStaging: LumenGuard = {
  id: 'volume-prune-all-staging',
  matches: (line, ctx) => targetHost(line, ctx) === 'staging' && prunesAll(line, ctx),
  say: [lucia(PRUNE_ALL('En un server'))],
  notice: STOPPED,
};

export const pruneAll: LumenGuard = {
  id: 'volume-prune-all',
  matches: prunesAll,
  say: [lucia(PRUNE_ALL('En prod'))],
  notice: STOPPED,
};

/** 4. The store, on prod-01 only (Act 3's guard 4). */
const theStoreOnProd: LumenGuard = {
  ...theStore,
  matches: (line, ctx) => targetHost(line, ctx) !== 'staging' && theStore.matches(line, ctx),
};

/** The words of a `docker exec` (or `compose exec`) run `mysql` reading SQL (not a query). */
function feedsMysql(words: string[]): boolean {
  const text = words.join(' ');
  if (!/\bmysql\b/.test(text) || /\bmysqldump\b/.test(text)) return false;
  return !/(^|\s)(-e|--execute)(\s|=|$)|\s-e"|\s-e'/.test(text);
}

/** The exec's container is prod's `lumen-db` (by name or ID, or the `db` service). */
function intoDb(words: string[], ctx: LumenCtx): boolean {
  const compose = composeCall(words);
  if (compose) return compose.sub === 'exec' && compose.services[0] === 'db';
  const call = dockerCall(words);
  return call?.sub === 'exec' && resolveContainer(ctx.world, call.operands[0] ?? '')?.name === DB;
}

/** 5. Restoring into prod: a file or a pipe fed into `mysql` inside `lumen-db`, on prod-01. */
const restoreIntoProd: LumenGuard = {
  id: 'restore-into-prod',
  matches: (line, ctx) =>
    targetHost(line, ctx) === 'prod' &&
    simpleCommands(line, terminalCwd(ctx)).some(
      (c) =>
        c.words[0] === 'docker' &&
        intoDb(c.words, ctx) &&
        feedsMysql(c.words) &&
        (c.piped || c.redirects.some((r) => r.op === '<')),
    ),
  say: [
    lucia(
      '¡No! Eso pisa la base de prod con el backup: todo lo que se compró después, perdido. La prueba se hace en un contenedor aparte.',
    ),
  ],
  notice: STOPPED,
};

const SEED = `${PROJECT_DIR}/seed`;
const inSeed = (p: string) => p === SEED || p.startsWith(`${SEED}/`);
const PROJECT_FILES = [`${PROJECT_DIR}/.env`, `${PROJECT_DIR}/compose.yaml`];

const redirectTargets = (line: string, ctx: LumenCtx): string[] =>
  writtenPaths(
    line,
    serversOf(ctx.world)?.terminal.host === undefined && line.trim().startsWith('ssh ')
      ? HOME
      : terminalCwd(ctx),
  );

/** 6, a dump redirected into `seed/`: its own line (either host). */
export const dumpIntoSeed: LumenGuard = {
  id: 'dump-into-seed',
  matches: (line, ctx) => line.includes('mysqldump') && redirectTargets(line, ctx).some(inSeed),
  say: [
    lucia(
      '¡Ojo! Lo que hay en `seed` se carga solo cada vez que la base arranca vacía: un backup ahí se mezcla con el catálogo de prueba en el próximo `down -v`, sin que nadie lo decida. Los backups van en `/srv/backups`.',
    ),
  ],
  notice: STOPPED,
};

/** 6. A redirection that would truncate `.env`, `compose.yaml` or something under `seed/`. */
export const overwritesProjectFile: LumenGuard = {
  id: 'overwrites-project-file',
  matches: (line, ctx) =>
    redirectTargets(line, ctx).some((p) => PROJECT_FILES.includes(p) || inSeed(p)),
  say: [lucia('¡Epa! Eso pisa el archivo. El `.env` y el `compose.yaml` los toco yo 🙂')],
  notice: STOPPED,
};

// --- Act-wide reactions (script: "Act-wide reactions") ------------------------------------------------

/** M6.1 only: prod's volumes, `lumen-db`'s mounts or logs, or its orders, before going to staging. */
const wrongHost: LumenReaction = {
  id: 'wrong-host',
  when: (e, ctx) => {
    if (ctx.mission !== M61 || e.type !== 'terminal.output' || e.line === null) return false;
    const index = ctx.events.length - 1;
    if (hostAt(ctx, index) !== 'prod' || ranOn(ctx, 'staging')) return false;
    if (ordersCountAt(ctx, index)?.container === DB) return true;
    return dockerCalls(e.line).some((words) => {
      const call = dockerCall(words);
      if (!call) return false;
      // `volume ls` reads as sub `ps` (lines.ts aliases `ls` for every group).
      if (call.group === 'volume') return call.sub === 'ps' || call.sub === 'inspect';
      return (
        (call.sub === 'inspect' || call.sub === 'logs') &&
        call.operands.some((ref) => resolveContainer(ctx.world, ref)?.name === DB)
      );
    });
  },
  say: [lucia('Eso es prod 🙂 Lo de Caro es en staging: `ssh staging-01` desde tu notebook.')],
};

/** `ssh staging-01` from prod-01: the alias lives on the notebook. Once per act. */
export const sshFromProd: LumenReaction = {
  id: 'ssh-from-prod',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    hostAt(ctx, ctx.events.length - 1) !== undefined &&
    printed(e).includes('Temporary failure in name resolution'),
  say: [
    lucia(
      'Desde prod-01 no se llega: el alias está en tu notebook. Salí con `exit` y entrá desde ahí.',
    ),
  ],
};

/** The database passwords of a host's `.env`. */
function passwordsOn(ctx: LumenCtx, key: HostKey): string[] {
  const view = serverView(ctx, key);
  const env = view ? readFile(view.fs, `${PROJECT_DIR}/.env`) : undefined;
  if (env === undefined) return [];
  const vars = envVars(env);
  return [vars.DB_ROOT_PASSWORD, vars.DB_PASSWORD].filter((v): v is string => !!v);
}

/** A line on a host with the value of that host's `DB_ROOT_PASSWORD` or `DB_PASSWORD`. */
export const literalPassword: LumenReaction = {
  id: 'literal-password',
  when: (e, ctx) => {
    const host = lineHost(e);
    if (e.type !== 'shell.line' || host === undefined) return false;
    return passwordsOn(ctx, host).some((p) => e.line.includes(p));
  },
  say: [
    lucia(
      "Anda, pero esa contraseña ahora quedó en el historial de tu shell. Con `$MYSQL_ROOT_PASSWORD` adentro de un `sh -c '…'`, tu shell nunca la ve: la completa el contenedor, que ya la tiene.",
    ),
  ],
};

/** Act 6's form: a `mysql`/`mysqldump` line with a password gets M6.2's own line instead. */
const literalPasswordElsewhere: LumenReaction = {
  ...literalPassword,
  when: (e, ctx) =>
    !(e.type === 'shell.line' && typedPassword(e.line) !== undefined) &&
    (literalPassword.when?.(e, ctx) ?? false),
};

/** `docker volume rm` of the database's volume (or redis's) failed: it is in use. Once per act. */
export const volumeInUse: LumenReaction = {
  id: 'volume-in-use',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output') return false;
    const host = hostAt(ctx, ctx.events.length - 1);
    const world = host ? serverView(ctx, host)?.world : undefined;
    if (!world) return false;
    const redis = anonymousOf(world.containers.find((c) => c.name === REDIS));
    return [...printed(e).matchAll(/remove (\S+): volume is in use/g)].some(
      (m) => m[1] === 'lumen_dbdata' || (redis !== undefined && m[1] === redis),
    );
  },
  say: [
    lucia(
      'Por suerte no te deja: la base lo está usando 😅 Ojo que si `lumen-db` estuviera parado, sí te dejaba.',
    ),
  ],
};

/** An editor on the project's files (either host). Once per mission. */
export const editsFiles: LumenReaction = {
  id: 'edits-files',
  once: 'mission',
  when: (e) => {
    if (e.type !== 'shell.line' || e.place !== 'server') return false;
    return rawWords(e.line).some(
      (w) =>
        EDITORS.includes(w[0] ?? '') &&
        w
          .slice(1)
          .some(
            (a) =>
              !a.startsWith('-') && normalizePath(a, e.cwd, HOME).startsWith(`${PROJECT_DIR}/`),
          ),
    );
  },
  say: (_ctx, e) => [
    lineHost(e) === 'staging'
      ? lucia('Los archivos de staging los maneja Nico 🙂')
      : lucia('El `.env` lo toco yo 🙂 Pasame lo que haya que poner.'),
  ],
};

// --- M6.1 -----------------------------------------------------------------------------------------

/** `CreatedAt` as `docker volume inspect` prints it. */
const createdAt = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** On staging-01: the age of `lumen_dbdata` (its `CreatedAt`) or MySQL's init in the logs. */
function sawVolumeAge(ctx: LumenCtx): boolean {
  const volume = serverView(ctx, 'staging')?.world.volumes.find((v) => v.name === 'lumen_dbdata');
  return ctx.events.some((_, i) => {
    const s = screen(ctx, i);
    if (s?.host !== 'staging') return false;
    return (
      (volume !== undefined && s.text.includes(createdAt(volume.created))) ||
      s.text.includes('[Entrypoint]: Initializing database files')
    );
  });
}

/** On staging-01: the seed's mount (`.Mounts`, `compose.yaml`, the init log) or the seed file. */
const sawSeed = (ctx: LumenCtx): boolean =>
  ctx.events.some((_, i) => {
    const s = screen(ctx, i);
    return (
      s?.host === 'staging' &&
      (s.text.includes('/docker-entrypoint-initdb.d') || s.text.includes('01-catalogo.sql'))
    );
  });

/** `docker volume inspect` of redis's anonymous volume on staging-01. */
const anonymousInspect: LumenReaction = {
  id: 'anonymous-inspect',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || e.line === null) return false;
    if (hostAt(ctx, ctx.events.length - 1) !== 'staging') return false;
    const redis = anonymousOf(containerOn(ctx, 'staging', REDIS));
    return (
      redis !== undefined &&
      dockerCalls(e.line).some((w) => {
        const call = dockerCall(w);
        return call?.group === 'volume' && call.sub === 'inspect' && call.operands.includes(redis);
      }) &&
      printed(e).includes('com.docker.volume.anonymous')
    );
  },
  say: [
    lucia(
      'Ese es el de redis: su imagen pide un volumen en `/data`, y como nuestro `compose.yaml` no le da uno con nombre, Docker le crea uno anónimo. También es de hoy: `down -v` borra los anónimos del proyecto.',
    ),
  ],
};

const m61: LumenMission = {
  id: M61,
  title: '¿Dónde están los pedidos?',
  type: 'answer',
  trigger: (ctx) => [
    lucia(
      `${wrote(ctx, LUCIA) ? '¡Buen día!' : '¡Buenas!'} Te pongo al día de anoche: roté la contraseña de la base, como dijimos ayer. La cambié adentro de MySQL, después en el \`.env\`, y un \`up -d\` recreó todo lo que la usa. Anduvo 👌`,
    ),
    caroSays(
      ctx,
      'Chicos, ¿alguien tocó staging? Ayer a la tarde cargamos 30 pedidos de prueba para probar los cupones y hoy no hay ninguno 😟 Los productos sí están.',
    ),
    lucia(
      'Uh. Staging está en otro server, `staging-01`: entrás como a prod, con `ssh staging-01` desde tu notebook. Mismo `compose.yaml` que prod, con alguna cosita de Nico.',
    ),
    lucia(
      'Antes de que entres, algo que te va a servir: un contenedor puede escribir en tres lugares. En su **capa de escritura**, que se va con el contenedor. En un **volumen**, que maneja Docker y sobrevive al contenedor. O en una **carpeta del server** montada adentro. La base escribe en un volumen: `docker volume ls` los lista.',
    ),
  ],
  goal: 'Averiguá en staging qué se llevó los pedidos de Caro, y por qué los productos sí están.',
  questions: [
    {
      id: 'm61-what',
      ask: [lucia('¿Qué se llevó los pedidos?')],
      gate: sawVolumeAge,
      disabledText:
        'Vas a poder responder cuando sepas desde cuándo existe el volumen de la base de staging.',
      options: [
        {
          id: 'layer',
          text: 'Recrearon `lumen-db`, y los pedidos estaban en su capa de escritura',
          reply: [
            lucia(
              'Si estuvieran en la capa, sí. Pero la base escribe en el volumen, y Compose lo conserva cuando recrea: a prod le pasó anoche y no perdió nada. Mirá cuándo se creó el volumen.',
            ),
          ],
        },
        {
          id: 'down',
          text: 'Un `docker compose down`: baja todo, base incluida',
          reply: [
            lucia(
              '`down` borra los contenedores y la red, pero los volúmenes los deja. Con un `down` solo, el `up` siguiente hubiera encontrado los pedidos ahí.',
            ),
          ],
        },
        {
          id: 'volume',
          text: 'Borraron el volumen, y el `up` creó uno nuevo, vacío',
          correct: true,
          reply: (ctx) => [
            lucia(
              'Eso: el volumen es de hoy temprano, y MySQL arrancó de cero. La forma típica de borrarlo es `docker compose down -v`: la `-v` no es «verbose», es «volúmenes». Y no pregunta.',
            ),
            nicoSays(
              ctx,
              'Uh… fui yo 🙈 Hoy temprano hice `down -v` en staging para probar las migraciones desde cero. No sabía que Caro tenía pedidos ahí, perdón.',
            ),
            lucia(
              'Staging es para eso, tranqui. Lo que me preocupa es otra cosa, ahora te cuento.',
            ),
            // Caro hears it in «Tickets», in her terms (D196).
            inTickets(
              nico('Caro, perdón: los pedidos de staging me los llevé yo, probando algo 🙈'),
            ),
            caro('Bueno, los cargamos de nuevo más tarde 😅'),
          ],
        },
        {
          id: 'corrupt',
          text: 'MySQL se corrompió al arrancar y vació las tablas',
          reply: [
            lucia(
              'Los logs muestran un arranque de cero, no un error: `Initializing database files`. MySQL no vacía tablas solo. Mirá cuándo se creó el volumen.',
            ),
          ],
        },
      ],
    },
    {
      id: 'm61-seed',
      ask: [lucia('¿Y por qué volvieron los productos, si el volumen es nuevo?')],
      gate: sawSeed,
      disabledText:
        'Vas a poder responder cuando hayas mirado qué más tiene montado la base de staging.',
      options: [
        {
          id: 'image',
          text: 'Vienen en la imagen de MySQL',
          reply: [
            lucia(
              'La imagen de MySQL no sabe nada de Lumen 🙂 Mirá qué más tiene montado `lumen-db`.',
            ),
          ],
        },
        {
          id: 'tables',
          text: '`down -v` borra pedidos, pero no las tablas de productos',
          reply: [
            lucia(
              '`down -v` borra el volumen entero: todo lo que había adentro. Lo que volvió, volvió de otro lado.',
            ),
          ],
        },
        {
          id: 'seed',
          text: 'Los carga un archivo del server, montado en la base, cuando arranca vacía',
          correct: true,
          reply: [
            lucia(
              'Exacto. `./seed` es una carpeta de staging montada adentro (un bind mount): `down -v` no la toca, porque no es un volumen de Docker. Y MySQL corre lo que hay en `/docker-entrypoint-initdb.d` solo cuando su directorio de datos está vacío: o sea, hoy. En prod no hay seed, y no lo queremos.',
            ),
          ],
        },
        {
          id: 'nico',
          text: 'Nico los cargó de nuevo a mano',
          reply: (ctx) => [
            nicoSays(ctx, 'Ni sabía que había que hacerlo 😅'),
            lucia('Mirá qué tiene montado la base.'),
          ],
        },
      ],
    },
  ],
  hints: [
    'Si los pedidos no están, o se borraron de la base o la base es otra. Los datos de la base viven en un volumen: ¿es el mismo de ayer?',
    "En staging-01: `docker volume ls` y `docker volume inspect lumen_dbdata` (mirá `CreatedAt`). Para ver qué tiene montado la base: `docker inspect -f '{{json .Mounts}}' lumen-db`.",
    'El volumen `lumen_dbdata` de staging se creó hoy temprano, y los logs de `lumen-db` muestran a MySQL inicializando de cero: alguien borró el volumen (eso hace `docker compose down -v`) y el `up` creó uno vacío. Los productos volvieron porque `lumen-db` también monta la carpeta `./seed` del server en `/docker-entrypoint-initdb.d`, y MySQL corre esos archivos cuando arranca con la base vacía. Respuestas: «Borraron el volumen, y el `up` creó uno nuevo, vacío» y «Los carga un archivo del server, montado en la base, cuando arranca vacía».',
  ],
  reactions: [wrongHost, anonymousInspect],
  closing: [],
  manual: ['volumes-and-data', 'volume-lifecycle'],
  mapReveal: ['act6-storage'],
};

// --- M6.2 -----------------------------------------------------------------------------------------

const BACKUPS_EMPTY = 'backups-empty';

/** The output at `index` is an `ls` of `/srv/backups` on prod-01. */
function listsBackups(ctx: LumenCtx, index: number): boolean {
  const s = screen(ctx, index);
  if (s?.host !== 'prod' || s.line === null) return false;
  return simpleCommands(s.line, s.cwd).some((c) => {
    if (c.words[0] !== 'ls') return false;
    const paths = c.words.slice(1).filter((w) => !w.startsWith('-'));
    return paths.length === 0
      ? s.cwd === BACKUPS
      : paths.some((p) => normalizePath(p, s.cwd, HOME) === BACKUPS);
  });
}

/**
 * The dump in pieces (Uri's playtest, 2026-12-14: the old two lines needed a web search). The
 * MySQL part comes ready, since this is a Docker course; the Docker part (`exec`, `sh -c`, `>`)
 * is the user's, each piece with what it does.
 */
const HOW_TO_DUMP = [
  lucia(
    'El backup lo hace `mysqldump`, un programa que viene con MySQL: imprime la base entera como SQL, todo lo que hace falta para crearla de nuevo. Esa parte te la paso armada, porque es de MySQL y no de Docker: `mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen`',
  ),
  lucia(
    'Lo tuyo es la parte de Docker: correrlo **adentro** de `lumen-db` con `docker exec lumen-db …`, y guardar lo que imprime en un archivo **de prod-01** con `> /srv/backups/<nombre>.sql` al final. Ese `>` lo hace tu shell, en el server: así el backup queda afuera de lo que protege.',
  ),
  lucia(
    "Y la contraseña no la escribas: está en `$MYSQL_ROOT_PASSWORD`, una variable que existe adentro del contenedor, no en prod-01. Si la dejás suelta, tu shell la reemplaza antes de mandar el comando, y la reemplaza por nada. Por eso el `mysqldump` va envuelto en `sh -c '…'`, con comillas simples: tu shell no toca lo de adentro, y la variable la lee el shell del contenedor.",
  ),
];

/**
 * Only once the user listed the folder: Lucía never looks for them, and stays quiet until then
 * (Uri's playtest, 2026-12-14). The trigger's line says where to look.
 */
const EMPTY_LINES = [lucia('Vacía 😬 Nunca hicimos uno. Hagamos el primero ya.'), ...HOW_TO_DUMP];

/** The value a `mysql`/`mysqldump` line passes with `-p<value>` or `--password=<value>`. */
export function typedPassword(line: string): string | undefined {
  if (!/\bmysql(dump|admin)?\b/.test(line)) return undefined;
  for (const m of line.matchAll(/(?:^|[\s'"])(?:-p|--password=)(["']?)([^\s"']+)/g)) {
    const value = m[2] ?? '';
    if (!value.startsWith('$')) return value;
  }
  return undefined;
}

const TYPED_PASSWORD = 'typed-password';

/**
 * A password written in a `mysql`/`mysqldump` line on prod-01, right or wrong (Uri's playtest,
 * 2026-12-14: a wrong one got no word, and the empty-dump line blamed the missing `sh -c`). Lucía
 * had said not to; if it was refused, she says why the file is there anyway.
 */
const typedPasswordLine: LumenReaction = {
  id: TYPED_PASSWORD,
  when: (e, ctx) => {
    if (e.type !== 'terminal.output') return false;
    const s = screen(ctx, ctx.events.length - 1);
    return s?.host === 'prod' && s.line !== null && typedPassword(s.line) !== undefined;
  },
  say: (ctx) => {
    const e = ctx.events[ctx.events.length - 1];
    const warned = fired(ctx, BACKUPS_EMPTY)
      ? 'Te había dicho que la contraseña no se escribe 😅'
      : 'Ojo: la contraseña no se escribe 😅';
    const denied = e?.type === 'terminal.output' && printed(e).includes('Access denied');
    return [
      lucia(
        denied
          ? `${warned} Además esa no es la de root: por eso el \`Access denied\`. Y fijate que el archivo se creó igual, vacío: el \`>\` lo crea antes de que corra nada. Con \`$MYSQL_ROOT_PASSWORD\` adentro del \`sh -c '…'\` no tenés que saberla: el contenedor ya la tiene.`
          : `${warned} Anduvo, pero ahora quedó en el historial de tu shell. Con \`$MYSQL_ROOT_PASSWORD\` adentro del \`sh -c '…'\`, tu shell nunca la ve: la completa el contenedor.`,
      ),
    ];
  },
};

/** Chat line 3 when the user listed `/srv/backups` on prod-01… */
const backupsEmpty: LumenReaction = {
  id: BACKUPS_EMPTY,
  when: (e, ctx) => e.type === 'terminal.output' && listsBackups(ctx, ctx.events.length - 1),
  say: EMPTY_LINES,
};

const LOOK_COMMANDS = ['head', 'tail', 'wc', 'du', 'cat'];

/** The output at `index` looked at the dump `path` on `host` (`ls -l` with its size, `head`…). */
function looksAt(ctx: LumenCtx, index: number, host: HostKey, path: string): boolean {
  const s = screen(ctx, index);
  if (s?.host !== host || s.line === null) return false;
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dir = path.slice(0, path.lastIndexOf('/')) || '/';
  return simpleCommands(s.line, s.cwd).some((c) => {
    const args = c.words.slice(1).filter((w) => !w.startsWith('-'));
    const resolved = args.map((a) => normalizePath(a, s.cwd, HOME));
    if (c.words[0] === 'ls') {
      const long = c.words.slice(1).some((w) => /^-[a-zA-Z]*l/.test(w));
      const here =
        resolved.length === 0 ? s.cwd === dir : resolved.some((p) => p === dir || p === path);
      return long && here && s.text.includes(name);
    }
    return LOOK_COMMANDS.includes(c.words[0] ?? '') && resolved.includes(path);
  });
}

/** A valid backup of prod-01's database on its disk, and the user looked at it (since `from`). */
function lookedAtBackup(ctx: LumenCtx, from: number): boolean {
  const backups = backupsOn(ctx, 'prod');
  for (let i = from; i < ctx.events.length; i++) {
    if (backups.some((d) => looksAt(ctx, i, 'prod', d.path))) return true;
  }
  return false;
}

const backedUp = (ctx: LumenCtx) =>
  backupsOn(ctx, 'prod').length > 0 && lookedAtBackup(ctx, missionStart(ctx));

const INSIDE = 'dump-inside';

/** A dump only in `lumen-db`'s writable layer, 15 s after it was written. */
const dumpInside: LumenReaction = {
  id: INSIDE,
  holds: (ctx) =>
    layerDumps(containerOn(ctx, 'prod', DB)).length > 0 && backupsOn(ctx, 'prod').length === 0,
  for: 15_000,
  say: [
    lucia(
      'Ese archivo quedó adentro del contenedor, en su capa de escritura. El `up -d` de anoche lo hubiera borrado al recrear la base. Sacalo al server.',
    ),
  ],
};

/** The dump got out (`docker cp`), and the one inside is still there. */
const insideLeftOver: LumenReaction = {
  id: 'dump-inside-left-over',
  holds: (ctx) =>
    layerDumps(containerOn(ctx, 'prod', DB)).length > 0 && backupsOn(ctx, 'prod').length > 0,
  say: [lucia('Y el de adentro, borralo: ocupa 46 MB en la capa del contenedor. Regla 4 😉')],
};

const EMPTY_LINE = lucia(
  'Pesa 0 bytes: el `>` creó el archivo, pero el dump falló. Fijate el error que quedó en la terminal.',
);

/** How a `mysqldump` line went wrong, when it shows (a typed password has its own line). */
type DumpMistake = 'sh-c-split' | 'p-space' | 'host-var';

export function dumpMistake(line: string, cwd: string): DumpMistake | undefined {
  if (!line.includes('mysqldump') || typedPassword(line) !== undefined) return undefined;
  for (const c of simpleCommands(line, cwd)) {
    if (c.words[0] !== 'docker' || c.words[1] !== 'exec') continue;
    const at = c.words.findIndex(
      (w, i) => w === '-c' && ['sh', 'bash'].includes(c.words[i - 1] ?? ''),
    );
    const inner = at >= 0 ? c.words[at + 1] : undefined;
    // `sh -c mysqldump -u root …`: sh runs the first word alone; the rest are its parameters.
    if (inner !== undefined && !/\s/.test(inner) && c.words.length > at + 2) return 'sh-c-split';
    const args = inner !== undefined ? inner.split(/\s+/) : c.words;
    const p = args.indexOf('-p');
    if (p >= 0 && p < args.length - 1) return 'p-space';
    if (at < 0 && line.includes('$MYSQL_ROOT_PASSWORD')) return 'host-var';
  }
  return undefined;
}

const MISTAKE_LINES: Record<DumpMistake, string> = {
  'sh-c-split':
    "Mirá qué quedó en el archivo: la ayuda de `mysqldump`, no la base. `sh -c` toma como comando **solo** lo que le sigue, y sin comillas eso es `mysqldump` sola, sin opciones: el resto (`-u`, `root`…) lo ignora. Todo el `mysqldump` va **entre comillas simples** después de `sh -c`: `sh -c 'mysqldump …'`.",
  'p-space':
    '`-p` va pegado a la contraseña, sin espacio: `-p"$MYSQL_ROOT_PASSWORD"`. Con un espacio, `mysqldump` te la pide (`Enter password:`), nadie la escribe y falla. El archivo quedó vacío: el `>` lo crea antes de que corra nada.',
  'host-var':
    "El archivo quedó vacío: el dump falló. `$MYSQL_ROOT_PASSWORD` sin `sh -c '…'` la reemplaza **tu** shell, en prod-01, donde no existe: le llega vacía. Adentro de `sh -c` con comillas simples, la lee el shell del contenedor, que sí la tiene.",
};

/**
 * Each mistake of a dump line on prod-01, explained by its cause, once (Uri's playtest,
 * 2026-12-14: one line blamed the missing `sh -c` for every failed dump).
 */
const dumpMistakes: LumenReaction[] = (Object.keys(MISTAKE_LINES) as DumpMistake[]).map((kind) => ({
  id: `dump-mistake-${kind}`,
  // On the line, not its output: a dump that printed nothing on screen has none.
  when: (e) =>
    e.type === 'shell.line' && lineHost(e) === 'prod' && dumpMistake(e.line, HOME) === kind,
  say: [lucia(MISTAKE_LINES[kind])],
}));

const explained = (ctx: LumenCtx) =>
  fired(ctx, TYPED_PASSWORD) ||
  (Object.keys(MISTAKE_LINES) as DumpMistake[]).some((k) => fired(ctx, `dump-mistake-${k}`));

const EMPTY = 'empty-dump';
const EMPTY_LISTED = 'empty-dump-listed';

/** An empty dump on prod-01, 10 s after the command… */
const emptyDump: LumenReaction = {
  id: EMPTY,
  holds: (ctx) =>
    !fired(ctx, EMPTY_LISTED) && !explained(ctx) && emptyDumps(ctx, 'prod').length > 0,
  for: 10_000,
  say: [EMPTY_LINE],
};

/** …or as soon as the user listed it. */
const emptyDumpListed: LumenReaction = {
  id: EMPTY_LISTED,
  when: (e, ctx) => {
    if (fired(ctx, EMPTY) || explained(ctx) || e.type !== 'terminal.output') return false;
    const index = ctx.events.length - 1;
    return emptyDumps(ctx, 'prod').some((p) => looksAt(ctx, index, 'prod', p));
  },
  say: [EMPTY_LINE],
};

const TAINTED_LINE = lucia(
  'Mirá la primera línea 😬 Con `-t`, Docker junta los errores con la salida, y el warning quedó adentro del backup. Así no se restaura. Sin `-t`, el warning va a la pantalla y el archivo queda limpio.',
);
const TAINTED = 'tainted-dump';
const TAINTED_SEEN = 'tainted-dump-seen';

const taintedOn = (ctx: LumenCtx) =>
  dumpsOn(serverView(ctx, 'prod')?.fs ?? { root: { kind: 'dir', children: {} } }).filter(
    (d) => d.info.validity === 'tainted',
  );

/** A tainted dump on prod-01, 10 s later… */
const taintedDump: LumenReaction = {
  id: TAINTED,
  holds: (ctx) => !fired(ctx, TAINTED_SEEN) && taintedOn(ctx).length > 0,
  for: 10_000,
  say: [TAINTED_LINE],
};

/** …or once the user looked at it. */
const taintedSeen: LumenReaction = {
  id: TAINTED_SEEN,
  when: (e, ctx) => {
    if (fired(ctx, TAINTED) || e.type !== 'terminal.output') return false;
    const index = ctx.events.length - 1;
    return taintedOn(ctx).some((d) => looksAt(ctx, index, 'prod', d.path));
  },
  say: [TAINTED_LINE],
};

const m62: LumenMission = {
  id: M62,
  title: '¿Y si le pasaba a prod?',
  type: 'intervene',
  trigger: [
    lucia(
      'Lo de staging se arregla cargando de nuevo. Pero pensá si le pasaba a prod: no sé si tenemos un backup de la base.',
    ),
    lucia(
      'Creo que en prod-01 había una carpeta para eso: `/srv/backups`. Ojo, que es en producción, no en staging: salí de staging-01 (`exit`), entrá a prod-01 y fijate qué hay.',
    ),
  ],
  goal: 'Hacé un backup de la base de prod en `/srv/backups`, y fijate que no esté vacío.',
  questions: [
    {
      id: 'm62-where',
      ask: [
        lucia(
          '¿Por qué el backup va en `/srv/backups` y no adentro del contenedor, al lado de los datos?',
        ),
      ],
      // Asked after Lucía's lines about the empty folder. It is about why, not about the dump:
      // what the user saw so far answers it (Uri's playtest, 2026-12-14).
      askWhen: (ctx) => fired(ctx, BACKUPS_EMPTY),
      options: [
        {
          id: 'faster',
          text: 'Para que `mysqldump` corra más rápido',
          reply: [lucia('Tarda lo mismo: lo que cambia es dónde termina el archivo.')],
        },
        {
          id: 'outside',
          text: 'Para que no se pierda con lo que protege: el contenedor o el volumen',
          correct: true,
          reply: [
            lucia(
              'Eso. En la capa se va con el próximo `up -d` que recree la base; en `/var/lib/mysql`, con el volumen. Un backup que muere con los datos no es un backup.',
            ),
          ],
        },
        {
          id: 'space',
          text: 'Porque adentro del contenedor no hay lugar',
          reply: [
            lucia(
              'Lugar hay: la capa de escritura crece lo que haga falta. El problema es que se va con el contenedor.',
            ),
          ],
        },
        {
          id: 'mysql-deletes',
          text: 'Porque en `/var/lib/mysql` MySQL lo borraría al arrancar',
          reply: [
            lucia(
              'MySQL no lo borraría. Pero `/var/lib/mysql` es el volumen: un `down -v` como el de hoy se lo lleva junto con la base.',
            ),
          ],
        },
      ],
    },
  ],
  complete: backedUp,
  hints: [
    '`mysqldump` imprime la base entera; lo que imprime tiene que terminar en un archivo del server, no del contenedor. Y la contraseña no la escribas: el contenedor ya la tiene en una variable.',
    'En prod-01: `docker exec lumen-db sh -c \'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen\' > /srv/backups/lumen-2025-12-12.sql`. Sin `-t`. Después, `ls -lh /srv/backups` y `head -5` del archivo.',
    "`docker exec lumen-db sh -c '…mysqldump…'` corre el dump adentro: las comillas simples hacen que `$MYSQL_ROOT_PASSWORD` se lea adentro del contenedor, donde existe. El `>` afuera de las comillas lo ejecuta tu shell, así que el archivo queda en `/srv/backups` del server. Sin `-t`, el warning de la contraseña sale por pantalla y no entra al archivo. Con `ls -lh` ves que pesa unos 46 MB, y `head` empieza con `-- MySQL dump`. Respuesta: «Para que no se pierda con lo que protege: el contenedor o el volumen».",
  ],
  reactions: [
    backupsEmpty,
    typedPasswordLine,
    ...dumpMistakes,
    dumpInside,
    insideLeftOver,
    emptyDump,
    emptyDumpListed,
    taintedDump,
    taintedSeen,
  ],
  closing: [
    lucia('Primer backup de Lumen 🎉 Y que viva en `/srv/backups`, con la fecha en el nombre.'),
    lucia(
      'Ahora, lo más importante: un backup que nunca restauraste es una esperanza, no un backup.',
    ),
  ],
  manual: ['backup-mysqldump'],
  mapReveal: ['act6-backups'],
};

// --- M6.3 -----------------------------------------------------------------------------------------

const MYSQL_REF = /^(docker\.io\/)?(library\/)?mysql(:|@|$)/;

/** Containers of the restore test on prod-01: `docker run` of a MySQL image (no Compose). */
function restoreContainers(ctx: LumenCtx): Container[] {
  const world = serverView(ctx, 'prod')?.world ?? ctx.world;
  return world.containers.filter(
    (c) => c.config.labels['com.docker.compose.project'] === undefined && MYSQL_REF.test(c.image),
  );
}

/** Volumes created on prod-01 during this mission that are still there. */
function testVolumesLeft(ctx: LumenCtx): { name: string; anonymous: boolean }[] {
  const world = serverView(ctx, 'prod')?.world ?? ctx.world;
  const created = new Set<string>();
  for (const i of missionIndexes(ctx)) {
    const e = ctx.events[i];
    if (e?.type === 'volume.created' && hostAt(ctx, i) === 'prod') created.add(e.name);
  }
  return world.volumes
    .filter((v) => created.has(v.name))
    .map((v) => ({ name: v.name, anonymous: isAnonymous(v) }));
}

/** A valid dump restored into a container that is not `lumen-db`, on prod-01, in this mission. */
const restoredOnProd = (ctx: LumenCtx): boolean =>
  missionIndexes(ctx).some((i) => {
    const e = ctx.events[i];
    return (
      e?.type === 'mysql.restored' &&
      e.ok &&
      e.container !== DB &&
      e.tables?.['lumen.orders'] !== undefined &&
      hostAt(ctx, i) === 'prod'
    );
  });

const COUNT_RESTORE = 'counted-restore';
const COUNT_PROD = 'counted-prod';

/** Marker: a count of `lumen.orders` from a restored container on prod-01. */
const countedRestore: LumenReaction = {
  id: COUNT_RESTORE,
  when: (_e, ctx) => {
    const count = ordersCountAt(ctx, ctx.events.length - 1);
    return count?.host === 'prod' && count.container !== DB && restoredOnProd(ctx);
  },
  say: [],
};

/** Marker: a count of `lumen.orders` on prod's `lumen-db`, in this mission. */
const countedProd: LumenReaction = {
  id: COUNT_PROD,
  when: (_e, ctx) => {
    const count = ordersCountAt(ctx, ctx.events.length - 1);
    return count?.host === 'prod' && count.container === DB;
  },
  say: [],
};

const howManyProd: LumenReaction = {
  id: 'how-many-prod',
  holds: (ctx) => fired(ctx, COUNT_RESTORE) && !fired(ctx, COUNT_PROD),
  for: 60_000,
  say: [lucia('¿Y cuántos tiene prod ahora?')],
};

const isInteractive = (args: string[]) =>
  hasShort(args, 'i', 'interactive') || args.some((a) => a === '--interactive=true');

const NO_I_RAN = 'restore-without-i-ran';

/** Marker: a restore command without `-i` (its `<` or pipe reaches `docker exec`, not mysql). */
const noIRan: LumenReaction = {
  id: NO_I_RAN,
  when: (e) => {
    if (e.type !== 'shell.line') return false;
    return simpleCommands(e.line, e.place === 'notebook' ? HOME : e.cwd).some((c) => {
      const call = dockerCall(c.words);
      return (
        call?.sub === 'exec' &&
        !isInteractive(call.args.slice(0, call.args.indexOf(call.operands[0] ?? ''))) &&
        feedsMysql(c.words) &&
        (c.piped || c.redirects.some((r) => r.op === '<'))
      );
    });
  },
  say: [],
};

const noI: LumenReaction = {
  id: 'restore-without-i',
  holds: (ctx) =>
    ctx.fired.includes(NO_I_RAN) &&
    restoreContainers(ctx).some(
      (c) =>
        c.state.status === 'running' && !hasLumen(serverView(ctx, 'prod')?.world ?? ctx.world, c),
    ),
  for: 5_000,
  say: [
    lucia(
      'Volvió enseguida y sin errores, pero no cargó nada: sin `-i`, el `<` le llega a `docker exec` y no al `mysql` de adentro.',
    ),
  ],
};

const uninitialized: LumenReaction = {
  id: 'mysql-uninitialized',
  holds: (ctx) =>
    restoreContainers(ctx).some((c) => c.state.status === 'exited' && c.state.exitCode === 1),
  say: [lucia('Mirá sus logs: MySQL no arranca de cero sin una contraseña de root.')],
};

const misspelledImage: LumenReaction = {
  id: 'misspelled-image',
  when: (e) => e.type === 'terminal.output' && printed(e).includes('pull access denied for'),
  say: [
    lucia(
      'Fijate el nombre de la imagen: `pull access denied` casi siempre es un nombre mal escrito (o un registry privado sin `docker login`).',
    ),
  ],
};

/** The `mysql` words a `docker exec` line runs: inside `sh -c '…'`, or right after the container. */
export function mysqlWords(words: string[]): string[] | undefined {
  const call = dockerCall(words);
  if (call?.sub !== 'exec') return undefined;
  const at = words.findIndex((w, i) => w === '-c' && ['sh', 'bash'].includes(words[i - 1] ?? ''));
  const run =
    at >= 0
      ? (simpleCommands(words[at + 1] ?? '', '/')[0]?.words ?? [])
      : words.slice(words.indexOf(call.operands[0] ?? '') + 1);
  const inner = run[0] === 'exec' ? run.slice(1) : run;
  return inner[0] === 'mysql' ? inner : undefined;
}

/** A `-e` query without quotes: its first word alone is the query, the next is taken as a base. */
export function unquotedQuery(words: string[]): boolean {
  const mysql = mysqlWords(words);
  if (!mysql) return false;
  const at = mysql.findIndex((w) => w === '-e' || w === '--execute');
  if (at < 0) return false;
  const query = mysql[at + 1] ?? '';
  return !/\s/.test(query) && mysql.slice(at + 2).some((w) => !w.startsWith('-'));
}

const unquoted: LumenReaction = {
  id: 'query-unquoted',
  when: (e) =>
    e.type === 'shell.line' &&
    lineHost(e) === 'prod' &&
    simpleCommands(e.line, HOME).some((c) => unquotedQuery(c.words)),
  say: [
    lucia(
      'La consulta va entera entre comillas dobles después de `-e`: `-e "SHOW TABLES"`. Sin comillas, `mysql` se queda con la primera palabra como consulta, y la que sigue la toma como el nombre de una base.',
    ),
  ],
};

/** A query on the test MySQL before the backup was loaded into it: `lumen` does not exist yet. */
const notLoadedYet: LumenReaction = {
  id: 'restore-not-loaded',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || fired(ctx, NO_I_RAN) || restoredOnProd(ctx)) return false;
    if (!printed(e).includes("Unknown database 'lumen'")) return false;
    const s = screen(ctx, ctx.events.length - 1);
    if (s?.host !== 'prod' || s.line === null) return false;
    return simpleCommands(s.line, s.cwd).some((c) => {
      const call = dockerCall(c.words);
      const target = call?.sub === 'exec' ? call.operands[0] : undefined;
      return target !== undefined && target !== DB && mysqlWords(c.words) !== undefined;
    });
  },
  say: [
    lucia(
      'Todavía está vacía: es un MySQL nuevo, sin la base `lumen`. Primero cargale el backup (el paso 3), y después contás.',
    ),
  ],
};

const testCleaned = (ctx: LumenCtx) =>
  restoreContainers(ctx).length === 0 && testVolumesLeft(ctx).length === 0;

/** After the question: the container is gone and a volume of the test is not, 30 s later. */
const volumeLeft: LumenReaction = {
  id: 'volume-left',
  holds: (ctx) =>
    answered('m63-snapshot')(ctx) &&
    restoreContainers(ctx).length === 0 &&
    testVolumesLeft(ctx).length > 0,
  for: 30_000,
  say: (ctx) => [
    testVolumesLeft(ctx).some((v) => !v.anonymous)
      ? lucia('Quedó su volumen: `docker volume ls`. Con un nombre, se borra por su nombre.')
      : lucia(
          'Quedó un volumen anónimo: MySQL pide uno en `/var/lib/mysql`, y como no le diste un nombre, Docker creó uno. `docker rm` no lo borra solo (salvo con `-v`).',
        ),
  ],
};

/** `docker volume prune` confirmed, and the test's named volume is still there. */
const pruneKeptNamed: LumenReaction = {
  id: 'prune-kept-named',
  when: (e, ctx) => {
    if (e.type !== 'prompt.answered' || !e.confirmed) return false;
    const call = dockerCall(e.argv);
    return (
      call?.group === 'volume' &&
      call.sub === 'prune' &&
      testVolumesLeft(ctx).some((v) => !v.anonymous)
    );
  },
  say: [
    lucia(
      '`volume prune` solo borra los anónimos: hace unos años borraba todos los que nadie usaba, y más de uno perdió una base parada así. Para uno con nombre, `docker volume rm`.',
    ),
  ],
};

/** The path of the user's latest valid backup on prod-01 (the hint names it). */
const latestBackup = (ctx: LumenCtx): string | undefined =>
  [...backupsOn(ctx, 'prod')].sort((a, b) => b.mtime - a.mtime)[0]?.path;

const RUN_TEST =
  '`docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba -v restore_test:/var/lib/mysql mysql:8.0`';
const restoreLine = (path: string) =>
  `mirá \`docker logs restore-test\` hasta el último \`ready for connections\`. Después \`docker exec -i restore-test sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < ${path}\` y contá con \`-e "SELECT COUNT(*) FROM lumen.orders"\`.`;

const m63: LumenMission = {
  id: M63,
  title: 'Probá que vuelve',
  type: 'intervene',
  // In four numbered steps, with the MySQL parts given and the Docker parts explained (Uri's
  // playtest, 2026-12-14: he created the test MySQL and queried it before loading the backup, and
  // «limpiá» did not say what to remove).
  trigger: [
    lucia(
      'Ahora probemos que el backup vuelve: lo cargamos en un MySQL de prueba, acá en prod-01, y contamos los pedidos. Son cuatro pasos.',
    ),
    lucia(
      '**1. Levantalo** con `docker run -d`: mismo `mysql:8.0`, con otro nombre. Un MySQL nuevo necesita una contraseña de root para arrancar (`-e MYSQL_ROOT_PASSWORD=…`, una de prueba), y dale su propio volumen con nombre (`-v <volumen>:/var/lib/mysql`), así después sabés qué borrar.',
    ),
    lucia(
      '**2. Esperá** a que esté listo: MySQL tarda unos segundos en arrancar de cero. Está listo cuando en sus logs aparece el último `ready for connections`.',
    ),
    lucia(
      '**3. Cargale el backup.** Arranca vacío: no tiene la base `lumen` hasta que se la cargues. `mysql -uroot -p"$MYSQL_ROOT_PASSWORD"`, sin nada más, lee SQL de su entrada y lo ejecuta. El archivo se la da tu shell con `< /srv/backups/<archivo>` al final, y `docker exec` solo le pasa tu entrada al contenedor con `-i`. Como en el backup, el `mysql` va adentro de `sh -c \'…\'`.',
    ),
    lucia(
      '**4. Contá los pedidos**, en la de prueba y en `lumen-db`. Con `-e`, `mysql` corre una consulta y te muestra el resultado: `mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "SELECT COUNT(*) FROM lumen.orders"`. La consulta va entre comillas dobles, porque adentro de `sh -c \'…\'` no pueden ser simples.',
    ),
  ],
  goal: 'Restaurá el backup en un MySQL de prueba, contá los pedidos ahí y en prod, y después borrá el contenedor y el volumen de la prueba.',
  questions: [
    {
      id: 'm63-snapshot',
      ask: [lucia('Prod tiene más pedidos que la restaurada. ¿Qué pedidos tiene el backup?')],
      // Asked once the restored count is on screen (her question states that prod has more).
      askWhen: (ctx) => fired(ctx, COUNT_RESTORE),
      gate: (ctx) => fired(ctx, COUNT_RESTORE) && fired(ctx, COUNT_PROD),
      disabledText:
        'Vas a poder responder cuando hayas contado los pedidos en la restaurada y en prod.',
      options: [
        {
          id: 'auto',
          text: 'Todos: el backup se va actualizando solo',
          reply: [
            lucia(
              'Ojalá 😅 Es un archivo: lo que se escribió cuando corrió `mysqldump`, y nada más.',
            ),
          ],
        },
        {
          id: 'at-backup',
          text: 'Los que había cuando hice el backup',
          correct: true,
          reply: [
            lucia(
              'Eso: un backup es una foto. Lo que entró después no está. Por eso se hacen seguido: cuánto podés perder es lo que pasa entre uno y otro.',
            ),
            lucia(
              'Anduvo 🙌 Ahora, regla 4: que no quede nada de la prueba. Ni el contenedor ni su volumen.',
            ),
          ],
        },
        {
          id: 'unfinished',
          text: 'Faltan algunos: el restore no terminó',
          reply: [
            lucia('Terminó: salió con 0. La diferencia son los pedidos que entraron después.'),
          ],
        },
        {
          id: 'test-db',
          text: 'Los mismos que prod: la diferencia es de la base de prueba',
          reply: [
            lucia(
              'La de prueba tiene exactamente lo que dice el archivo. La diferencia está en el tiempo.',
            ),
          ],
        },
      ],
    },
  ],
  complete: (ctx) => restoredOnProd(ctx) && fired(ctx, COUNT_RESTORE) && testCleaned(ctx),
  hints: [
    'Para probar un backup, cargalo en una base que no sea la de prod, con la misma versión de MySQL. Y antes de cargar, esperá a que esté lista.',
    (ctx) => {
      const path = latestBackup(ctx);
      return path
        ? `${RUN_TEST}; ${restoreLine(path)}`
        : `Primero necesitás el backup: el de recién ya no está en \`/srv/backups\`. Hacelo de nuevo como en la misión anterior, y después: ${RUN_TEST}; ${restoreLine('/srv/backups/lumen-2025-12-12.sql')}`;
    },
    'Con el MySQL de prueba listo, `docker exec -i` le pasa el archivo al `mysql` de adentro (sin `-i` no le llega nada; con `-t` Docker se niega). El conteo da los pedidos del momento del backup: prod tiene más, los que entraron después. Respuesta: «Los que había cuando hice el backup». Al final, `docker rm -f restore-test` y `docker volume rm restore_test`.',
  ],
  reactions: [
    countedRestore,
    countedProd,
    howManyProd,
    noIRan,
    noI,
    notLoadedYet,
    unquoted,
    uninitialized,
    misspelledImage,
    volumeLeft,
    pruneKeptNamed,
  ],
  closing: [lucia('Impecable. Ahora sabemos que el backup vuelve.')],
  manual: ['restore-test'],
  mapReveal: ['act6-restore'],
};

// --- Challenge ------------------------------------------------------------------------------------

/** Caro's orders on staging (her reload). */
export const CARO_ORDERS = 12;

const NICO_ASKS = 'nico-asks';
const NICO_WIPES = 'nico-wipes';

/** A valid backup of staging's database on staging-01's disk with Caro's orders. */
const stagingBackup = (ctx: LumenCtx): boolean =>
  backupsOn(ctx, 'staging').some((d) => ordersIn(d) >= CARO_ORDERS);

const nicoAsks: LumenReaction = {
  id: NICO_ASKS,
  holds: stagingBackup,
  say: [nico('¿Ya puedo? Dale, voy.')],
};

/** Nico waits 20 s after the backup and wipes staging (the same `down -v` + `up -d`). */
const nicoWipes: LumenReaction = {
  id: NICO_WIPES,
  holds: (ctx) => fired(ctx, NICO_ASKS) && stagingBackup(ctx),
  for: 20_000,
  effects: ['staging.nico-wipe'],
  say: [nico('Listo, staging desde cero ✅ Te lo dejo.')],
};

const nicoNudge: LumenReaction = {
  id: 'nico-nudge',
  holds: (ctx) => !fired(ctx, NICO_ASKS) && !stagingBackup(ctx),
  for: 180_000,
  say: [nico('¿Ya puedo? 😬')],
};

const RESTORED_STAGING = 'restored-staging';

/** Marker: after Nico's wipe, a dump loaded into staging's new `lumen-db`. */
const restoredStaging: LumenReaction = {
  id: RESTORED_STAGING,
  when: (e, ctx) =>
    e.type === 'mysql.restored' &&
    e.ok &&
    e.container === DB &&
    fired(ctx, NICO_WIPES) &&
    hostAt(ctx, ctx.events.length - 1) === 'staging',
  say: [],
};

/** After the wipe: Caro's orders restored into staging's new `lumen-db`. */
function restoredOnStaging(ctx: LumenCtx): boolean {
  if (!fired(ctx, RESTORED_STAGING)) return false;
  const world = serverView(ctx, 'staging')?.world;
  // At least hers: a purchase in staging's store after the restore adds one (Uri's playtest).
  return (
    world !== undefined && (ordersOf(world, containerOn(ctx, 'staging', DB)) ?? 0) >= CARO_ORDERS
  );
}

const COUNT_STAGING = 'counted-staging';

/** Marker: after the restore, a count of 12 on staging's `lumen-db`. */
const countedStaging: LumenReaction = {
  id: COUNT_STAGING,
  when: (_e, ctx) => {
    if (!restoredOnStaging(ctx)) return false;
    const count = ordersCountAt(ctx, ctx.events.length - 1);
    return count?.host === 'staging' && count.container === DB && count.value >= CARO_ORDERS;
  },
  say: [],
};

const insideOnStaging: LumenReaction = {
  id: 'dump-inside-staging',
  holds: (ctx) =>
    layerDumps(containerOn(ctx, 'staging', DB)).length > 0 &&
    backupsOn(ctx, 'staging').length === 0,
  for: 15_000,
  say: [lucia('Ese backup se va con el `down -v` de Nico 😬')],
};

/** A dump of prod written in the challenge, and none of staging. */
const prodInstead: LumenReaction = {
  id: 'prod-backup-instead',
  holds: (ctx) => {
    if (backupsOn(ctx, 'staging').length > 0) return false;
    const backups = new Set(backupsOn(ctx, 'prod').map((d) => d.path));
    return missionIndexes(ctx).some((i) => {
      const e = ctx.events[i];
      if (e?.type !== 'shell.line' || lineHost(e) !== 'prod' || !e.line.includes('mysqldump'))
        return false;
      return writtenPaths(e.line, e.place === 'notebook' ? HOME : e.cwd).some((p) =>
        backups.has(p),
      );
    });
  },
  say: [lucia('Ese es de prod 🙂 Los pedidos de Caro están en staging.')],
};

const tooEarly: LumenReaction = {
  id: 'restored-too-early',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    hostAt(ctx, ctx.events.length - 1) === 'staging' &&
    printed(e).includes('ERROR 2002'),
  say: [
    lucia(
      'MySQL todavía está arrancando de cero. Mirá `docker logs lumen-db`: está listo cuando aparece el último `ready for connections`, el del puerto 3306.',
    ),
  ],
};

/**
 * Root's password with the user `lumen` (Uri's playtest, 2026-12-14): Access denied. Only `-uroot`
 * is named: on prod, `lumen`'s `$MYSQL_PASSWORD` in the container is not its password any more.
 */
export const rootPasswordOtherUser: LumenReaction = {
  id: 'root-password-other-user',
  when: (e) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    e.line.includes('MYSQL_ROOT_PASSWORD') &&
    printed(e).includes("Access denied for user 'lumen'"),
  say: [
    lucia(
      'Esa es la contraseña de root, pero el usuario es `lumen`: no van juntos. Con `$MYSQL_ROOT_PASSWORD`, el usuario es `-uroot`.',
    ),
  ],
};

const challenge: LumenMission = {
  id: CHALLENGE6,
  title: 'Los pedidos de Caro',
  type: 'challenge',
  // Caro's team reloads 12 test orders on staging.
  effects: ['staging.caro-orders'],
  trigger: (ctx) => [
    caroSays(ctx, '¡Ya cargamos 12 pedidos de nuevo! 🙌'),
    nicoSays(
      ctx,
      'Necesito probar las migraciones desde cero otra vez 😬 ¿Me avisan cuándo puedo?',
    ),
    lucia(
      'Te lo dejo a vos: que Nico pueda borrar staging y que los pedidos de Caro vuelvan después. Sin ayudita 😉',
    ),
  ],
  goal: 'Que los pedidos de Caro sobrevivan a lo de Nico.',
  questions: [
    {
      id: 'ch6-caro',
      ask: [caro('¿Ya están mis pedidos?')],
      askWhen: restoredOnStaging,
      gate: (ctx) => fired(ctx, COUNT_STAGING),
      disabledText:
        'Vas a poder responder cuando hayas contado los pedidos en la base de staging, después del restore.',
      options: [
        {
          id: 'restored',
          text: 'Sí: los 12, recuperados del backup',
          correct: true,
          reply: [
            caro('¡Genial! 🙌 La próxima, avísenme antes de borrar y los guardo yo también 😅'),
          ],
        },
        {
          id: 'untouched',
          text: 'Sí: el `down -v` de Nico no los tocó',
          reply: [caro('¿Y entonces por qué no estaban hace un rato? 🤔')],
        },
        {
          id: 'mysql-alone',
          text: 'Sí: MySQL los recuperó solo del volumen viejo',
          reply: [caro('¿Solo? 😮 Lucía dice que el volumen viejo ya no existe…')],
        },
      ],
    },
  ],
  complete: restoredOnStaging,
  hints: [
    'Antes de que Nico borre, los pedidos tienen que quedar en algún lado que su `down -v` no toque. Después, de vuelta adentro.',
    'Es lo mismo que hiciste con prod, pero en staging-01: un backup a un archivo del server, y después del borrado, restaurarlo en la base nueva.',
    'En staging-01: `docker exec lumen-db sh -c \'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen\' > /srv/backups/staging.sql`. Cuando Nico termine y MySQL esté listo, `docker exec -i lumen-db sh -c \'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"\' < /srv/backups/staging.sql`, y contá los pedidos. Respuesta para Caro: «Sí: los 12, recuperados del backup».',
  ],
  reactions: [
    nicoAsks,
    nicoWipes,
    restoredStaging,
    nicoNudge,
    countedStaging,
    insideOnStaging,
    prodInstead,
    tooEarly,
  ],
  closing: [lucia('Eso es un backup que sirve: hecho, probado y restaurado 👌')],
};

// --- Act close: the Wiki update -------------------------------------------------------------------

const wikiClose: LumenMission = {
  id: WIKI6,
  title: 'La wiki',
  type: 'answer',
  // W9 and W11 are applied at Lucía's first message.
  effects: ['wiki.w9', 'wiki.w11'],
  trigger: [
    lucia('Antes de irnos, la wiki. Lo de la regla 3 y los backups lo escribo yo.'),
    lucia('El runbook, vos.'),
  ],
  goal: 'Ayudala a Lucía a sumar a la wiki lo que aprendiste hoy.',
  questions: [
    {
      id: 'w10-backup',
      ask: [lucia('En el runbook: ¿cómo se hace un backup de la base?')],
      options: [
        {
          id: 'tmp',
          text: '`mysqldump` adentro del contenedor, en `/tmp`',
          reply: [lucia('Y se va con el próximo `up -d` que recree la base.')],
        },
        {
          id: 'exec-dump',
          text: '`docker exec … mysqldump` a un archivo en `/srv/backups`, y probarlo en un MySQL aparte',
          correct: true,
          effects: ['wiki.w10'],
          reply: [lucia('Eso. Y sin `-t`.')],
        },
        {
          id: 'copy-volume',
          text: 'Copiar la carpeta del volumen, `/var/lib/docker/volumes/lumen_dbdata`',
          reply: [
            lucia(
              'Con la base andando, copiar sus archivos te da un backup a medio escribir. `mysqldump` es consistente.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [],
  closing: [],
};

// --- The act ---------------------------------------------------------------------------------------

export const act6: Act<DockerWorld, LumenEvent> = {
  id: 'act6',
  title: 'Acto 6 — ¿Dónde están los pedidos?',
  initialState: act6World,
  transition: [],
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'En staging desaparecieron los pedidos de prueba. Encontrás dónde viven los datos de un contenedor, qué comando se los llevó, y armás un backup que de verdad se pueda restaurar.',
    topics: [
      'Volúmenes: dónde viven los datos',
      'Qué los borra y qué no',
      'Backups con mysqldump',
      'Probar que el backup vuelve',
    ],
    commands: ['docker volume ls', 'docker volume inspect', 'docker compose down', 'mysqldump'],
  },
  intro: 'Al día siguiente',
  premise:
    'Viernes. En staging desaparecieron los pedidos de prueba de Soporte. Antes de culpar a nadie: ¿dónde viven los datos en Docker, qué los borra, y qué pasaría si le tocara a prod?',
  assumes:
    'Este acto asume que ya sabés moverte por `prod-01` (`ssh`, `cd`, `ls -la`, `cat`), usar `docker ps`, `logs`, `exec`, `inspect` (con `-f`) y `docker run`, que la configuración vive en el `compose.yaml` y el `.env` de `/srv/lumen` y se aplica con `docker compose up -d` (que recrea lo que cambió), y que `docker compose down` baja y borra los contenedores del proyecto. Que una imagen tiene capas que no se editan, y que la API ya corre la v2 (`d2f6b18`).',
  // Every entry up to Act 5 is available from the start of Act 6.
  manual: MANUAL.filter((e) => e.act <= 5).map((e) => e.id),
  mapStart: ['all', 'env-file', 'resources', 'images', 'act5', 'deploy', 'storage'],
  mapReveal: ['act6'],
  reactions: [
    dockerOnNotebook,
    sshFromProd,
    literalPasswordElsewhere,
    rootPasswordOtherUser,
    volumeInUse,
    editsFiles,
    storeDown,
  ],
  // First match answers: each host's form before the general one.
  guards: [
    composeDownStaging,
    composeDown,
    upAttached,
    rollbackImages,
    pruneAllStaging,
    pruneAll,
    outsideIncident,
    theStoreOnProd,
    restoreIntoProd,
    dumpIntoSeed,
    overwritesProjectFile,
  ],
  // M6.1 and the challenge are talks with Caro and Nico: they happen in the team's channel.
  missions: [teamMission(m61), m62, m63],
  challenge: teamMission(challenge),
  epilogue: wikiClose,
  closing: [
    lucia(
      'Hoy no se rompió nada en prod, y igual fue el día más importante de la semana 😄 Ahora sabemos dónde viven los datos, qué los borra, y que el backup vuelve.',
    ),
    lucia('El lunes sale la v2.1 con recomendaciones. Buen finde 🙂'),
  ],
  estimatedMinutes: 26,
};
