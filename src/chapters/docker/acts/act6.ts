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
import { composeCalls, storeDown, upAttached } from './act2';
import { EDITORS, PROJECT_FILES, STOPPED } from './edits';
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
  volumeDumps,
  writtenPaths,
  type HostKey,
} from './servers';
import { closingThenWait, dockerOnNotebookAt, nextCommandOr45s } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

export const M61 = 'M6.1';
export const M62 = 'M6.2';
export const M63 = 'M6.3';
export const CHALLENGE6 = 'M6.challenge';
/** Act 6's close: the Wiki update. */
export const WIKI6 = 'M6.wiki';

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
      'Por suerte no te deja: un contenedor lo está usando 😅 Aunque estuviera parado, tampoco: lo que lo libera es borrar el contenedor, como hizo el `down` de Nico.',
    ),
  ],
};

/**
 * An editor on the project folder's other files (staging's seed; `.env` and `compose.yaml` are the
 * user's to edit, D250). Once per mission.
 */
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
          .map((a) => normalizePath(a, e.cwd, HOME))
          .some((p) => p.startsWith(`${PROJECT_DIR}/`) && !PROJECT_FILES.includes(p)),
    );
  },
  say: (_ctx, e) => [
    lineHost(e) === 'staging'
      ? lucia('Los archivos de staging los maneja Nico 🙂')
      : lucia('El `.env` lo toco yo 🙂 Pasame lo que haya que poner.'),
  ],
};

// --- M6.1 -----------------------------------------------------------------------------------------

/** Question 1: the user's report of what MySQL's logs say (D198). */
export const M61_REPORT = 'm61-report';
/** Question 2: the user's report of when the volume was created. */
export const M61_VOLUME = 'm61-volume';

const reported = (ctx: LumenCtx) => ctx.answers[M61_REPORT] !== undefined;
const volumeReported = (ctx: LumenCtx) => ctx.answers[M61_VOLUME] !== undefined;

/** `CreatedAt` as `docker volume inspect` prints it. */
const createdAt = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** MySQL's init lines in `lumen-db`'s log: any of them says it started from an empty directory. */
const INIT_LINES = [
  '[Entrypoint]: Initializing database files',
  '[Entrypoint]: Database files initialized',
  '[Entrypoint]: Creating database lumen',
  '[Entrypoint]: MySQL init process done. Ready for start up.',
];

/** Some output on staging-01 matched (any reader: `docker logs`, filters, `compose logs`). */
const seenOnStaging = (ctx: LumenCtx, match: (text: string, line: string) => boolean) =>
  ctx.events.some((_, i) => {
    const s = screen(ctx, i);
    return s?.host === 'staging' && s.line !== null && match(s.text, s.line);
  });

/** Question 1's gate: on staging-01, one of MySQL's init lines (the log only, D198). */
const sawInit = (ctx: LumenCtx): boolean =>
  seenOnStaging(ctx, (text) => INIT_LINES.some((l) => text.includes(l)));

/** Question 2's gate: on staging-01, `lumen_dbdata`'s `CreatedAt` (a `volume inspect`). */
function sawCreatedAt(ctx: LumenCtx): boolean {
  const volume = serverView(ctx, 'staging')?.world.volumes.find((v) => v.name === 'lumen_dbdata');
  if (!volume) return false;
  const stamp = createdAt(volume.created);
  return seenOnStaging(
    ctx,
    (text, line) =>
      text.includes(stamp) && (text.includes('lumen_dbdata') || line.includes('lumen_dbdata')),
  );
}

const SEED_LOG = 'running /docker-entrypoint-initdb.d/01-catalogo.sql';
const SEED_COMPOSE = './seed:/docker-entrypoint-initdb.d:ro';

/**
 * How the output at `index` showed staging's `lumen-db` bind of `/srv/lumen/seed` (D199): its
 * `.Mounts` (any `inspect` of it that printed the mount) or the `compose.yaml` line. The init log's
 * `running …` line and `ls seed` show the file, not the mount: they do not count.
 */
function mountSeenAt(ctx: LumenCtx, index: number): 'mounts' | 'compose' | undefined {
  const s = screen(ctx, index);
  if (s?.host !== 'staging' || s.line === null) return undefined;
  const world = serverView(ctx, 'staging')?.world;
  const inspected =
    world !== undefined &&
    s.text.includes('/docker-entrypoint-initdb.d') &&
    dockerCalls(s.line).some((words) => {
      const call = dockerCall(words);
      return (
        call?.sub === 'inspect' &&
        call.group === '' &&
        call.operands.some((ref) => resolveContainer(world, ref)?.name === DB)
      );
    });
  if (inspected) return 'mounts';
  return s.text.includes(SEED_COMPOSE) ? 'compose' : undefined;
}

/** What showed the bind mount so far: `.Mounts`, or only `compose.yaml` (undefined: nothing). */
function mountSeen(ctx: LumenCtx): 'mounts' | 'compose' | undefined {
  let seen: 'mounts' | 'compose' | undefined;
  for (let i = 0; i < ctx.events.length; i++) {
    const how = mountSeenAt(ctx, i);
    if (how === 'mounts') return how;
    seen ??= how;
  }
  return seen;
}

const MOUNT_NOW = 'm61-mount-seen';
const MOUNT_BEFORE = 'm61-mount-seen-before';

/** A mission after another one's closing, or a split block, waits for the next command or 10 s (D238). */
const NEXT_OR = 10_000;

// M6.1's pacing (D238): question 1's reply carries lines 6–7; lines 8–9 come on the next command
// or 10 s after; question 2's reply carries line 10; lines 11–12 and Nico's «Tickets» line on the
// next command or 10 s; Caro's «Tickets» line and line 13 (two messages) on the next one.
const M61_LINE_8 = 'm61-line-8';
/** Lines 11–12 (Nico owns the `down -v`): the Map's ghost volume appears with them. */
export const M61_NICO = 'm61-nico';
const M61_LINE_13 = 'm61-line-13';
const M61_LINES_14_15 = 'm61-lines-14-15';

const afterReport = nextCommandOr45s('m61-report', reported, NEXT_OR);
const afterVolume = nextCommandOr45s('m61-volume', volumeReported, NEXT_OR);
const afterNico = nextCommandOr45s('m61-nico', (ctx) => fired(ctx, M61_NICO), NEXT_OR);
const line13Said = (ctx: LumenCtx) => fired(ctx, M61_LINE_13);

/** Marker: after line 13, an output that showed the bind mount (lines 14–15 follow at once). */
const mountSeenNow: LumenReaction = {
  id: MOUNT_NOW,
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    line13Said(ctx) &&
    mountSeenAt(ctx, ctx.events.length - 1) !== undefined,
  say: [],
};

/** Marker: the bind mount was seen before line 13; lines 14–15 come about 3 s after it. */
const mountSeenBefore: LumenReaction = {
  id: MOUNT_BEFORE,
  holds: (ctx) => line13Said(ctx) && mountSeen(ctx) !== undefined,
  for: 3_000,
  say: [],
};

/** Manual: `volumes-and-data` with Lucía's line 7, `volume-lifecycle` with her line 10. */
const volumesManual: LumenReaction = {
  id: 'm61-volumes-manual',
  holds: reported,
  unlocks: ['volumes-and-data'],
  say: [],
};
const lifecycleManual: LumenReaction = {
  id: 'm61-lifecycle-manual',
  holds: volumeReported,
  unlocks: ['volume-lifecycle'],
  say: [],
};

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
  // Before line 10, `down -v` has not been named yet.
  say: (ctx) => [
    lucia(
      `Ese es el de redis: su imagen pide un volumen en \`/data\`, y como nuestro \`compose.yaml\` no le da uno con nombre, Docker le crea uno anónimo. ${
        volumeReported(ctx)
          ? 'También es de hoy: `down -v` borra los anónimos del proyecto.'
          : 'También es de hoy.'
      }`,
    ),
  ],
};

const M61_HINTS: [string, string, string][] = [
  [
    'Si los pedidos desaparecieron, empezá por la base: sus logs cuentan cómo arrancó esta vez.',
    'En staging-01 (`ssh staging-01` desde tu notebook): `docker logs lumen-db`. Las primeras líneas, las de `[Entrypoint]`, dicen qué hizo MySQL al arrancar.',
    'Los logs de `lumen-db` en staging empiezan hoy temprano con `Initializing database files`, `Creating database lumen`…: MySQL arrancó bien, pero inicializó una base nueva. Respuesta: «MySQL arrancó bien, pero de cero: hoy temprano inicializó una base nueva».',
  ],
  [
    'Si MySQL arrancó de cero, no encontró sus datos. ¿Es el mismo volumen de ayer?',
    'En staging-01: `docker volume ls`, y después `docker volume inspect lumen_dbdata`. Mirá `CreatedAt`.',
    '`lumen_dbdata` se creó hoy temprano, a la misma hora en que MySQL inicializó la base: el volumen de ayer ya no existe. Respuesta: «Es nuevo: se creó hoy temprano, a la misma hora en que MySQL arrancó de cero».',
  ],
  [
    'Lucía quiere que veas cómo llega la carpeta del seed a la base: qué tiene montado `lumen-db`.',
    "En staging-01: `docker inspect -f '{{json .Mounts}}' lumen-db`, o `cat /srv/lumen/compose.yaml`.",
    '`.Mounts` lista dos montajes: `"Type":"bind"`, de `/srv/lumen/seed` en `/docker-entrypoint-initdb.d`, de solo lectura, y `"Type":"volume"`, de `lumen_dbdata` en `/var/lib/mysql`. Con verlos alcanza.',
  ],
];

/** Hints by stage (D198): none names what Lucía has not introduced yet. */
const m61Stage = (ctx: LumenCtx) => (line13Said(ctx) ? 2 : reported(ctx) ? 1 : 0);
const m61Hint =
  (level: 0 | 1 | 2) =>
  (ctx: LumenCtx): string =>
    M61_HINTS[m61Stage(ctx)]?.[level] ?? '';

const BIND_MOUNT =
  'Eso es un **bind mount**. Se parece a un volumen, pero la carpeta es tuya, no de Docker: Docker no la maneja ni la borra nunca. Por eso el `down -v` no la tocó.';

/** Lines 8 to 13, in blocks of at most three (D238). */
const m61Paced: LumenReaction[] = [
  ...afterReport.reactions,
  {
    id: M61_LINE_8,
    holds: afterReport.done,
    say: [
      lucia(
        'Lo importante es que el volumen **sobrevive al contenedor**: si el contenedor se borra o se recrea, el volumen sigue ahí, con todo adentro. Anoche la base de prod se recreó y no perdió nada por eso.',
      ),
    ],
  },
  ...afterVolume.reactions,
  {
    id: M61_NICO,
    holds: afterVolume.done,
    say: [
      // Nico never introduces himself in Act 6 (D203).
      nico(
        'Uh… fui yo 🙈 Hoy temprano hice `down -v` en staging para probar las migraciones desde cero. No sabía que Caro tenía pedidos ahí, perdón.',
      ),
      lucia('Staging es para eso, tranqui.'),
      // Caro hears it in «Tickets», in her terms (D196).
      inTickets(nico('Caro, perdón: los pedidos de staging me los llevé yo, probando algo 🙈')),
    ],
  },
  ...afterNico.reactions,
  {
    id: M61_LINE_13,
    holds: afterNico.done,
    // Line 13 in two messages, without the command (D237): it is the stage's hint 2.
    say: [
      caro('Bueno, los cargamos de nuevo más tarde 😅'),
      lucia(
        'Y lo de los productos, que Caro dijo que sí están, tiene sentido. Los pedidos los cargó su equipo a mano: vivían solamente en el volumen.',
      ),
      lucia(
        'Los productos los carga un archivo que Nico dejó en el server, en `/srv/lumen/seed`. ¿Cómo llega a la base? Fijate qué tiene montado `lumen-db`.',
      ),
    ],
  },
];

/** Lines 14 and 15 read what the user has on screen (D205). */
const m61Lines1415: LumenReaction = {
  id: M61_LINES_14_15,
  holds: (ctx) => fired(ctx, MOUNT_NOW) || fired(ctx, MOUNT_BEFORE),
  say: (ctx) => {
    const mounts = mountSeen(ctx) === 'mounts';
    const seedLog = seenOnStaging(ctx, (text) => text.includes(SEED_LOG));
    return [
      lucia(
        mounts
          ? `Ahí está: además del volumen (\`"Type":"volume"\`, en \`/var/lib/mysql\`), tiene montada la carpeta \`/srv/lumen/seed\` del server en \`/docker-entrypoint-initdb.d\`: \`"Type":"bind"\`. ${BIND_MOUNT}`
          : `Ahí está, abajo de \`volumes:\` en \`db\`: además de \`dbdata\`, el volumen, la línea \`./seed:/docker-entrypoint-initdb.d:ro\` monta la carpeta \`seed\` del server adentro de la base. ${BIND_MOUNT}`,
      ),
      lucia(
        `Sirve para darle al contenedor archivos que querés tener a mano en el server: configuración, scripts, o este catálogo. Nico la montó en \`/docker-entrypoint-initdb.d\`, que es donde la imagen de MySQL busca qué correr cuando arranca con la base vacía. Por eso hoy, al arrancar de cero, cargó los productos sola.${
          seedLog
            ? ' Es la línea `running /docker-entrypoint-initdb.d/01-catalogo.sql` que viste en los logs.'
            : ''
        }`,
      ),
    ];
  },
};

const afterLines1415 = nextCommandOr45s(
  'm61-lines-14-15',
  (ctx) => fired(ctx, M61_LINES_14_15),
  NEXT_OR,
);

/** The closing, on the next command or 10 s after line 15; M6.2 on the next one (D238). */
const closeM61 = (() => {
  const closing = closingThenWait(
    'm61',
    afterLines1415.done,
    (ctx) => [
      lucia(
        mountSeen(ctx) === 'mounts'
          ? 'Y fijate el `"RW":false`: es de solo lectura, la base la lee pero no la puede cambiar. En el `compose.yaml` de staging lo ves también, abajo de `volumes:` en `db`: `./seed:/docker-entrypoint-initdb.d:ro`.'
          : "Y el `:ro` del final la monta de solo lectura: la base la lee, pero no la puede cambiar. En el contenedor lo ves con `docker inspect -f '{{json .Mounts}}' lumen-db`.",
      ),
      lucia(
        'En prod no hay seed, y no lo queremos. Y eso es lo que me preocupa: allá, lo que se pierde no vuelve de ningún lado.',
      ),
    ],
    NEXT_OR,
  );
  return {
    complete: closing.complete,
    reactions: [m61Lines1415, ...afterLines1415.reactions, ...closing.reactions],
  };
})();
const m61: LumenMission = {
  id: M61,
  title: '¿Dónde están los pedidos?',
  type: 'answer',
  // The mission is said in «Devs»; Caro's lines and the answers to her, in «Tickets» (D195–D197).
  trigger: (ctx) => [
    lucia(
      `${wrote(ctx, LUCIA) ? '¡Buen día!' : '¡Buenas!'} Te pongo al día de anoche: roté la contraseña de la base, como dijimos ayer. La cambié adentro de MySQL, después en el \`.env\`, y un \`up -d\` recreó todo lo que la usa. Anduvo 👌`,
    ),
    // Caro and Nico do not introduce themselves again after a jump (D203; Uri, 2026-12-14).
    caro(
      'Chicos, ¿alguien tocó staging? Ayer a la tarde cargamos 30 pedidos de prueba para probar los cupones y hoy no hay ninguno 😟 Los productos sí están.',
    ),
    inTickets(lucia('Caro, ya lo estamos mirando 👀 Te aviso apenas sepamos algo.')),
    lucia(
      '¿Me lo mirás vos? Fijate por qué se borraron los pedidos. Staging está en otro server, `staging-01`: entrás como a prod, con `ssh staging-01` desde tu notebook.',
    ),
  ],
  goal: (ctx) =>
    line13Said(ctx)
      ? 'Mirá qué tiene montado la base de staging.'
      : 'Averiguá en staging por qué se borraron los pedidos de Caro.',
  questions: [
    {
      id: M61_REPORT,
      // Line 5 is the ask: Lucía waits for the user's report (D198).
      ask: [
        lucia(
          'Yo arrancaría por la base: fijate en sus logs cómo arrancó. Avisame cuando veas algo.',
        ),
      ],
      gate: sawInit,
      disabledText: 'Vas a poder contarle cuando hayas mirado los logs de la base de staging.',
      options: [
        {
          id: 'fresh-start',
          text: 'MySQL arrancó bien, pero de cero: hoy temprano inicializó una base nueva',
          correct: true,
          reply: [
            lucia(
              'Eso: arrancó de cero, como si fuera la primera vez. O sea que no encontró sus datos.',
            ),
            lucia(
              'Es que los datos de la base no viven en el contenedor: viven en un **volumen**. Es un espacio en el disco del server que maneja Docker y que se monta adentro del contenedor; acá, en `/var/lib/mysql`, donde MySQL guarda todo.',
            ),
            // Lines 8–9 on the next command or 10 s (D238).
          ],
        },
        {
          id: 'error',
          text: 'MySQL tiró un error al arrancar y perdió los datos',
          reply: [
            lucia(
              '¿Dónde ves un error? No hay ningún `[ERROR]`: los `[Warning]` son avisos de configuración, no fallas. Fijate qué dice que hizo al arrancar: las líneas `[Entrypoint]`.',
            ),
          ],
        },
        {
          id: 'nothing',
          text: 'Nada raro: arrancó y quedó lista',
          reply: [
            lucia(
              'Quedó lista, sí. Pero mirá lo que hizo antes: `Initializing database files`, `Creating database lumen`… Eso no lo hace en cada arranque.',
            ),
          ],
        },
        {
          id: 'restart',
          text: 'Se reinició, y al reiniciarse se borran los datos',
          reply: [
            lucia(
              'Reiniciar no borra datos: la base de prod se recreó anoche y tiene todo. Lo raro es otra cosa: fijate qué dice que hizo al arrancar.',
            ),
          ],
        },
      ],
    },
    {
      id: M61_VOLUME,
      // Line 9 is the ask, right after line 8 (D237: the commands are hint 2's now).
      ask: [
        lucia(
          'Fijate si el volumen de la base de staging es el de ayer: Docker sabe cuándo creó cada uno. Contame.',
        ),
      ],
      askWhen: (ctx) => fired(ctx, M61_LINE_8),
      gate: sawCreatedAt,
      disabledText:
        'Vas a poder contarle cuando sepas cuándo se creó el volumen de la base de staging.',
      options: [
        {
          id: 'new',
          text: 'Es nuevo: se creó hoy temprano, a la misma hora en que MySQL arrancó de cero',
          correct: true,
          reply: [
            lucia(
              'Eso: el volumen de ayer, con los pedidos adentro, ya no existe. Alguien lo borró, y al levantar la base Docker creó uno nuevo, vacío.',
            ),
            lucia(
              'Hay un comando que hace justo eso: `docker compose down -v`. `down` baja y borra los contenedores del proyecto; la `-v` no es «verbose», es «volúmenes»: se lleva también los suyos. Y no pregunta.',
            ),
            // Lines 11–12, then Caro and line 13, each block on the next command or 10 s (D238).
          ],
        },
        {
          id: 'yesterday',
          text: 'Es el de ayer: los pedidos se borraron adentro',
          reply: [lucia('Mirá bien `CreatedAt`: es de hoy, no de ayer.')],
        },
        {
          id: 'recreated',
          text: 'Recrearon el contenedor de la base, y el volumen se fue con él',
          reply: [
            lucia(
              'Recrear el contenedor no toca su volumen: es lo que pasó anoche en prod, y está todo. A este volumen lo borró alguien.',
            ),
          ],
        },
        {
          id: 'mysql-emptied',
          text: 'MySQL lo vació al arrancar',
          reply: [
            lucia(
              'MySQL no crea ni borra volúmenes: eso lo hace Docker. MySQL encontró uno vacío y arrancó de cero.',
            ),
          ],
        },
      ],
    },
  ],
  // The last step is a check by state, not a question: the user saw the bind mount (D199); the
  // closing follows on the next command or 10 s after lines 14–15, and M6.2 on the next one (D238).
  complete: closeM61.complete,
  hints: [m61Hint(0), m61Hint(1), m61Hint(2)],
  reactions: [
    wrongHost,
    anonymousInspect,
    volumesManual,
    lifecycleManual,
    ...m61Paced,
    mountSeenNow,
    mountSeenBefore,
    ...closeM61.reactions,
  ],
  closing: [],
  manual: ['volumes-and-data', 'volume-lifecycle'],
  mapReveal: ['act6-storage'],
};

// --- M6.2 -----------------------------------------------------------------------------------------

const BACKUPS_EMPTY = 'backups-empty';
const ALREADY_DONE = 'backup-already-done';

/** Line 3 was said, in either branch: the question comes after it. */
const line3Said = (ctx: LumenCtx) => fired(ctx, BACKUPS_EMPTY) || fired(ctx, ALREADY_DONE);

/** The output at `index` is an `ls` of `/srv/backups` on `host`. */
function listsBackups(ctx: LumenCtx, index: number, host: HostKey = 'prod'): boolean {
  const s = screen(ctx, index);
  if (s?.host !== host || s.line === null) return false;
  return simpleCommands(s.line, s.cwd).some((c) => {
    if (c.words[0] !== 'ls') return false;
    const paths = c.words.slice(1).filter((w) => !w.startsWith('-'));
    return paths.length === 0
      ? s.cwd === BACKUPS
      : paths.some((p) => normalizePath(p, s.cwd, HOME) === BACKUPS);
  });
}

// M6.2 since v0.17 (D241): the task and MySQL's ready part, then the user's first try; `sh -c` is
// explained on the empty password, `>` on the dump on screen, the writable layer on the file left
// inside (or line 8 after the first valid dump).
const M62_LINE_4 = 'm62-line-4';
const M62_LINE_5 = 'm62-line-5';
const M62_WORKED = 'm62-worked';
const M62_LINE_8 = 'm62-line-8';
const M62_ASK = 'm62-ask';
const HOST_VAR_FIRST = 'dump-host-var-first';
const HOST_VAR_SECOND = 'dump-host-var-first-2';
const ON_SCREEN = 'dump-on-screen';
const INSIDE_2 = 'dump-inside-2';

/** Within a block, a line follows the previous one 4 s after it, 8 s after a long one (D238). */
const TYPING = 4_000;
const READING = 8_000;

/** Line 8: where a `>` inside the quotes would have written; the writable layer is named (D200). */
const LINE_8 = lucia(
  'Y fijate que el `>` quedó afuera de las comillas. Adentro, lo hubiera hecho el shell del contenedor, y el archivo quedaría en su **capa de escritura**: la que se va con él cuando se recrea.',
);

/** Lines 4 and 5 (D241): MySQL's part ready, then the task. Nothing on how to run it inside. */
const m62Lines45: LumenReaction[] = [
  {
    id: M62_LINE_4,
    holds: (ctx) => fired(ctx, BACKUPS_EMPTY),
    for: TYPING,
    say: [
      lucia(
        'El backup lo saca `mysqldump`, que viene con MySQL: imprime la base entera como SQL. Esa parte te la paso armada: `mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen`',
      ),
    ],
  },
  {
    id: M62_LINE_5,
    // Line 4 has 26 words: 8 s.
    holds: (ctx) => fired(ctx, M62_LINE_4),
    for: READING,
    say: [
      lucia(
        'La contraseña no la escribas: ya la tiene la base, en `$MYSQL_ROOT_PASSWORD`. Probá, y contame qué pesa el archivo.',
      ),
    ],
  },
];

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
 * had said not to (line 5); if it was refused, she says why the file is there anyway.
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
    const warned = fired(ctx, M62_LINE_5)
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

/**
 * Line 3, by state (D206). Only once the user listed the folder on prod-01: Lucía never looks for
 * them, and stays quiet until then (Uri's playtest, 2026-12-14). An empty folder, or one with a
 * failed dump: «Vacía», then lines 4 to 9.
 */
const backupsEmpty: LumenReaction = {
  id: BACKUPS_EMPTY,
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    !fired(ctx, ALREADY_DONE) &&
    backupsOn(ctx, 'prod').length === 0 &&
    listsBackups(ctx, ctx.events.length - 1),
  say: [
    lucia(
      'Vacía 😬 Nunca hicimos uno. Hagamos el primero ya: un backup de la base de prod, en un archivo de `/srv/backups`.',
    ),
  ],
};

/**
 * …or a valid dump of prod-01 already there: at the first listing, or, if the folder was never
 * listed, as soon as the user looked at one. Only line 8 follows (the writable layer is named).
 */
const backupAlreadyDone: LumenReaction = {
  id: ALREADY_DONE,
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || fired(ctx, BACKUPS_EMPTY)) return false;
    const index = ctx.events.length - 1;
    const backups = backupsOn(ctx, 'prod');
    if (backups.length === 0) return false;
    return listsBackups(ctx, index) || backups.some((d) => looksAt(ctx, index, 'prod', d.path));
  },
  // The «worked» line and line 8 follow (below).
  say: [lucia('¡Ya hiciste uno! 🙌 Fijate que no esté vacío.')],
};

/** `/srv/backups` listed on staging-01, before line 3: it does not count as its listing. */
const stagingBackups: LumenReaction = {
  id: 'backups-on-staging',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    !line3Said(ctx) &&
    listsBackups(ctx, ctx.events.length - 1, 'staging'),
  say: [lucia('Esa es la de staging 🙂 La de prod: `exit` y `ssh prod-01`.')],
};

/** Dumps in prod's `lumen-db`: in its writable layer, and in its volume (`/var/lib/mysql`). */
const prodLayerDumps = (ctx: LumenCtx) => layerDumps(containerOn(ctx, 'prod', DB));
const prodVolumeDumps = (ctx: LumenCtx) =>
  volumeDumps(serverView(ctx, 'prod')?.world, containerOn(ctx, 'prod', DB));

const INSIDE = 'dump-inside';

/** A dump only in `lumen-db`'s writable layer, 15 s after it was written. */
const dumpInside: LumenReaction = {
  id: INSIDE,
  holds: (ctx) => prodLayerDumps(ctx).length > 0 && backupsOn(ctx, 'prod').length === 0,
  for: 15_000,
  // D241: when it fires first, it is the line that names the writable layer (line 8 is skipped).
  say: [
    lucia(
      'Ese archivo quedó adentro del contenedor, en su **capa de escritura**: la que se va con él cuando se recrea. El `up -d` de anoche lo hubiera borrado.',
    ),
  ],
};

const dumpInside2: LumenReaction = {
  id: INSIDE_2,
  holds: (ctx) => fired(ctx, INSIDE),
  for: TYPING,
  say: [
    lucia(
      'Sacalo al server: el `>` afuera de las comillas lo hace tu shell, en prod-01. Y borrá el de adentro.',
    ),
  ],
};

/** A dump only in `lumen-db`'s volume, under `/var/lib/mysql`, 15 s after it was written (D206). */
const dumpInVolume: LumenReaction = {
  id: 'dump-in-volume',
  holds: (ctx) => prodVolumeDumps(ctx).length > 0 && backupsOn(ctx, 'prod').length === 0,
  for: 15_000,
  say: [
    lucia(
      'Ese quedó en `/var/lib/mysql`, o sea en el volumen de la base: sobrevive a un `up -d`, pero se va con el próximo `down -v`, junto con lo que protege. Sacalo al server: el `>` va afuera de las comillas.',
    ),
  ],
};

/** A valid dump on prod-01's disk, and one still in `lumen-db` (layer or volume), however made. */
const insideLeftOver: LumenReaction = {
  id: 'dump-inside-left-over',
  holds: (ctx) =>
    backupsOn(ctx, 'prod').length > 0 &&
    (prodLayerDumps(ctx).length > 0 || prodVolumeDumps(ctx).length > 0),
  say: [lucia('Y el de adentro, borralo: ocupa 46 MB en el contenedor. Regla 4 😉')],
};

/** `sh` could not open the file of a `>` inside the quotes: the folder is not in the container. */
const MISSING_FOLDER = /sh: line 1: (\S+): No such file or directory/;

const folderMissingInside: LumenReaction = {
  id: 'dump-folder-missing-inside',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    e.line.includes('mysqldump') &&
    hostAt(ctx, ctx.events.length - 1) === 'prod' &&
    MISSING_FOLDER.test(printed(e)),
  say: (_ctx, e) => {
    const path = (e?.type === 'terminal.output' && MISSING_FOLDER.exec(printed(e))?.[1]) || BACKUPS;
    const folder = path.slice(0, path.lastIndexOf('/')) || '/';
    return [
      lucia(
        `Ese \`>\` quedó adentro de las comillas: lo corrió el shell del contenedor, y adentro no hay \`${folder}\`. Ponelo afuera, al final.`,
      ),
    ];
  },
};

const EMPTY_LINE = lucia(
  'Pesa 0 bytes: el `>` creó el archivo, pero el dump falló. Fijate el error que quedó en la terminal.',
);

/** How a `mysqldump` line went wrong, when it shows (a typed password has its own line). */
type DumpMistake = 'sh-c-split' | 'p-space' | 'double-quotes' | 'single-no-sh' | 'host-var';

const SH_C_DOUBLE = /(?:^|\s)(?:sh|bash)\s+-c\s+"/;
const VAR_IN_SINGLE = /'[^']*\$\{?MYSQL_ROOT_PASSWORD\b[^']*'/;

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
    if (!line.includes('MYSQL_ROOT_PASSWORD')) continue;
    // The raw line says how it was quoted: the parsed words have lost the quotes (D206).
    if (at >= 0) {
      if (SH_C_DOUBLE.test(line)) return 'double-quotes';
    } else {
      return VAR_IN_SINGLE.test(line) ? 'single-no-sh' : 'host-var';
    }
  }
  return undefined;
}

const MISTAKE_LINES: Record<DumpMistake, string> = {
  'sh-c-split':
    "Mirá qué quedó en el archivo: la ayuda de `mysqldump`, no la base. `sh -c` toma como comando **solo** lo que le sigue, y sin comillas eso es `mysqldump` sola, sin opciones: el resto (`-u`, `root`…) lo ignora. Todo el `mysqldump` va **entre comillas simples** después de `sh -c`: `sh -c 'mysqldump …'`.",
  'p-space':
    '`-p` va pegado a la contraseña, sin espacio: `-p"$MYSQL_ROOT_PASSWORD"`. Con un espacio, `mysqldump` te la pide (`Enter password:`), nadie la escribe y falla. El archivo quedó vacío: el `>` lo crea antes de que corra nada.',
  'double-quotes':
    "Con comillas dobles, tu shell igual reemplaza `$MYSQL_ROOT_PASSWORD` antes de mandarlo, y en prod-01 no existe: le llegó vacía. Por eso van simples: `sh -c '…'`.",
  'single-no-sh':
    'Con comillas simples tu shell no la toca, pero sin `sh -c` nadie la reemplaza: a `mysqldump` le llega el texto `$MYSQL_ROOT_PASSWORD`.',
  'host-var':
    "El archivo quedó vacío: el dump falló. `$MYSQL_ROOT_PASSWORD` sin `sh -c '…'` la reemplaza **tu** shell, en prod-01, donde no existe: le llega vacía. Adentro de `sh -c` con comillas simples, la lee el shell del contenedor, que sí la tiene.",
};

/**
 * Each mistake of a dump line on prod-01, explained by its cause, once (Uri's playtest,
 * 2026-12-14: one line blamed the missing `sh -c` for every failed dump).
 */
const dumpMistakes: LumenReaction[] = (Object.keys(MISTAKE_LINES) as DumpMistake[]).map((kind) => ({
  id: `dump-mistake-${kind}`,
  // On the line, not its output: a dump that printed nothing on screen has none. The first
  // variable expanded by the host gets the two lines that explain `sh -c` (D241); later ones,
  // this shorter line.
  when: (e, ctx) =>
    e.type === 'shell.line' &&
    lineHost(e) === 'prod' &&
    dumpMistake(e.line, HOME) === kind &&
    (kind !== 'host-var' || fired(ctx, HOST_VAR_FIRST)),
  say: [lucia(MISTAKE_LINES[kind])],
}));

const explained = (ctx: LumenCtx) =>
  fired(ctx, TYPED_PASSWORD) ||
  fired(ctx, HOST_VAR_FIRST) ||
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

/** How the password went missing on a failed dump line: expanded by the host, or never given. */
type EmptyPassword = 'host-var' | 'no-p' | 'no-p-sh-c';

function emptyPasswordAt(ctx: LumenCtx, index: number): EmptyPassword | undefined {
  const s = screen(ctx, index);
  if (s?.host !== 'prod' || s.line === null || !s.line.includes('mysqldump')) return undefined;
  if (!s.text.includes('(using password: NO)')) return undefined;
  const mistake = dumpMistake(s.line, s.cwd);
  if (mistake === 'host-var') return 'host-var';
  if (mistake !== undefined || /(?:^|[\s'"])(?:-p|--password)/.test(s.line)) return undefined;
  return /(?:^|\s)(?:sh|bash)\s+-c\b/.test(s.line) ? 'no-p-sh-c' : 'no-p';
}

/** The first failed line with an empty password in this mission: its kind and whether it had `>`. */
function firstEmptyPassword(
  ctx: LumenCtx,
): { kind: EmptyPassword; redirected: boolean } | undefined {
  for (const i of missionIndexes(ctx)) {
    const kind = emptyPasswordAt(ctx, i);
    const s = screen(ctx, i);
    if (kind && s?.line) return { kind, redirected: writtenPaths(s.line, s.cwd).length > 0 };
  }
  return undefined;
}

/**
 * The variable expanded by the host, the first time (D241, the playtests' usual first try): where
 * `sh -c` is explained. Also a line with no `-p` at all (the verifier: no prompt, the same error).
 */
const hostVarFirst: LumenReaction = {
  id: HOST_VAR_FIRST,
  when: (e, ctx) =>
    e.type === 'terminal.output' && emptyPasswordAt(ctx, ctx.events.length - 1) !== undefined,
  say: (ctx) => {
    const first = firstEmptyPassword(ctx);
    const error =
      first?.kind === 'host-var'
        ? 'el error dice `using password: NO`: a `mysqldump` le llegó la contraseña vacía. ¿Por qué? `$MYSQL_ROOT_PASSWORD` existe adentro de `lumen-db`, no en prod-01.'
        : 'el error dice `using password: NO`: a `mysqldump` no le llegó ninguna contraseña. Está en `$MYSQL_ROOT_PASSWORD`, adentro de `lumen-db`, no en prod-01.';
    return [lucia(first?.redirected === false ? `E${error.slice(1)}` : `Pesa 0 bytes, y ${error}`)];
  },
};

const SH_C_WHY =
  "Para eso está `sh -c '…'`: corre un shell adentro del contenedor, y con comillas simples la variable la completa ese shell, que sí la tiene.";

/** Its second message, 4 s later (skipped when the line already used `sh -c`). */
const hostVarSecond: LumenReaction = {
  id: HOST_VAR_SECOND,
  holds: (ctx) => fired(ctx, HOST_VAR_FIRST) && firstEmptyPassword(ctx)?.kind !== 'no-p-sh-c',
  for: TYPING,
  say: (ctx) => [
    lucia(
      firstEmptyPassword(ctx)?.kind === 'host-var'
        ? `Y tu shell la reemplazó antes de mandar el comando. ${SH_C_WHY}`
        : SH_C_WHY,
    ),
  ],
};

/** A working dump with no `>`, printed on the Terminal, the first time: where `>` is explained. */
const dumpOnScreen: LumenReaction = {
  id: ON_SCREEN,
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    e.line.includes('mysqldump') &&
    hostAt(ctx, ctx.events.length - 1) === 'prod' &&
    printed(e).includes('MB de SQL en pantalla'),
  say: [
    lucia(
      'La base entera, en pantalla 😅 Para guardarla: `comando > archivo`. Ojo dónde va: afuera de las comillas lo hace tu shell, en prod-01; adentro, el del contenedor.',
    ),
  ],
};

/** The `mysqldump` lines run on prod-01 in this mission. */
const dumpLines = (ctx: LumenCtx) =>
  missionIndexes(ctx).flatMap((i) => {
    const e = ctx.events[i];
    return e?.type === 'shell.line' && lineHost(e) === 'prod' && e.line.includes('mysqldump')
      ? [e]
      : [];
  });

/** The line that wrote the first valid backup on prod-01's disk (undefined: `docker cp`, or none). */
function backupLine(ctx: LumenCtx) {
  const paths = new Set(backupsOn(ctx, 'prod').map((d) => d.path));
  return dumpLines(ctx).find(
    (e) =>
      e.exitCode === 0 &&
      writtenPaths(e.line, e.place === 'notebook' ? HOME : e.cwd).some((p) => paths.has(p)),
  );
}

/** «Salió de una» or «Ahora sí»: the first valid backup on prod-01, once line 3 was said (D241). */
const worked: LumenReaction = {
  id: M62_WORKED,
  holds: (ctx) => line3Said(ctx) && backupsOn(ctx, 'prod').length > 0,
  say: (ctx) => {
    const line = backupLine(ctx);
    const failedBefore = dumpLines(ctx).some((e) => e !== line);
    if (!failedBefore) {
      // script gap: the variant explains `sh -c` and the variable; a valid dump without them (a
      // typed password) has its own reaction, so it gets only the first sentence.
      return [
        lucia(
          line &&
            /(?:^|\s)(?:sh|bash)\s+-c\b/.test(line.line) &&
            typedPassword(line.line) === undefined
            ? "Salió de una 👏 ¿Sabés por qué anda? El `sh -c '…'` hace que la variable la lea el shell del contenedor, que la tiene."
            : 'Salió de una 👏',
        ),
      ];
    }
    const listed = lookedAtBackup(ctx, missionStart(ctx));
    return [
      lucia(
        listed ? 'Ahora sí 🙌 Pesa lo que tiene que pesar.' : 'Ahora sí 🙌 Fijate cuánto pesa.',
      ),
    ];
  },
};

/** Line 8, 4 s after the «worked» line, unless the inside-the-container reaction named the layer. */
const line8: LumenReaction = {
  id: M62_LINE_8,
  holds: (ctx) => fired(ctx, M62_WORKED) && !fired(ctx, INSIDE),
  for: TYPING,
  say: [LINE_8],
};

/** Marker: the question comes 4 s after line 8. */
const askAfterLine8: LumenReaction = {
  id: M62_ASK,
  holds: (ctx) => fired(ctx, M62_LINE_8),
  for: TYPING,
  say: [],
};

/** The question, after the first valid dump (D241): 4 s after line 8, or right after «worked». */
const askNow = (ctx: LumenCtx): boolean =>
  fired(ctx, M62_ASK) || (fired(ctx, M62_WORKED) && fired(ctx, INSIDE) && !fired(ctx, M62_LINE_8));

/** 90 s after line 5 with no dump attempt: a concrete doubt, not the answer (D241). */
const idleNudge: LumenReaction = {
  id: 'm62-idle',
  holds: (ctx) => fired(ctx, M62_LINE_5) && dumpLines(ctx).length === 0,
  for: 90_000,
  say: [
    lucia(
      '¿Por dónde vas? Una duda que te va a servir: ¿dónde existe `$MYSQL_ROOT_PASSWORD`, en prod-01 o adentro de `lumen-db`?',
    ),
  ],
};

/** The closing's first line, then the second on the next command or 10 s, then M6.3 (D238). */
const M62_CLOSING_2 = 'm62-closing-2';
const closeM62 = (() => {
  const first = closingThenWait(
    'm62',
    (ctx) => backedUp(ctx) && answered('m62-where')(ctx),
    () => [
      lucia('Primer backup de Lumen 🎉 Y que viva en `/srv/backups`, con la fecha en el nombre.'),
    ],
    NEXT_OR,
  );
  const after = nextCommandOr45s('m62-closing-2', (ctx) => fired(ctx, M62_CLOSING_2), NEXT_OR);
  return {
    complete: after.done,
    reactions: [
      ...first.reactions,
      {
        id: M62_CLOSING_2,
        holds: first.complete,
        say: [
          lucia(
            'Ahora, lo más importante: un backup que nunca restauraste es una esperanza, no un backup.',
          ),
        ],
      },
      ...after.reactions,
    ],
  };
})();

const m62: LumenMission = {
  id: M62,
  title: '¿Y si le pasaba a prod?',
  type: 'intervene',
  trigger: [
    lucia(
      'Lo de staging se arregla cargando de nuevo. Pero si le pasaba a prod… no sé si tenemos un backup de la base.',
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
      // Asked after the first valid dump (D241), and open at once: it is about why, and what the
      // user heard so far answers it (Uri's playtest, 2026-12-14).
      askWhen: askNow,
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
  complete: closeM62.complete,
  // Lucía's form, without `exec` inside `sh -c` (D207).
  hints: [
    '`mysqldump` imprime la base entera; lo que imprime tiene que terminar en un archivo del server, no del contenedor. Y la contraseña no la escribas: el contenedor ya la tiene en una variable.',
    (ctx) => {
      const left = prodLayerDumps(ctx)[0]?.path ?? prodVolumeDumps(ctx)[0]?.path;
      return `En prod-01: \`docker exec lumen-db sh -c 'mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen' > /srv/backups/lumen-2025-12-12.sql\`. Sin \`-t\`. Después, \`ls -lh /srv/backups\` y \`head -5\` del archivo.${
        left ? ` Y el de adentro: \`docker exec lumen-db rm ${left}\`.` : ''
      }`;
    },
    "`docker exec lumen-db sh -c '…mysqldump…'` corre el dump adentro: las comillas simples hacen que `$MYSQL_ROOT_PASSWORD` se lea adentro del contenedor, donde existe. El `>` afuera de las comillas lo ejecuta tu shell, así que el archivo queda en `/srv/backups` del server. Sin `-t`, el warning de la contraseña sale por pantalla y no entra al archivo. Con `ls -lh` ves que pesa unos 46 MB, y `head` empieza con `-- MySQL dump`. Respuesta: «Para que no se pierda con lo que protege: el contenedor o el volumen».",
  ],
  reactions: [
    backupAlreadyDone,
    backupsEmpty,
    ...m62Lines45,
    stagingBackups,
    typedPasswordLine,
    hostVarFirst,
    ...dumpMistakes,
    dumpOnScreen,
    folderMissingInside,
    dumpInside,
    dumpInside2,
    dumpInVolume,
    insideLeftOver,
    emptyDump,
    emptyDumpListed,
    taintedDump,
    taintedSeen,
    hostVarSecond,
    worked,
    line8,
    askAfterLine8,
    idleNudge,
    ...closeM62.reactions,
  ],
  closing: [],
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
    // A failed run (`ERROR 2002` while MySQL starts) is not «sin errores» (playtest 2026-12-19).
    if (e.type !== 'shell.line' || e.exitCode !== 0) return false;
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
      '`volume prune` solo borra los anónimos: hace unos años borraba todos los que nadie usaba, y más de uno perdió así la base de un proyecto bajado con `down`. Para uno con nombre, `docker volume rm`.',
    ),
  ],
};

/** The path of the user's latest valid backup on prod-01 (the hint names it). */
const latestBackup = (ctx: LumenCtx): string | undefined =>
  [...backupsOn(ctx, 'prod')].sort((a, b) => b.mtime - a.mtime)[0]?.path;

const RUN_TEST =
  '`docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba -v restore_test:/var/lib/mysql mysql:8.0`';
const restoreLine = (path: string) =>
  `mirá \`docker logs restore-test\` hasta el último \`ready for connections\`. Después \`docker exec -i restore-test sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < ${path}\` y contá con \`-e "SELECT COUNT(*) FROM lumen.orders"\`.`;

// M6.3's steps by situation (D238, D239): lines 1–2 open the mission; line 3 (the wait, said) when
// the test container is created; line 4 when its MySQL is ready, or 20 s after line 3; line 5 after
// the restore, or 10 s after a restore attempt that failed. A step already done is skipped.
const M63_LINE_3 = 'm63-line-3';
const M63_LINE_3_WAITED = 'm63-line-3-waited';
const M63_LINE_4 = 'm63-line-4';
const M63_LINE_5 = 'm63-line-5';
const RESTORE_FAILED = 'm63-restore-failed';
const RESTORE_FAILED_WAITED = 'm63-restore-failed-waited';

/** A restore container on prod-01 whose MySQL accepts connections. */
function testReady(ctx: LumenCtx): boolean {
  const world = serverView(ctx, 'prod')?.world ?? ctx.world;
  return restoreContainers(ctx).some(
    (c) =>
      c.state.status === 'running' &&
      (c.process?.readyAt === undefined || world.now >= c.process.readyAt),
  );
}

/** Marker: a restore into a test container that failed on prod-01 (an error, or nothing read). */
const restoreFailed: LumenReaction = {
  id: RESTORE_FAILED,
  when: (e, ctx) => {
    if (e.type !== 'shell.line' || lineHost(e) !== 'prod') return false;
    const restores = simpleCommands(e.line, e.place === 'notebook' ? HOME : e.cwd).some((c) => {
      const call = dockerCall(c.words);
      return (
        call?.sub === 'exec' &&
        resolveContainer(serverView(ctx, 'prod')?.world ?? ctx.world, call.operands[0] ?? '')
          ?.name !== DB &&
        feedsMysql(c.words) &&
        (c.piped || c.redirects.some((r) => r.op === '<'))
      );
    });
    return restores && (e.exitCode !== 0 || fired(ctx, NO_I_RAN));
  },
  say: [],
};

const m63Steps: LumenReaction[] = [
  {
    id: M63_LINE_3,
    holds: (ctx) => restoreContainers(ctx).length > 0,
    say: (ctx) =>
      testReady(ctx)
        ? []
        : [
            lucia(
              '**2. Esperá** a que esté listo: MySQL tarda unos segundos en arrancar de cero. Está listo cuando en sus logs aparece el último `ready for connections`.',
            ),
          ],
  },
  { id: M63_LINE_3_WAITED, holds: (ctx) => fired(ctx, M63_LINE_3), for: 20_000, say: [] },
  {
    id: M63_LINE_4,
    holds: (ctx) => fired(ctx, M63_LINE_3) && (testReady(ctx) || fired(ctx, M63_LINE_3_WAITED)),
    say: (ctx) =>
      restoredOnProd(ctx)
        ? []
        : [
            lucia(
              '**3. Cargale el backup.** Arranca vacío: no tiene la base `lumen` hasta que se la cargues. `mysql -uroot -p"$MYSQL_ROOT_PASSWORD"`, sin nada más, lee SQL de su entrada y lo ejecuta. El archivo se la da tu shell con `< /srv/backups/<archivo>` al final, y `docker exec` solo le pasa tu entrada al contenedor con `-i`. Como en el backup, el `mysql` va adentro de `sh -c \'…\'`.',
            ),
          ],
  },
  restoreFailed,
  {
    id: RESTORE_FAILED_WAITED,
    holds: (ctx) => fired(ctx, RESTORE_FAILED),
    for: 10_000,
    say: [],
  },
  {
    id: M63_LINE_5,
    holds: (ctx) =>
      fired(ctx, M63_LINE_4) && (restoredOnProd(ctx) || fired(ctx, RESTORE_FAILED_WAITED)),
    say: (ctx) =>
      fired(ctx, COUNT_RESTORE)
        ? []
        : [
            lucia(
              '**4. Contá los pedidos**, en la de prueba y en `lumen-db`. Con `-e`, `mysql` corre una consulta y te muestra el resultado: `mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "SELECT COUNT(*) FROM lumen.orders"`. La consulta va entre comillas dobles, porque adentro de `sh -c \'…\'` no pueden ser simples.',
            ),
          ],
  },
];

/** The closing once clean, then the challenge on the next command or 10 s (D238). */
const closeM63 = closingThenWait(
  'm63',
  (ctx) =>
    answered('m63-snapshot')(ctx) &&
    restoredOnProd(ctx) &&
    fired(ctx, COUNT_RESTORE) &&
    testCleaned(ctx),
  () => [lucia('Impecable. Ahora sabemos que el backup vuelve.')],
  NEXT_OR,
);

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
  complete: closeM63.complete,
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
    ...m63Steps,
    ...closeM63.reactions,
  ],
  closing: [],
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
  trigger: [
    caro('¡Ya cargamos 12 pedidos de nuevo! 🙌'),
    // Nico's line in «Devs», Caro's in «Tickets» (D196).
    nico('Necesito probar las migraciones desde cero otra vez 😬 ¿Me avisan cuándo puedo?'),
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
          reply: [caro('¡Genial! 🙌 La próxima, avísenme antes de borrar staging 😅')],
        },
        // Caro is Support: she answers in her own terms, and the correction is Lucía's, in
        // «Devs» (D202).
        {
          id: 'untouched',
          text: 'Sí: el `down -v` de Nico no los tocó',
          reply: [
            caro(
              '¿No los tocó? 🤔 Pero esta mañana, cuando Nico probó lo suyo, desaparecieron todos…',
            ),
            lucia(
              'Caro tiene razón: el `down -v` se llevó el volumen entero, como a la mañana. Si están, es por otra cosa.',
            ),
          ],
        },
        {
          id: 'mysql-alone',
          text: 'Sí: MySQL los recuperó solo del volumen viejo',
          reply: [
            caro('¿Solos? 😮 O sea que si borran de nuevo, ¿vuelven solos otra vez?'),
            lucia(
              'Ojo: el volumen viejo ya no existe, el `down -v` lo borró. Lo que los trajo de vuelta fue otra cosa.',
            ),
          ],
        },
      ],
    },
  ],
  complete: restoredOnStaging,
  hints: [
    'Antes de que Nico borre, los pedidos tienen que quedar en algún lado que su `down -v` no toque. Después, de vuelta adentro.',
    'Es lo mismo que hiciste con prod, pero en staging-01: un backup a un archivo del server, y después del borrado, restaurarlo en la base nueva.',
    'En staging-01: `docker exec lumen-db sh -c \'mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen\' > /srv/backups/staging.sql`. Cuando Nico termine y MySQL esté listo, `docker exec -i lumen-db sh -c \'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"\' < /srv/backups/staging.sql`, y contá los pedidos. Respuesta para Caro: «Sí: los 12, recuperados del backup».',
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
          // D245: «Y sin `-t`» named a flag most paths never met.
          reply: [lucia('Eso. Y probarlo es lo que lo convierte en backup.')],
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
  // Only when the act is entered from the catalog (D246; script, "Entering an act directly").
  recap: [
    lucia(
      '¡Hola! Soy Lucía, tech lead de Plataforma. Ayer salió la v2 de la API, `d2f6b18`, después de volver atrás una vez.',
    ),
    lucia(
      'Desde ayer tenemos staging de nuevo: `staging-01`, un server aparte con la misma tienda, para probar.',
    ),
    lucia('Nico, de la API, prueba ahí sus cosas, y Caro, de Soporte, carga pedidos de prueba.'),
  ],
  assumes:
    'Este acto asume que ya sabés moverte por `prod-01` (`ssh`, `cd`, `ls -la`, `cat`), usar `docker ps`, `logs`, `exec`, `inspect` (con `-f`) y `docker run`, que la configuración vive en el `compose.yaml` y el `.env` de `/srv/lumen` y se aplica con `docker compose up -d` (que recrea lo que cambió), y que `docker compose down` baja y borra los contenedores del proyecto. Que una imagen tiene capas que no se editan, y que la API ya corre la v2 (`d2f6b18`).',
  // Every entry up to Act 5 is available from the start of Act 6.
  manual: MANUAL.filter((e) => e.act <= 5).map((e) => e.id),
  mapStart: ['all', 'env-file', 'resources', 'images', 'act5', 'deploy', 'storage'],
  mapReveal: ['act6'],
  reactions: [
    dockerOnNotebookAt((ctx) =>
      ctx.mission === M61 || ctx.mission === M62 ? 'staging-01' : 'prod-01',
    ),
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
