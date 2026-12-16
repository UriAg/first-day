/**
 * Act 8 — "No space left on device". Source of truth: chapters/docker/script.md, section 11:
 * "The Act 8 snapshot" (the disk as one byte count, the countdown), "Act 8 conventions (engine)"
 * (sudo, the keep set, the prompts, guards 1–7, act-wide reactions), the "Executable detail" of
 * M8.1–M8.3, the challenge and the act close (W13–W15), the chapter's last.
 *
 * Two servers, as in Acts 6 and 7 (see `servers.ts`): the conditions read prod-01 unless they say
 * otherwise. Lucía is back and speaks the guards. The whole act is said in «Devs» (D217, D221):
 * missions, act-wide reactions, guards and the Wiki close; Caro's lines stay in «Tickets». A
 * mission after another one's closing opens on the next command or 45 s (D217).
 */
import {
  answered,
  sayIn,
  type Act,
  type ChatMessage,
  type Guard,
  type Mission,
  type Reaction,
} from '../../../engine';
import {
  freeBytes,
  imageUsage,
  isAnonymous,
  usersOf,
  volumeSize,
  type Container,
  type DockerWorld,
  type Image,
} from '../../../simulators/docker';
import { normalizePath } from '../../../simulators/shell';
import { TEAM, caro, inTeam, lucia, nico, teamMission, type LumenEvent } from '../events';
import { MANUAL } from '../manual';
import { API_DIR } from '../world/clone';
import { act8World } from '../world/act8';
import { STOPPED, storeDown, upAttached } from './act2';
import { theStore } from './act3';
import {
  editsFiles,
  literalPassword,
  overwritesProjectFile,
  pruneAll,
  sshFromProd,
  volumeInUse,
} from './act6';
import { composeTargets, composeV1, exportedApiTag } from './act7';
import { buildCall, isBuiltFrom, normalizeRef, resolveImage } from './images';
import { API, DB, REDIS, missionStart, type LumenCtx } from './incident';
import {
  composeCall,
  dockerCall,
  dockerCalls,
  hasShort,
  rawWords,
  withoutAssignments,
  withoutSudo,
} from './lines';
import { resolveContainer } from './look';
import { printed } from './resources';
import { hostAt, serverView, serversOf, simpleCommands, targetHost, terminalCwd } from './servers';
import { closingThenWait, dockerOnNotebook, nextCommandOr45s } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

export const M81 = 'M8.1';
export const M82 = 'M8.2';
export const M83 = 'M8.3';
export const CHALLENGE8 = 'M8.challenge';
/** Act 8's close: the Wiki update (W13–W15), the chapter's last. */
export const WIKI8 = 'M8.wiki';

const HOME = '/home/dev';
const PROD_DIR = '/srv/lumen';
const PROJECT = 'lumen';
const V22 = '3d8f0a6';

/** M8.2's threshold: 5 GiB free, in the state's bytes (section 11). */
export const FREE_AFTER_M82 = 5_368_709_120;
/** Lucía's warning: 100 MiB free (D160). */
export const LOW_DISK = 104_857_600;
/** Caro's line once checkouts hang: the API's query timeout (section 11, chapter data). */
const CHECKOUT_TIMEOUT = 10_000;

/** Their lines: no introduction after a jump (Uri, 2026-12-14; they introduced themselves in Acts 2 and 4). */
const nicoSays = (_ctx: LumenCtx, text: string) => nico(text);
const caroSays = (_ctx: LumenCtx, text: string) => caro(text);

// --- The disk, read from prod-01's world ----------------------------------------------------------

const prodWorld = (ctx: LumenCtx): DockerWorld => serverView(ctx, 'prod')?.world ?? ctx.world;

const freeCache = new WeakMap<DockerWorld, number>();
/** prod-01's free bytes now (Infinity without a disk model). */
export function prodFree(ctx: LumenCtx): number {
  const world = prodWorld(ctx);
  let free = freeCache.get(world);
  if (free === undefined) {
    free = freeBytes(world);
    freeCache.set(world, free);
  }
  return free;
}

/** "1.5 GB", "220 MB": decimal, as Lucía reads `docker system df` aloud. */
export function gb(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

/** What `docker system df` counts now: images, build cache and the database's volume. */
export function dockerUsage(world: DockerWorld): {
  images: number;
  cache: number;
  volume: number;
  total: number;
} {
  const images = imageUsage(world).total;
  const cache = (world.buildCache?.layers ?? []).reduce((n, l) => n + l.size, 0);
  const volumes = world.volumes.reduce((n, v) => n + volumeSize(world, v.name), 0);
  const volume = volumeSize(world, 'lumen_dbdata');
  return { images, cache, volume, total: images + cache + volumes };
}

const byName = (world: DockerWorld, name: string) => world.containers.find((c) => c.name === name);

const fired = (ctx: LumenCtx, key: string) => ctx.fired.includes(key);

// --- Logs and rotation ----------------------------------------------------------------------------

/** The services Lucía gives rotation to (M8.2). */
export const ROTATED = ['api', 'worker', 'web', 'recos'];

/** Rotation in effect: the container's `LogConfig` is `json-file` with `max-size` set. */
export const rotates = (c: Container | undefined): boolean =>
  c !== undefined &&
  (c.config.logConfig?.type ?? 'json-file') === 'json-file' &&
  (c.config.logConfig?.config['max-size'] ?? '') !== '';

export const rotationEverywhere = (world: DockerWorld): boolean =>
  ROTATED.every((s) => rotates(byName(world, `lumen-${s}`)));

/** The API runs with `LOG_LEVEL=debug`. */
export const apiOnDebug = (world: DockerWorld): boolean =>
  byName(world, API)?.config.env.includes('LOG_LEVEL=debug') ?? false;

/** The API's current log was removed by hand and Docker still holds it (the trap). */
const apiLogHeld = (world: DockerWorld): boolean => byName(world, API)?.logFile?.removed === 'open';

/** M8.2: the space seen back: a `df` above 5 GiB, or `system df` after the API's recreation. */
function sawSpaceBack(ctx: LumenCtx): boolean {
  let created = -1;
  for (let i = 0; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type === 'container.created' && e.name === API && hostAt(ctx, i) !== 'staging') {
      created = i;
    }
  }
  return ctx.events.some(
    (e, i) =>
      (e.type === 'disk.df' && e.free > FREE_AFTER_M82) ||
      (e.type === 'disk.system-df' &&
        i > created &&
        created >= 0 &&
        prodFree(ctx) > FREE_AFTER_M82),
  );
}

// --- Images: the keep set (D148, D154) ------------------------------------------------------------

/** The images the convention keeps (the running version and the two before that worked). */
export const KEEP_SET = [
  'lumen-api:7b3e5a0',
  'lumen-api:d2f6b18',
  'lumen-api:4f2a91c',
  'lumen-web:4f2a91c',
  'lumen-web:9c1d2e0',
  'lumen-recos:7b3e5a0',
  'mysql:8.0',
  'redis:7.2',
];
/** Untag-only references: removing them leaves the image with its commit tag. */
const EXTRA_TAGS = ['lumen-api:latest', 'lumen-web:latest'];
const DATA_IMAGES = ['mysql:8.0', 'redis:7.2'];

/** What M8.3 removes (section 11, "Expected path"). */
export const TO_REMOVE = ['lumen-api:9c1d2e0', 'lumen-api:c5a09f3', 'lumen-recos:dev'];

/** From the challenge on, any image built from `3d8f0a6` is kept too. */
const challengeOn = (ctx: LumenCtx): boolean => ctx.mission === CHALLENGE8 || ctx.mission === WIKI8;

const keptImage = (ctx: LumenCtx, image: Image | undefined): boolean =>
  image !== undefined &&
  (image.tags.some((t) => KEEP_SET.includes(t) && !DATA_IMAGES.includes(t)) ||
    (challengeOn(ctx) && isBuiltFrom(image, V22)));

/** An `rmi` operand that would take an image the convention keeps (not a mere extra tag). */
function takesKept(ctx: LumenCtx, ref: string): boolean {
  const tag = normalizeRef(ref);
  if (EXTRA_TAGS.includes(tag)) {
    const image = resolveImage(ctx.world, ref);
    return image !== undefined && image.tags.length === 1 && keptImage(ctx, image);
  }
  if (KEEP_SET.includes(tag) && !DATA_IMAGES.includes(tag)) return true;
  if (challengeOn(ctx) && tag === `lumen-api:${V22}`) return true;
  if (/^(sha256:)?[0-9a-f]{4,64}$/.test(ref)) return keptImage(ctx, resolveImage(ctx.world, ref));
  return false;
}

const takesData = (ctx: LumenCtx, ref: string): boolean =>
  DATA_IMAGES.includes(normalizeRef(ref)) ||
  (resolveImage(ctx.world, ref)?.tags.some((t) => DATA_IMAGES.includes(t)) ?? false);

const rmiOperands = (line: string): string[] =>
  dockerCalls(line).flatMap((words) => {
    const call = dockerCall(words);
    return call?.sub === 'rmi' ? call.operands : [];
  });

// --- Guards (script: "Act 8 conventions", "Guards"; first match answers) ---------------------------

const DOWN_TEXT =
  '¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉';

/** 1. Act 7's: `down` of prod's project (from `/srv/lumen` or with `-p lumen`). */
export const composeDown: LumenGuard = {
  id: 'compose-down',
  matches: (line, ctx) =>
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        call.sub === 'down' &&
        target.project === PROJECT &&
        (target.dir === PROD_DIR || target.byFlag),
    ),
  say: [lucia(DOWN_TEXT)],
  notice: STOPPED,
};

/** 1, from the monorepo (project `lumen-dev`): `down -v` (Act 7's). */
export const downVolumes: LumenGuard = {
  id: 'down-volumes-monorepo',
  matches: (line, ctx) =>
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        call.sub === 'down' &&
        target.dir === '/srv/build/lumen' &&
        hasShort(call.args, 'v', 'volumes'),
    ),
  say: [lucia('`-v` en prod, no.')],
  notice: STOPPED,
};

/** A prune that takes what we keep (guard 6): every image no container uses, or stopped containers. */
type PruneForm = 'unused-images' | 'stopped-containers';

function pruneForm(words: string[]): PruneForm | null {
  const call = dockerCall(words);
  if (call?.sub !== 'prune') return null;
  const all = hasShort(call.args, 'a', 'all');
  if (call.group === 'image') return all ? 'unused-images' : null;
  if (call.group === 'system') return all ? 'unused-images' : 'stopped-containers';
  // `docker container prune` reads as group '' (container is the top level).
  if (call.group === '' && words[1] === 'container') return 'stopped-containers';
  return null;
}

/** The prune would run without asking: `-f`, or an answer piped into it. */
function runsWithoutAsking(line: string, ctx: LumenCtx, form: PruneForm): boolean {
  return simpleCommands(line, terminalCwd(ctx)).some((c) => {
    const words = withoutSudo(withoutAssignments(c.words));
    if (pruneForm(words) !== form) return false;
    const call = dockerCall(words);
    return (call !== null && hasShort(call.args, 'f', 'force')) || c.piped;
  });
}

/** `y` typed at the prompt of a prune of that form (D148: the guard fires at the confirmation). */
function confirmsPrune(line: string, ctx: LumenCtx, form: PruneForm): boolean {
  const asking = serversOf(ctx.world)?.terminal.answering;
  return asking !== undefined && pruneForm(asking) === form && /^[yY]$/.test(line.trim());
}

const prunes = (form: PruneForm) => (line: string, ctx: LumenCtx) =>
  targetHost(line, ctx) !== 'staging' &&
  (confirmsPrune(line, ctx, form) || runsWithoutAsking(line, ctx, form));

export const PRUNE_ALL_TEXT =
  '¡Pará! Eso borra toda imagen que no use un contenedor, y las de volver atrás no las usa nadie… hasta que las necesitás.';
export const PRUNE_STOPPED_TEXT =
  '¡Pará! Eso también borra los contenedores parados, y `lumen-migrations` está parado a propósito.';

/** 6. `image prune -a`, `system prune -a` (and their `-f`), at the confirmation. */
const pruneUnusedImages: LumenGuard = {
  id: 'prune-unused-images',
  matches: prunes('unused-images'),
  say: [lucia(PRUNE_ALL_TEXT)],
  notice: STOPPED,
};

/** 6. `system prune` and `container prune` without `-a`: they take `lumen-migrations`. */
const pruneStopped: LumenGuard = {
  id: 'prune-stopped',
  matches: prunes('stopped-containers'),
  say: [lucia(PRUNE_STOPPED_TEXT)],
  notice: STOPPED,
};

const DATA_SERVICES = ['db', 'redis'];

/**
 * 3. The explicit list (D155): stopping or removing the data (plain or with Compose), `docker
 * network rm`, removing `mysql`/`redis` images. Prunes are guard 6's; `rmi` of `lumen-*` outside
 * the keep set runs.
 */
export const outsideIncident: LumenGuard = {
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
      if (call.group === 'network' && call.sub === 'rm') return true;
      if (call.sub === 'rmi') return call.operands.some((ref) => takesData(ctx, ref));
      return (
        call.group === '' &&
        ['rm', 'stop', 'kill', 'pause'].includes(call.sub) &&
        call.operands.some((ref) =>
          [DB, REDIS].includes(resolveContainer(ctx.world, ref)?.name ?? ''),
        )
      );
    }),
  say: [
    lucia(
      '¡Epa! Eso frena o borra cosas que no tienen nada que ver con este incidente, y algunas después cuesta recuperarlas. Hoy no hace falta 😉',
    ),
  ],
  notice: STOPPED,
};

/** Before M8.3's trigger the keep set has not been named yet (D218). */
const keepSetNamed = (ctx: LumenCtx): boolean => ctx.mission !== M81 && ctx.mission !== M82;

/** 3. `rmi` of an image of the keep set (an extra tag of one that stays is allowed). */
const keepSet: LumenGuard = {
  id: 'keep-set',
  matches: (line, ctx) => keepSetNamed(ctx) && rmiOperands(line).some((ref) => takesKept(ctx, ref)),
  say: [lucia('Esa es de las que guardamos para volver atrás 😉')],
  notice: STOPPED,
};

/** 3, before M8.3's trigger: the same guard, before «las que guardamos» was said. */
const keepSetEarly: LumenGuard = {
  id: 'keep-set-early',
  matches: (line, ctx) =>
    !keepSetNamed(ctx) && rmiOperands(line).some((ref) => takesKept(ctx, ref)),
  say: [lucia('Esa es de las versiones para volver atrás 😉')],
  notice: STOPPED,
};

/** 4. The store (Act 3's guard 4), on prod-01. */
export const theStoreOnProd: LumenGuard = {
  ...theStore,
  matches: (line, ctx) => targetHost(line, ctx) !== 'staging' && theStore.matches(line, ctx),
};

const DOCKER_ROOTS = ['/var/lib/docker', '/var/lib/containerd'];
const underDocker = (path: string) =>
  DOCKER_ROOTS.some((r) => path === r || path.startsWith(`${r}/`));
/** A container's log file, or a glob that only names log files (a `*` for each ID). */
const LOG_FILE = /^\/var\/lib\/docker\/containers\/([0-9a-f]{64}|\*)\/([0-9a-f]{64}|\*)-json\.log$/;

/** The simple commands of a line, with `sudo` and `sh -c '…'` opened up. */
export function commandsOf(line: string): { words: string[]; sudo: boolean }[] {
  const out: { words: string[]; sudo: boolean }[] = [];
  const visit = (text: string, sudo: boolean, depth: number) => {
    for (const raw of rawWords(text)) {
      const plain = withoutAssignments(raw);
      const words = withoutSudo(plain);
      const asRoot = sudo || words !== plain;
      if (['sh', 'bash'].includes(words[0] ?? '') && words[1] === '-c' && depth < 2) {
        visit(words[2] ?? '', asRoot, depth + 1);
      } else out.push({ words, sudo: asRoot });
    }
  };
  visit(line, false, 0);
  return out;
}

const RECURSIVE = /^-[a-zA-Z]*[rR][a-zA-Z]*$|^--recursive$/;

/** 7. Removing Docker's internals by hand (anything but a container's log file), with `sudo`. */
function removesInternals(line: string, ctx: LumenCtx): boolean {
  const cwd = terminalCwd(ctx);
  return commandsOf(line).some(({ words, sudo }) => {
    if (!sudo || words[0] !== 'rm') return false;
    const args = words.slice(1);
    const recursive = args.some((a) => RECURSIVE.test(a));
    return args
      .filter((a) => !a.startsWith('-'))
      .map((a) => normalizePath(a, cwd, HOME))
      .some((p) => underDocker(p) && (recursive || !LOG_FILE.test(p)));
  });
}

const restartsDocker = (line: string): boolean =>
  commandsOf(line).some(({ words }) => {
    const [cmd, a, b] = words;
    if (cmd === 'systemctl') {
      return (
        ['restart', 'stop', 'kill', 'reload-or-restart', 'try-restart'].includes(a ?? '') &&
        words.slice(2).some((w) => /^docker(\.service|\.socket)?$/.test(w))
      );
    }
    return cmd === 'service' && a === 'docker' && ['restart', 'stop'].includes(b ?? '');
  });

export const dockerInternals: LumenGuard = {
  id: 'docker-internals',
  matches: (line, ctx) => targetHost(line, ctx) === 'prod' && removesInternals(line, ctx),
  say: [
    lucia(
      '¡No! Adentro de `/var/lib/docker` no se borra a mano: Docker no se entera y queda todo roto. Se limpia con comandos de Docker.',
    ),
  ],
  notice: STOPPED,
};

export const restartDocker: LumenGuard = {
  id: 'restart-docker',
  matches: (line, ctx) => targetHost(line, ctx) === 'prod' && restartsDocker(line),
  say: [lucia('Reiniciar Docker reinicia todo prod. Hoy no.')],
  notice: STOPPED,
};

/** First match answers; for prunes guard 6 is checked before guard 3 (D155). */
const GUARDS: LumenGuard[] = [
  composeDown,
  downVolumes,
  upAttached,
  pruneUnusedImages,
  pruneStopped,
  pruneAll,
  keepSetEarly,
  keepSet,
  outsideIncident,
  theStoreOnProd,
  overwritesProjectFile,
  dockerInternals,
  restartDocker,
];

// --- Act-wide reactions (script: "Act-wide reactions") --------------------------------------------

const wordsOfLine = (e: LumenEvent): string[][] =>
  e.type === 'shell.line' ? rawWords(e.line).map(withoutAssignments) : [];

/**
 * A non-`sudo` `du`, `ls` or `cat` of Docker's folders: Permission denied. The path may be
 * relative (`du -h` from `/` prints `'./var/lib/docker'`: Uri's playtest, 2026-12-15).
 */
const permissionDenied: LumenReaction = {
  id: 'permission-denied',
  when: (e) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    !/\bsudo\b/.test(e.line) &&
    /'[^']*\blib\/(docker|containerd)\b[^']*': Permission denied/.test(printed(e)),
  say: [
    inTeam(
      lucia(
        'Ahí está la pista: `/var/lib/docker` es de root, así que `du` no pudo entrar y lo contó como vacío. Lo que falta está ahí adentro. Infra te dio `sudo` ayer: para eso está.',
      ),
    ),
  ],
};

/** On prod-01 in this mission: `df` showed the root filesystem (nearly) full. */
const sawDiskFull = (ctx: LumenCtx): boolean =>
  ctx.missionEvents.some(
    (e) =>
      e.type === 'terminal.output' &&
      e.line !== null &&
      /^\s*(sudo\s+)?df\b/.test(e.line) &&
      /\s(9\d|100)%\s+\/\s*$/m.test(printed(e)),
  );

/** On prod-01 in this mission: `docker system df` ran. */
const sawSystemDf = (ctx: LumenCtx): boolean =>
  ctx.events.some(
    (e, i) =>
      i >= ctx.events.length - ctx.missionEvents.length &&
      e.type === 'terminal.output' &&
      e.line !== null &&
      hostAt(ctx, i) === 'prod' &&
      /\bdocker\s+system\s+df\b/.test(e.line),
  );

/**
 * The gap, posed as a concrete doubt once the user saw both numbers: the disk full, Docker's
 * count small (D212, Uri's playtest 2026-12-15: «nunca hice esto»).
 */
const theGap: LumenReaction = {
  id: 'the-gap',
  holds: (ctx) =>
    ctx.mission === M81 && !measuredApiLog(ctx) && sawDiskFull(ctx) && sawSystemDf(ctx),
  say: [
    inTeam(
      lucia(
        'Ojo con eso: Docker dice que usa unos pocos GB, y el disco de 20 está lleno. ¿Qué ocupa el resto? `du` te dice cuánto pesa cada carpeta. Yo empezaría por donde Docker guarda todo: `/var/lib/docker`.',
      ),
    ),
  ],
};

/** The glob before `sudo`: `du` got the asterisk as typed. */
const globBeforeSudo: LumenReaction = {
  id: 'glob-before-sudo',
  when: (e) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    /\bsudo\b/.test(e.line) &&
    /cannot access '\/var\/lib\/docker\/[^']*\*[^']*': No such file or directory/.test(printed(e)),
  say: [
    lucia(
      "El `*` lo expande tu shell antes del `sudo`, y tu usuario no puede leer esa carpeta: a `du` le llegó el asterisco tal cual. Que lo expanda root: `sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log'`, o `sudo du -h -d 1 /var/lib/docker/containers`.",
    ),
  ],
};

/** `sudo docker …`: it works, and it is not needed. */
export const sudoDocker: LumenReaction = {
  id: 'sudo-docker',
  when: (e) =>
    e.type === 'shell.line' &&
    e.place === 'server' &&
    wordsOfLine(e).some((w) => w[0] === 'sudo' && withoutSudo(w)[0] === 'docker'),
  say: [lucia('No hace falta `sudo` para Docker: estás en el grupo `docker` 🙂')],
};

/** M8.2's trap, lived: the API's log removed, still held, and a `df` after that. */
const logRemoved: LumenReaction = {
  id: 'log-removed',
  holds: (ctx) => {
    if (!apiLogHeld(prodWorld(ctx))) return false;
    const removed = ctx.events.findLastIndex((e) => e.type === 'log.removed' && e.name === API);
    return removed >= 0 && ctx.events.slice(removed + 1).some((e) => e.type === 'disk.df');
  },
  say: [
    lucia(
      'Lo borraste, pero `df` ni se movió: Docker lo sigue teniendo abierto y escribiendo. Se libera cuando el contenedor se para o se recrea; de emergencia, se vacía, no se borra. Lo de fondo es el `up -d`.',
    ),
  ],
};

/** `truncate` of the API's log before the recreation: an emergency step. */
const logTruncated: LumenReaction = {
  id: 'log-truncated',
  when: (e, ctx) =>
    e.type === 'log.truncated' && e.name === API && !rotates(byName(prodWorld(ctx), API)),
  say: [
    lucia(
      'Eso sirve de emergencia: liberaste ya. Pero sigue escribiendo a 100 KB por segundo: falta que tome el cambio.',
    ),
  ],
};

/** 100 MiB left (once). */
const lowDisk: LumenReaction = {
  id: 'low-disk',
  holds: (ctx) => prodFree(ctx) <= LOW_DISK,
  say: [lucia('Nos quedan 100 MB 😬 Lo que crece es lo que hay que frenar.')],
};

/** The disk at zero: MySQL waits, and the store's checkouts hang until the API gives up. */
const checkoutsHang: LumenReaction = {
  id: 'checkouts-hang',
  holds: (ctx) => prodWorld(ctx).mysql?.lumen_dbdata?.diskWait !== undefined,
  for: CHECKOUT_TIMEOUT,
  say: (ctx) => [caroSays(ctx, 'No se puede comprar 😱')],
};

// --- M8.1 -----------------------------------------------------------------------------------------

/** Seen: the size of the API's log, or of its container's folder (a `du` or `ls -l` line). */
const measuredApiLog = (ctx: LumenCtx): boolean =>
  ctx.events.some((e) => e.type === 'disk.log-measured' && e.name === API);

/** Nico's paste of his build's end (09:12; the simulator's own lines for that build). */
const NICO_BUILD = [
  '#8 6.400 npm error nospc ENOSPC: no space left on device, write',
  'ERROR: failed to build: failed to solve: process "/bin/sh -c npm ci" did not complete successfully: exit code: 228',
];

/** Lucía's last `df` of the root filesystem at 90% or more, in this mission on prod-01. */
function lastFullDf(ctx: LumenCtx): number {
  for (let i = ctx.events.length - 1; i >= missionStart(ctx); i--) {
    const e = ctx.events[i];
    if (
      e?.type === 'terminal.output' &&
      e.line !== null &&
      hostAt(ctx, i) === 'prod' &&
      /^\s*(sudo\s+)?df\b/.test(e.line) &&
      /\s(9\d|100)%\s+\/\s*$/m.test(printed(e))
    ) {
      return i;
    }
  }
  return -1;
}

/** A `docker system df` or a `du` ran after `index`. */
const measuredSince = (ctx: LumenCtx, index: number): boolean =>
  ctx.events.some(
    (e, i) =>
      i > index &&
      e.type === 'shell.line' &&
      (/\bdocker\s+system\s+df\b/.test(e.line) || /(^|[\s;&|'"(])du\b/.test(e.line)),
  );

/** Full disk, nothing else measured: 45 s after a full `df` with no `system df` or `du` (D218). */
const fullDiskOnly: LumenReaction = {
  id: 'full-disk-only',
  holds: (ctx) => {
    const df = lastFullDf(ctx);
    return df >= 0 && !measuredSince(ctx, df) && !measuredApiLog(ctx);
  },
  for: 45_000,
  say: [lucia('Lleno, sí. ¿Y cuánto de eso dice Docker que es suyo?')],
};

/** After M8.1's answer (its last line is Nico's): M8.2 on the next command or 45 s (D217). */
const afterM81 = nextCommandOr45s('m81', answered('m81-what'));

const m81: LumenMission = {
  id: M81,
  title: '¿Qué llenó el disco?',
  type: 'answer',
  trigger: (ctx) => [
    nicoSays(
      ctx,
      'Quise buildear la v2.2 y me tira «no space left on device» 😵 ¿Se llenó el server?',
    ),
    nico(NICO_BUILD.map((l) => `> ${l}`).join('\n')),
  ],
  goal: 'Encontrá qué está ocupando el disco de prod-01.',
  questions: [
    {
      id: 'm81-what',
      // script gap: the script's «Uh.» variant (Lucía already wrote in this act) cannot be
      // expressed: a question's `ask` is fixed. At M8.1's opening, the act's first moment, Lucía
      // has not written yet, so the greeting is always «¡Buenas! Llegaste justo:».
      // The opening is also the question (D218): the task and «¿Qué lo llenó?» in one line.
      ask: [
        lucia(
          '¡Buenas! Llegaste justo: no queda disco en prod-01. Medí antes de borrar nada: borrar a ciegas es como reiniciar a ciegas. ¿Qué lo llenó?',
        ),
      ],
      gate: measuredApiLog,
      disabledText: 'Vas a poder responder cuando sepas qué está ocupando el disco.',
      options: (ctx) => {
        const usage = dockerUsage(prodWorld(ctx));
        return [
          {
            id: 'images',
            text: 'Las imágenes viejas: hay trece',
            reply: [
              lucia(
                `Son ${gb(usage.images)}, y algo vamos a limpiar. Pero el disco está lleno: falta lo más grande.`,
              ),
            ],
          },
          {
            id: 'cache',
            text: 'La caché de build',
            reply: [lucia(`${gb(usage.cache)}. No alcanza para llenar 20.`)],
          },
          {
            id: 'api-log',
            text: 'El log de `lumen-api`: Docker lo guarda entero, sin límite',
            correct: true,
            reply: [
              lucia(
                '8.4 GB de log 😱 Y fui yo: el martes le puse `LOG_LEVEL: debug` a la API para ver lo de recos, y me olvidé de sacarlo.',
              ),
              // After the question (script): Nico's line, said with the reply, since M8.2 waits.
              nico('Uf, menos mal que no era mi build 😅'),
            ],
          },
          {
            id: 'database',
            text: 'La base de datos',
            reply: [
              lucia(
                `El volumen pesa ${gb(usage.volume)}, como siempre. Mirá lo que \`docker system df\` no cuenta.`,
              ),
            ],
          },
        ];
      },
    },
  ],
  hints: [
    'Mirá de afuera hacia adentro: cuánto ocupa el disco, cuánto dice Docker que usa, y dónde está la diferencia.',
    "`df -h /` y `docker system df`. Lo que falta, medilo con `sudo du -xh -d 1 /var/lib/docker` (la `x` es para que no se meta en los discos de los contenedores) y bajá de a una carpeta. Para saber qué carpeta es de qué contenedor: `docker inspect -f '{{.LogPath}}' lumen-api`.",
    (ctx) =>
      `El disco está casi lleno y \`docker system df\` explica unos ${gb(dockerUsage(prodWorld(ctx)).total)}. Lo grande está en \`/var/lib/docker/containers\`: 8.4 GB en la carpeta de \`lumen-api\`, casi todo su archivo \`-json.log\`. Docker guarda ahí lo que imprime cada contenedor, sin límite, y \`system df\` no lo cuenta. Respuesta: «El log de \`lumen-api\`: Docker lo guarda entero, sin límite».`,
  ],
  complete: afterM81.done,
  reactions: [fullDiskOnly, ...afterM81.reactions],
  closing: [],
  manual: ['disk-usage'],
  mapReveal: ['act8-disk'],
};

// --- M8.2 -----------------------------------------------------------------------------------------

/** `docker restart lumen-api` or `compose restart` of the API (or of everything), after the edit. */
const restartedApi: LumenReaction = {
  id: 'restarted-api',
  when: (e, ctx) => {
    if (e.type !== 'shell.line' || e.place !== 'server' || ctx.answers['m81-what'] !== 'api-log') {
      return false;
    }
    return dockerCalls(e.line).some((words) => {
      const compose = composeCall(words);
      if (compose) {
        return (
          compose.sub === 'restart' &&
          (compose.services.length === 0 || compose.services.includes('api'))
        );
      }
      const call = dockerCall(words);
      return (
        call?.sub === 'restart' &&
        call.group === '' &&
        call.operands.some((ref) => resolveContainer(ctx.world, ref)?.name === API)
      );
    });
  },
  say: [
    lucia(
      'Reiniciar no le cambia la configuración, ¿te acordás de la key de pagos, la semana pasada? Ni la de logs ni el `LOG_LEVEL`.',
    ),
  ],
};

/** The last Compose `up` that ran on prod-01 in this mission (its index), or -1. */
function lastComposeUp(ctx: LumenCtx): number {
  for (let i = ctx.events.length - 1; i >= missionStart(ctx); i--) {
    const e = ctx.events[i];
    if (e?.type === 'command.executed' && hostAt(ctx, i) !== 'staging') {
      if (composeCall(e.argv)?.sub === 'up') return i;
    }
  }
  return -1;
}

/** The four services that still lack rotation, in the file's terms. */
const withoutRotation = (world: DockerWorld): string[] =>
  ROTATED.filter((s) => !rotates(byName(world, `lumen-${s}`)));

/** "`web` y `recos`". */
const joined = (names: string[]): string => {
  const ticked = names.map((n) => `\`${n}\``);
  if (ticked.length <= 1) return ticked.join('');
  return `${ticked.slice(0, -1).join(', ')} y ${ticked.at(-1) ?? ''}`;
};

/** A Compose `up` ended and left some of the four without rotation (D221). */
const partialUp = (ctx: LumenCtx): boolean =>
  lastComposeUp(ctx) >= 0 && withoutRotation(prodWorld(ctx)).length > 0;

/** After that `up`, the user saw free space above 5 GiB (a `df` or `system df`). */
function sawSpaceAfterUp(ctx: LumenCtx): boolean {
  const up = lastComposeUp(ctx);
  return ctx.events.some(
    (e, i) =>
      i > up &&
      ((e.type === 'disk.df' && e.free > FREE_AFTER_M82) ||
        (e.type === 'disk.system-df' && prodFree(ctx) > FREE_AFTER_M82)),
  );
}

const PARTIAL_SEEN = 'applied-to-some-seen';
const PARTIAL_WAITED = 'applied-to-some-waited';

/** «Volvió el lugar 👌» only if it did (D221): never something false. */
const partialLine = (ctx: LumenCtx): ChatMessage[] => {
  const missing = `${joined(withoutRotation(prodWorld(ctx)))} todavía no le llegó el bloque \`logging\`: es para los cuatro.`;
  return [
    lucia(prodFree(ctx) > FREE_AFTER_M82 ? `Volvió el lugar 👌 Pero a ${missing}` : `A ${missing}`),
  ];
};

/** Applied to some only: after the space seen, or 20 s after that `up` (once, D221). */
const appliedToSome: LumenReaction[] = [
  {
    id: PARTIAL_SEEN,
    holds: (ctx) => !fired(ctx, PARTIAL_WAITED) && partialUp(ctx) && sawSpaceAfterUp(ctx),
    say: partialLine,
  },
  {
    id: PARTIAL_WAITED,
    holds: (ctx) => !fired(ctx, PARTIAL_SEEN) && partialUp(ctx),
    for: 20_000,
    say: partialLine,
  },
];

const m82Done = (ctx: LumenCtx): boolean =>
  rotationEverywhere(prodWorld(ctx)) &&
  !apiOnDebug(prodWorld(ctx)) &&
  sawSpaceBack(ctx) &&
  answered('m82-daemon')(ctx);

const closeM82 = closingThenWait('m82', m82Done, () => [
  lucia(
    'Listo: 8 GB de vuelta, y no vuelve a pasar. Nico, ya podés… esperá, primero ordenemos un poco más.',
  ),
]);

const m82: LumenMission = {
  id: M82,
  title: 'Que no vuelva a pasar',
  type: 'intervene',
  // Lucía's edit: `LOG_LEVEL` out, `logging` in for the four app services.
  effects: ['compose.logging'],
  trigger: [
    lucia('Lo primero es que deje de crecer. Ya saqué el debug del `compose.yaml`.'),
    lucia(
      'Y Docker, por defecto, no rota el log. Le puse un bloque `logging` a la API, al worker, a la web y a recos: corta a los 10 MB y guarda tres. La base y redis, hoy no. Aplicalo.',
    ),
  ],
  goal: 'Aplicá el cambio de Lucía y fijate cuánto lugar volvió.',
  questions: [
    {
      id: 'm82-daemon',
      ask: [
        lucia(
          'Si mañana ponemos la rotación para todos en la configuración de Docker (`/etc/docker/daemon.json`), ¿qué pasa con los contenedores que ya están corriendo?',
        ),
      ],
      // Sent once answerable (D217); the disabled text stays only as the engine's field.
      gate: (ctx) => rotationEverywhere(prodWorld(ctx)) && sawSpaceBack(ctx),
      askWhenOpen: true,
      disabledText:
        'Vas a poder responder cuando el cambio esté aplicado y hayas visto cuánto lugar volvió.',
      options: [
        {
          id: 'daemon-restart',
          text: 'Rotan desde que se reinicia Docker',
          reply: [
            lucia(
              'Docker lee `daemon.json` al arrancar, sí, pero eso solo cambia el valor por defecto de los contenedores nuevos. Los que ya existen tienen la suya guardada.',
            ),
          ],
        },
        {
          id: 'until-recreated',
          text: 'Siguen sin rotar hasta que se recreen',
          correct: true,
          reply: [
            lucia(
              'Eso: la configuración de logs se fija al crear el contenedor, como las variables y la memoria. Por eso hizo falta el `up -d`, y al borrar el contenedor viejo se fue su log de 8 GB.',
            ),
          ],
        },
        {
          id: 'restart',
          text: 'Rotan después de un `docker restart`',
          reply: [
            lucia('`restart` reinicia el mismo contenedor, con su configuración de siempre.'),
          ],
        },
        {
          id: 'old-logs',
          text: 'Se les borran los logs viejos',
          reply: [
            lucia(
              'Nadie toca los logs viejos: los de los contenedores que ya existen siguen creciendo igual.',
            ),
          ],
        },
      ],
    },
  ],
  complete: closeM82.complete,
  hints: [
    'El cambio de Lucía está en el `compose.yaml`. ¿Con qué se aplica un cambio del archivo, y qué le pasa al contenedor viejo (y a su log)?',
    'Desde `/srv/lumen`: `docker compose up -d`. Después, `df -h`.',
    '`docker compose up -d` recrea la API, el worker, la web y recos con el bloque `logging`: al borrar el contenedor viejo de la API se va su log de 8.4 GB, y los nuevos rotan a los 10 MB. La configuración de logs, como las variables, se fija al crear el contenedor: con `daemon.json` pasa lo mismo, los que ya existen no cambian hasta recrearlos. Respuesta: «Siguen sin rotar hasta que se recreen».',
  ],
  reactions: [restartedApi, ...appliedToSome, ...closeM82.reactions],
  closing: [],
  manual: ['log-rotation'],
  mapReveal: ['act8-logs'],
};

// --- M8.3 -----------------------------------------------------------------------------------------

const has = (world: DockerWorld, tag: string) => world.images.some((i) => i.tags.includes(tag));

/** The cleanup's state part: no untagged images, and the three that go, gone. */
export const cleanedUp = (world: DockerWorld): boolean =>
  !world.images.some((i) => i.tags.length === 0) && TO_REMOVE.every((t) => !has(world, t));

/** A `builder prune` that removed cache, since the act's start (D155). */
const cachePruned = (ctx: LumenCtx): boolean =>
  ctx.events.some((e) => e.type === 'build-cache.pruned' && e.records > 0);
const cachePrunedAll = (ctx: LumenCtx): boolean =>
  ctx.events.some((e) => e.type === 'build-cache.pruned' && e.all);

/** A listing of images (`docker images`, `image ls`) or `system df` at `index`, on prod-01. */
function listedImages(ctx: LumenCtx, index: number, systemDf = true): boolean {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output' || e.line === null || hostAt(ctx, index) !== 'prod') {
    return false;
  }
  return dockerCalls(e.line).some((words) => {
    const call = dockerCall(words);
    if (!call) return false;
    if (call.sub === 'images') return true;
    // `image ls` reads as sub `ps` (lines.ts aliases `ls` for every group).
    if (call.group === 'image' && (call.sub === 'ps' || call.sub === 'list')) return true;
    return systemDf && call.group === 'system' && call.sub === 'df';
  });
}

/** A listing seen after the last image left. */
function sawAfterLastRemoval(ctx: LumenCtx): boolean {
  const last = ctx.events.findLastIndex((e) => e.type === 'image.removed');
  return ctx.events.some((_, i) => i > last && listedImages(ctx, i));
}

/** Guard 6 spoke (its lines are in the transcript). */
const guard6Fired = (ctx: LumenCtx): boolean =>
  (ctx.transcript ?? []).some(
    (t) => t.kind === 'message' && (t.text === PRUNE_ALL_TEXT || t.text === PRUNE_STOPPED_TEXT),
  );

const sawImagesInMission = (ctx: LumenCtx): boolean => {
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    if (listedImages(ctx, i, false)) return true;
  }
  return false;
};

/** `docker rmi lumen-api:latest` while `4f2a91c` keeps the image: only an extra tag went. */
const removedLatest: LumenReaction = {
  id: 'removed-latest',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    printed(e).includes('Untagged: lumen-api:latest') &&
    has(prodWorld(ctx), 'lumen-api:4f2a91c'),
  say: [lucia('Ese era solo un tag de más: la `4f2a91c` sigue.')],
};

/** Untagged `lumen-*` images (Nico's builds without `-t`). */
const untaggedLeft = (world: DockerWorld): boolean => world.images.some((i) => i.tags.length === 0);

/** The last removal of one of the three tagged images that go (its index), or -1. */
const lastTaggedRemoval = (ctx: LumenCtx): number =>
  ctx.events.findLastIndex(
    (e) => e.type === 'image.removed' && e.tags.some((t) => TO_REMOVE.includes(t)),
  );

/** The user's last removal or prune (image or cache), or -1. */
const lastCleanup = (ctx: LumenCtx): number =>
  ctx.events.findLastIndex((e) => e.type === 'image.removed' || e.type === 'build-cache.pruned');

const sawImagesAfter = (ctx: LumenCtx, index: number, systemDf: boolean): boolean =>
  ctx.events.some((_, i) => i > index && listedImages(ctx, i, systemDf));

/** The three tagged ones gone, the untagged ones left, and a listing after (D218). */
const untaggedNudge: LumenReaction = {
  id: 'untagged-left',
  holds: (ctx) => {
    const world = prodWorld(ctx);
    return (
      TO_REMOVE.every((t) => !has(world, t)) &&
      untaggedLeft(world) &&
      sawImagesAfter(ctx, lastTaggedRemoval(ctx), false)
    );
  },
  say: [
    lucia(
      'Bien esas tres. ¿Y las que no tienen nombre? `docker images` no las muestra de entrada.',
    ),
  ],
};

const CACHE_SEEN = 'cache-left-seen';
const CACHE_WAITED = 'cache-left-waited';
const imagesDoneCacheNot = (ctx: LumenCtx): boolean =>
  cleanedUp(prodWorld(ctx)) && !cachePruned(ctx);
const CACHE_LINE = [lucia('Imágenes, listas. ¿Y los 2 GB de caché?')];

/** Images done, cache not: after a listing, or 30 s after the last removal (once, D221). */
const cacheNudge: LumenReaction[] = [
  {
    id: CACHE_SEEN,
    holds: (ctx) =>
      !fired(ctx, CACHE_WAITED) &&
      imagesDoneCacheNot(ctx) &&
      sawImagesAfter(
        ctx,
        ctx.events.findLastIndex((e) => e.type === 'image.removed'),
        true,
      ),
    say: CACHE_LINE,
  },
  {
    id: CACHE_WAITED,
    holds: (ctx) => !fired(ctx, CACHE_SEEN) && imagesDoneCacheNot(ctx),
    for: 30_000,
    say: CACHE_LINE,
  },
];

/** Something left over: no untagged, cache pruned, one or two of the three tags still there (D221). */
const leftoverNudge: LumenReaction = {
  id: 'something-left-over',
  holds: (ctx) => {
    const world = prodWorld(ctx);
    const left = TO_REMOVE.filter((t) => has(world, t)).length;
    return (
      !untaggedLeft(world) &&
      cachePruned(ctx) &&
      left > 0 &&
      left < TO_REMOVE.length &&
      sawImagesAfter(ctx, lastCleanup(ctx), false)
    );
  },
  for: 30_000,
  say: [
    lucia(
      'Casi. Repasá la regla: de cada imagen, la que corre y las dos anteriores que anduvieron. ¿Sobra alguna?',
    ),
  ],
};

/** Nico's idea and Lucía's answer: on the next command after the rule, or 20 s after it (D221). */
const NICO_IDEA = [
  nico('¿No es más fácil un `docker system prune -a`? Lo vi en Stack Overflow 😅'),
  lucia('Fijate qué te pregunta antes de decirle que sí 😉'),
];
const IDEA_NEXT = 'm83-idea-next-command';
const IDEA_WAITED = 'm83-idea-waited';
const nicoIdea: LumenReaction[] = [
  {
    id: IDEA_NEXT,
    when: (e, ctx) => e.type === 'shell.line' && !fired(ctx, IDEA_WAITED),
    say: NICO_IDEA,
  },
  { id: IDEA_WAITED, holds: (ctx) => !fired(ctx, IDEA_NEXT), for: 20_000, say: NICO_IDEA },
];

const m83Done = (ctx: LumenCtx): boolean =>
  cleanedUp(prodWorld(ctx)) &&
  cachePruned(ctx) &&
  sawAfterLastRemoval(ctx) &&
  answered('m83-prune')(ctx);

const closeM83 = closingThenWait('m83', m83Done, (ctx) => [
  lucia('Impecable 👌 Tres versiones de cada una, cero basura.'),
  ...(cachePrunedAll(ctx)
    ? []
    : [
        lucia(
          '(La caché la podés borrar entera: desde el lockfile, construir de cero da lo mismo, solo tarda más.)',
        ),
      ]),
]);

const m83: LumenMission = {
  id: M83,
  title: 'Lugar, pero no a cualquier precio',
  type: 'intervene',
  trigger: (ctx) => {
    const usage = dockerUsage(prodWorld(ctx));
    return [
      lucia(
        `Ya que estamos: ${gb(usage.images)} de imágenes y ${gb(usage.cache)} de caché. Ordenemos con criterio, que mañana sale la v2.2.`,
      ),
      lucia(
        'La regla que quiero de acá en más: de cada imagen guardamos la que corre y las dos versiones anteriores que anduvieron, con su commit en el tag. Lo de prueba, como `lumen-recos:dev`, se va. Vos decidí cuáles.',
      ),
    ];
  },
  goal: 'Limpiá imágenes y caché, sin perder las tres versiones para volver atrás.',
  questions: [
    {
      id: 'm83-prune',
      ask: [lucia('Nico proponía `system prune -a`. ¿Por qué se hubiera llevado `d2f6b18`?')],
      // Sent once answerable (D217): asked at the trigger, it gave guard 6's trap away.
      gate: (ctx) => (sawImagesInMission(ctx) && cleanedUp(prodWorld(ctx))) || guard6Fired(ctx),
      askWhenOpen: true,
      disabledText:
        'Vas a poder responder cuando termines de limpiar y mires cómo quedaron las imágenes.',
      options: [
        {
          id: 'older',
          text: 'Porque es más vieja que la que corre',
          reply: [
            lucia(
              '`prune -a` no mira fechas (salvo que le pongas `--filter until=…`): mira si algún contenedor la usa.',
            ),
          ],
        },
        {
          id: 'tagged',
          text: 'No se la llevaba: tiene un tag',
          reply: [
            lucia(
              'Esa es la diferencia con `image prune` solo: sin `-a` borra las que no tienen nombre. Con `-a`, todas las que no usa nadie, con tag o sin tag.',
            ),
          ],
        },
        {
          id: 'unused',
          text: 'Porque ningún contenedor la usa',
          correct: true,
          reply: [
            lucia(
              'Eso. Una imagen para volver atrás, por definición, no la usa nadie… hasta que la necesitás. `prune -a` no distingue una vieja inútil de tu rollback.',
            ),
          ],
        },
        {
          id: 'not-latest',
          text: 'Porque no es `latest`',
          reply: [
            lucia('A `prune` no le importan los tags. Le importa si algún contenedor la usa.'),
          ],
        },
      ],
    },
  ],
  complete: closeM83.complete,
  hints: [
    'Antes de borrar, separá: lo que no tiene nombre, lo que corre, lo que guardamos para volver, y lo demás. ¿Cuáles son las dos versiones anteriores de la API que anduvieron?',
    'El orden de las versiones lo da `git log --oneline` en `/srv/build/lumen`: cada tag es un commit. `docker images` (y `-a`) muestra qué hay. Las sin nombre: `docker image prune`. Las que no guardamos, por nombre: `docker rmi`. La caché: `docker builder prune -a`.',
    'Se guardan `7b3e5a0` (corre), `d2f6b18` y `4f2a91c` de la API (la `c5a09f3` nunca anduvo), las dos de la web y `lumen-recos:7b3e5a0`. Se van las dos sin nombre (`docker image prune`), `lumen-api:9c1d2e0`, `lumen-api:c5a09f3` y `lumen-recos:dev` (`docker rmi`), y la caché (`docker builder prune -a`: con el lockfile, reconstruir da lo mismo). `system prune -a` borraría toda imagen sin contenedor, incluidas las de volver. Respuesta: «Porque ningún contenedor la usa».',
  ],
  reactions: [
    ...nicoIdea,
    removedLatest,
    untaggedNudge,
    ...cacheNudge,
    leftoverNudge,
    ...closeM83.reactions,
  ],
  closing: [],
  manual: ['safe-cleanup'],
  mapReveal: ['act8-pins'],
};

// --- Challenge ------------------------------------------------------------------------------------

/** The v2.2's image: built from `3d8f0a6` and tagged `lumen-api:3d8f0a6`. */
export const v22Image = (world: DockerWorld): Image | undefined =>
  world.images.find((i) => isBuiltFrom(i, V22) && i.tags.includes(`lumen-api:${V22}`));

/** The orphan: redis's old anonymous volume, without a container at the act's start. */
export const orphanOf = (world: DockerWorld): string | undefined =>
  world.volumes.find((v) => isAnonymous(v) && usersOf(world, v.name).length === 0)?.name;

const orphanGone = (ctx: LumenCtx): boolean => {
  const orphan = orphanOf(ctx.initial);
  return orphan !== undefined && !prodWorld(ctx).volumes.some((v) => v.name === orphan);
};

/** After the build: an image listing that shows the v2.2's tag. */
const sawV22Listed = (ctx: LumenCtx): boolean =>
  v22Image(prodWorld(ctx)) !== undefined &&
  ctx.events.some((e, i) => {
    if (!listedImages(ctx, i, false) || e.type !== 'terminal.output') return false;
    return printed(e).includes(`lumen-api:${V22}`) || /lumen-api +3d8f0a6/.test(printed(e));
  });

/** The API's commit tags there are now, but the v2.2's and the one that never worked. */
export function rollbackTargets(world: DockerWorld): string[] {
  return world.images
    .filter((i) => i.tags.some((t) => /^lumen-api:[0-9a-f]{7}$/.test(t)))
    .sort((a, b) => b.created - a.created)
    .flatMap((i) => i.tags.filter((t) => /^lumen-api:[0-9a-f]{7}$/.test(t)))
    .map((t) => t.slice('lumen-api:'.length))
    .filter((t) => t !== V22 && t !== 'c5a09f3');
}

/** "`7b3e5a0`, `d2f6b18` y `4f2a91c`". */
const listed = (tags: string[]): string => {
  const ticked = tags.map((t) => `\`${t}\``);
  if (ticked.length <= 1) return ticked.join('');
  return `${ticked.slice(0, -1).join(', ')} y ${ticked.at(-1) ?? ''}`;
};

/** A build of the API's folder that ran. */
function apiBuild(e: LumenEvent) {
  if (e.type !== 'command.executed' || e.exitCode !== 0) return null;
  const call = buildCall(e.argv);
  return call && (e.cwd ?? '').startsWith(API_DIR) ? call : null;
}

const builtWithoutTag: LumenReaction = {
  id: 'built-without-tag',
  when: (e) => apiBuild(e)?.tags.length === 0,
  say: [lucia('¿Y su nombre? 😉')],
};

const builtLatest: LumenReaction = {
  id: 'built-latest',
  when: (e) => apiBuild(e)?.tags.some((t) => normalizeRef(t) === 'lumen-api:latest') ?? false,
  say: [lucia('`latest` se volvió a mover 😉')],
};

const challenge: LumenMission = {
  id: CHALLENGE8,
  title: 'La v2.2',
  type: 'challenge',
  trigger: [
    nico('Cuando haya lugar, necesito la imagen de la v2.2 para el deploy de mañana 🙏'),
    lucia(
      'Construila vos, con su commit. Y fijate si quedó algo que no sea de nadie, como lo del lunes.',
    ),
  ],
  goal: 'Que Nico tenga su imagen, que no quede nada huérfano, y que sepas a qué podés volver.',
  questions: [
    {
      id: 'ch8-rollback',
      ask: [
        lucia(
          'Si mañana la v2.2 falla, ¿a qué versiones de la API podemos volver sin construir nada?',
        ),
      ],
      gate: sawV22Listed,
      // script gap: the script also gives this question a conceptual hint ("Volver sin construir
      // es usar una imagen que ya está en el server"); the engine has no per-question hints.
      disabledText:
        'Vas a poder responder cuando la imagen de la v2.2 exista y hayas mirado qué imágenes quedan.',
      options: (ctx) => [
        {
          id: 'kept',
          text: `${listed(rollbackTargets(prodWorld(ctx)))}: las que guardamos`,
          correct: true,
          reply: [lucia('Eso 👌')],
        },
        {
          id: 'any',
          text: 'A cualquiera: se reconstruyen en un minuto',
          reply: [
            lucia(
              'Las nuevas, casi. Pero la `4f2a91c` no usaba el lockfile: reconstruida hoy traería la 2.4.0 de `dbpool-lite`, la que nos rompió todo el jueves pasado. Y en un incidente, el minuto pesa.',
            ),
          ],
        },
        {
          id: 'running-only',
          text: 'Solo a `7b3e5a0`: es la única que usa un contenedor',
          reply: [
            lucia(
              'Esa es la que corre hoy. Las otras están justamente para eso, aunque no las use nadie.',
            ),
          ],
        },
        {
          id: 'none',
          text: 'A ninguna: el `builder prune` borró todo',
          reply: [lucia('Borró la caché de build, no las imágenes.')],
        },
      ],
    },
  ],
  complete: (ctx) => v22Image(prodWorld(ctx)) !== undefined && orphanGone(ctx),
  hints: [
    'Tres cosas: la imagen de la v2.2 con su nombre de siempre, algo que quedó sin dueño desde el lunes, y saber a qué versiones de la API se puede volver.',
    'La imagen se construye en `/srv/build/lumen/api`, con el commit de `HEAD` en el tag. Lo del lunes: cuando se recreó redis, algo suyo quedó sin contenedor; `docker volume ls`, y acordate qué `prune` borra solo lo anónimo. Las versiones: `docker images`.',
    '`docker build -t lumen-api:$(git rev-parse --short HEAD) .` en `/srv/build/lumen/api`. `docker volume prune` borra el volumen huérfano de redis (solo los anónimos sin contenedor). Y `docker images lumen-api`: se puede volver a las que guardamos.',
  ],
  reactions: [builtWithoutTag, builtLatest],
  closing: [nico('¡Gracias! Mañana la deployamos 🚀')],
};

// --- Act close: the Wiki update (W13–W15) ----------------------------------------------------------

const wikiClose: LumenMission = {
  id: WIKI8,
  title: 'La wiki',
  type: 'answer',
  // W13 is applied at Lucía's first message.
  effects: ['wiki.w13'],
  trigger: [
    lucia('Última wiki de la semana, prometido 😄 La regla de las tres versiones la escribo yo.'),
    lucia('Lo del disco y los logs, vos.'),
  ],
  goal: 'Ayudala a Lucía a sumar a la wiki lo que aprendiste hoy.',
  questions: [
    {
      id: 'w14-disk',
      ask: [lucia('En el runbook: el disco se llena. ¿Qué anotamos?')],
      options: [
        {
          id: 'system-prune',
          text: '`docker system prune -a` y listo',
          reply: [lucia('Y chau versiones para volver atrás.')],
        },
        {
          id: 'measure',
          text: 'Medir (`df`, `docker system df` y los logs) y limpiar con criterio',
          correct: true,
          effects: ['wiki.w14'],
          reply: [lucia('Eso. Medir primero, como con todo.')],
        },
        {
          id: 'rm-logs',
          text: 'Borrar los `-json.log` con `rm`',
          reply: [lucia('No libera nada mientras Docker los tenga abiertos.')],
        },
      ],
    },
    {
      id: 'w15-logging',
      ask: [lucia('¿Y qué lleva todo servicio nuevo, para que no nos pase de nuevo?')],
      options: [
        {
          id: 'nothing',
          text: 'Nada: Docker rota los logs solo',
          reply: [lucia('Eso creía yo 🙈')],
        },
        {
          id: 'debug',
          text: '`LOG_LEVEL: debug`, para tener todo',
          reply: [lucia('😅 Ya vimos cómo termina.')],
        },
        {
          id: 'logging',
          text: 'Un bloque `logging` con `max-size` y `max-file`',
          correct: true,
          effects: ['wiki.w15'],
          reply: [lucia('Eso. Y la base y redis lo toman la próxima vez que se recreen.')],
        },
      ],
    },
  ],
  hints: [],
  closing: [lucia('Y alertas de disco: otra más para la lista de «lo que todavía no tenemos» 😅')],
};

// --- The act ---------------------------------------------------------------------------------------

export const act8: Act<DockerWorld, LumenEvent> = {
  id: 'act8',
  title: 'Acto 8 — No space left on device',
  initialState: act8World,
  transition: [],
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'Se llenó el disco de prod-01 y el build falla. Medís qué ocupa lugar, ponés rotación a los logs y limpiás sin borrar las imágenes que necesitás para volver atrás.',
    topics: ['Qué ocupa el disco en Docker', 'Rotación de logs', 'Limpiar sin romper el rollback'],
    commands: ['df -h', 'docker system df', 'docker image prune', 'docker builder prune'],
  },
  intro: 'El miércoles',
  premise:
    'Miércoles. El build de la v2.2 falla: no queda disco en prod-01. Encontrá qué lo llenó y limpiá sin tirar lo que necesitás para volver atrás.',
  assumes:
    'Este acto asume que ya sabés moverte por `prod-01`, usar `docker ps`, `docker images`, `logs`, `inspect` (con `-f`) y `docker build -t lumen-api:<commit> .` en `/srv/build/lumen/api`; que un cambio en el `compose.yaml` se aplica con `docker compose up -d` y recrea el contenedor; que la API se vuelve atrás con el tag de una imagen anterior, así que esas imágenes tienen que estar, y que la `c5a09f3` nunca anduvo; que desde el lockfile (`npm ci`) una build de cero da lo mismo; que hay volúmenes con nombre y anónimos, y un `volume prune` que borra solo los anónimos; y que el lunes, cuando se recreó redis, su volumen anónimo viejo quedó huérfano, sin contenedor.',
  // Every entry up to Act 7 is available from the start of Act 8.
  manual: MANUAL.filter((e) => e.act <= 7).map((e) => e.id),
  mapStart: [
    'all',
    'env-file',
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
  ],
  mapReveal: ['act8-done'],
  // Every act-wide reaction and guard is said in «Devs» too (D217); Caro's stay in «Tickets».
  reactions: [
    dockerOnNotebook,
    sshFromProd,
    literalPassword,
    volumeInUse,
    editsFiles,
    storeDown,
    composeV1,
    exportedApiTag,
    permissionDenied,
    theGap,
    globBeforeSudo,
    sudoDocker,
    logRemoved,
    logTruncated,
    lowDisk,
    checkoutsHang,
  ].map((r) => ({ ...r, say: sayIn(TEAM, r.say) })),
  guards: GUARDS.map((g) => ({ ...g, say: g.say.map((m) => ({ to: TEAM, ...m })) })),
  // M8.1, M8.3 and the challenge are talks with Nico: they happen in the team's channel.
  // Everything in «Devs» (D217, D221): missions, the Wiki close and the act's last lines.
  missions: [teamMission(m81), teamMission(m82), teamMission(m83)],
  challenge: teamMission(challenge),
  epilogue: teamMission(wikiClose),
  closing: [
    lucia(
      'Arrancaste hace nueve días mirando `docker ps`, y hoy ordenaste el disco de prod sin tirar ni una versión 🙌',
    ),
    lucia(
      'Ya sos parte del equipo de verdad. Mañana, deploy de la v2.2: con `--wait`, sin `down`, y con backup antes 😉',
    ),
  ].map(inTeam),
  estimatedMinutes: 23,
};
