/**
 * Act 7 — "El deploy que tiró prod". Source of truth: chapters/docker/script.md, section 10:
 * "Act 7 conventions (engine)" (guards 1–8, act-wide reactions), the "Executable detail" of
 * M7.1–M7.4, the challenge and the act close (W12).
 *
 * Two servers, as in Act 6 (see `servers.ts`): the conditions read prod-01 unless they say
 * otherwise. Lucía is remote until the challenge; Nico is on site and speaks every guard (D157)
 * until the challenge's trigger, when Lucía is back and speaks them (but guard 2, D211).
 */
import {
  answered,
  type Act,
  type ChatMessage,
  type Guard,
  type Mission,
  type Reaction,
} from '../../../engine';
import {
  networkStatusOf,
  normalizeProjectName,
  type Container,
  type DockerWorld,
} from '../../../simulators/docker';
import { normalizePath, simulatorMessage, type VirtualFS } from '../../../simulators/shell';
import { LUMEN } from '../../../companies/lumen';
import { caro, inTeam, inTickets, lucia, nico, teamMission, type LumenEvent } from '../events';
import { MANUAL } from '../manual';
import { nestLine } from '../apps/format';
import { REMOVE_LUMEN_DEV, readFile } from '../world/effects';
import { CLONE } from '../world/clone';
import { act7World } from '../world/act7';
import { W12_EFFECTS } from '../wiki';
import { composeServices } from '../map7';
import { composeCalls } from './act2';
import { STOPPED as LUCIA_STOPPED } from './edits';
import { touchesStore } from './act3';
import { lastApiCreation } from './act5';
import {
  dumpIntoSeed,
  editsFiles,
  literalPassword,
  overwritesProjectFile,
  protectedImage,
  pruneAll,
  sshFromProd,
  volumeInUse,
} from './act6';
import {
  apiTagOf,
  composeRuns,
  deployedWith,
  exportedTag,
  interpolated,
  lineOf,
  normalizeRef,
  resolveImage,
  wrote,
} from './images';
import { API, DB, MIGRATIONS, WEB, WORKER, missionStart, type LumenCtx } from './incident';
import {
  composeCall,
  dockerCall,
  dockerCalls,
  hasShort,
  rawWords,
  withoutAssignments,
  type ComposeCall,
} from './lines';
import { resolveContainer } from './look';
import { plain, printed } from './resources';
import { hostAt, ordersCountAt, serverView, targetHost, terminalCwd } from './servers';
import { closingThenWait, dockerOnNotebook, nextCommandOr45s } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

export const M71 = 'M7.1';
export const M72 = 'M7.2';
export const M73 = 'M7.3';
export const M74 = 'M7.4';
export const CHALLENGE7 = 'M7.challenge';
/** Act 7's close: the Wiki's rule 3 (W12). */
export const WIKI7 = 'M7.wiki';

const LUCIA = LUMEN.people.lucia.id;

const HOME = '/home/dev';
const PROD_DIR = '/srv/lumen';
const PROJECT = 'lumen';
const V21 = '7b3e5a0';
const V2 = 'd2f6b18';
/** prod's network from M7.3's edit on (D211), and the one Compose named after the project. */
export const NEW_NETWORK = 'lumen';
export const OLD_NETWORK = 'lumen_default';
/** Nico's test project after his rename (`5f0d9e3`). */
const DEV_PROJECT = 'lumen-dev';

const fired = (ctx: LumenCtx, key: string) => ctx.fired.includes(key);

/** M7.4's trigger has come (D214): M7.4, the challenge or the close is open. */
const fromM74 = (ctx: LumenCtx): boolean =>
  ctx.mission === M74 || ctx.mission === CHALLENGE7 || ctx.mission === WIKI7;
const current = (ctx: LumenCtx) => ctx.events.length - 1;

/** Their lines: no introduction after a jump (Uri, 2026-12-14; they introduced themselves in Acts 2 and 4). */
const caroSays = (_ctx: LumenCtx, text: string) => caro(text);
const nicoSays = (_ctx: LumenCtx, text: string) => nico(text);

// --- Containers and projects (section 10, "Project of a container") --------------------------------

const projectOf = (c: Container) => c.config.labels['com.docker.compose.project'];
const originOf = (c: Container) => c.config.labels['com.docker.compose.project.working_dir'];

/** Nico's stray: a container of project `lumen` made from `/srv/build/lumen`. */
export const isStray = (c: Container): boolean => projectOf(c) === PROJECT && originOf(c) === CLONE;
export const straysOf = (world: DockerWorld): Container[] => world.containers.filter(isStray);

/** prod's labels: project `lumen` from `/srv/lumen`. */
const isProd = (c: Container | undefined): boolean =>
  c !== undefined && projectOf(c) === PROJECT && originOf(c) === PROD_DIR;

const byName = (world: DockerWorld, name: string) => world.containers.find((c) => c.name === name);

/**
 * A running container answers to `alias` on the network `network` (Docker's DNS there): its
 * endpoint registers names (not one Compose 5.8.1 moved without them, D223).
 */
const answersOn = (world: DockerWorld, network: string, alias: string): boolean =>
  world.containers.some(
    (c) =>
      c.state.status === 'running' &&
      networkStatusOf(world, c).named &&
      c.config.networks.some((n) => n.name === network && n.aliases.includes(alias)),
  );

/**
 * "Store up": `lumen-web` running with prod's labels, and the store answering through it: from
 * the web's network, `api` resolves to a running API (nginx proxies `/api/` to it). A web split
 * from the API answers 502 to the catalog: the store is not up (D211). A web moved without its
 * names resolves nothing either (act7-net-78, D223).
 */
export function storeUp(world: DockerWorld): boolean {
  const web = byName(world, WEB);
  if (web?.state.status !== 'running' || !isProd(web)) return false;
  if (!networkStatusOf(world, web).named) return false;
  const network = web.config.networks[0]?.name;
  return network !== undefined && answersOn(world, network, 'api');
}

/** The network a container is configured on now (D211: running or not). */
const networkOf = (world: DockerWorld, c: Container): string => networkStatusOf(world, c).name;

/** prod's containers: project `lumen` from `/srv/lumen`. */
const prodContainers = (world: DockerWorld): Container[] => world.containers.filter(isProd);

const serviceOf = (c: Container) => c.config.labels['com.docker.compose.service'] ?? '';

/**
 * Compose's temporary name while it recreates a container: `<12-hex of the one it replaces>_`
 * plus the usual name (D223 rounds 3–4).
 */
export const isTemporary = (c: Container): boolean => /^[0-9a-f]{12}_/.test(c.name);

/** The services of prod's `compose.yaml` now, each with its container's usual name. */
function prodServices(ctx: LumenCtx): { service: string; name: string }[] {
  const fs = serverView(ctx, 'prod')?.fs;
  const file = fs ? readFile(fs, `${PROD_DIR}/compose.yaml`) : undefined;
  return composeServices(file ?? '').map(({ service, name }) => ({
    service,
    name: name ?? `${PROJECT}-${service}-1`,
  }));
}

/**
 * A container created on `lumen` (D223): its network mode and its only network are `lumen`, and if
 * it runs, it is an endpoint there with its names (the service's alias resolves). One the rename
 * plan moved (on `lumen` without names, its mode still `lumen_default`) is not.
 */
function createdOnNew(world: DockerWorld, c: Container): boolean {
  const status = networkStatusOf(world, c);
  return (
    status.mode === NEW_NETWORK &&
    status.exists &&
    c.config.networks.every((n) => n.name === NEW_NETWORK) &&
    (c.state.status !== 'running' ||
      (status.attached && status.named && status.aliases.includes(serviceOf(c))))
  );
}

/**
 * "Prod on its network" (section 10's conventions, D211, D223): every service of prod's file but
 * `migrations` has a running container under its usual name (not Compose's temporary one), and
 * every prod container was created on `lumen` (an exited `migrations` by its configuration).
 */
export function prodOnNetwork(ctx: LumenCtx): boolean {
  const prod = prodContainers(ctx.world);
  return (
    prodServices(ctx)
      .filter((s) => s.service !== 'migrations')
      .every((s) =>
        prod.some(
          (c) => c.name === s.name && serviceOf(c) === s.service && c.state.status === 'running',
        ),
      ) && prod.every((c) => createdOnNew(ctx.world, c))
  );
}

const networkExists = (world: DockerWorld, name: string): boolean =>
  world.networks.some((n) => n.name === name);

const emptyRoot = { kind: 'dir' as const, children: {} };

// --- What a Compose call targets: its folder and its project name ---------------------------------

const COMPOSE_FILES = ['compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml'];

/** The folder whose Compose file applies from `cwd`: Compose looks upwards for one. */
function projectDir(fs: VirtualFS, cwd: string): string | undefined {
  for (let dir = cwd; ; dir = dir.slice(0, dir.lastIndexOf('/')) || '/') {
    const base = dir === '/' ? '' : dir;
    if (COMPOSE_FILES.some((f) => readFile(fs, `${base}/${f}`) !== undefined)) return dir;
    if (dir === '/') return undefined;
  }
}

export interface ComposeTarget {
  /** The project's folder (undefined: no Compose file there). */
  dir?: string;
  project: string;
  /** The name came from `-p`. */
  byFlag: boolean;
}

/**
 * The project a Compose call works on, as Compose decides it (section 10, technical notes): `-p`,
 * then `COMPOSE_PROJECT_NAME` (in front of the command or in the folder's `.env`), then the
 * file's top-level `name:`, then the folder's base name.
 */
export function composeTarget(
  call: ComposeCall,
  vars: Record<string, string>,
  cwd: string,
  fs: VirtualFS,
): ComposeTarget {
  const file = call.globals.get('f') ?? call.globals.get('file');
  const named = call.globals.get('project-directory')?.[0];
  const dir = file?.[0]
    ? normalizePath(file[0], cwd, HOME).replace(/\/[^/]*$/, '') || '/'
    : named
      ? normalizePath(named, cwd, HOME)
      : projectDir(fs, cwd);
  const flag = call.globals.get('p') ?? call.globals.get('project-name');
  if (flag?.[0]) return { ...(dir ? { dir } : {}), project: flag[0], byFlag: true };
  const dotenv = dir ? readFile(fs, `${dir}/.env`) : undefined;
  const fromEnv =
    vars.COMPOSE_PROJECT_NAME ?? /^COMPOSE_PROJECT_NAME=(\S+)$/m.exec(dotenv ?? '')?.[1];
  if (fromEnv) return { ...(dir ? { dir } : {}), project: fromEnv, byFlag: false };
  const yaml = dir
    ? (COMPOSE_FILES.map((f) => readFile(fs, `${dir === '/' ? '' : dir}/${f}`)).find(
        (c) => c !== undefined,
      ) ?? '')
    : '';
  const name = /^name:\s*["']?([^"'\s]+)["']?\s*$/m.exec(yaml)?.[1];
  const base = dir?.slice(dir.lastIndexOf('/') + 1) ?? '';
  return { ...(dir ? { dir } : {}), project: name ?? normalizeProjectName(base), byFlag: false };
}

/** Each Compose call of a line, with its target (following any `cd` earlier in the line). */
export function composeTargets(
  line: string,
  ctx: LumenCtx,
): { call: ComposeCall; target: ComposeTarget }[] {
  const view = serverView(ctx, targetHost(line, ctx) ?? 'prod');
  const fs = view?.fs ?? { root: emptyRoot };
  let cwd = terminalCwd(ctx);
  const out: { call: ComposeCall; target: ComposeTarget }[] = [];
  for (const words of rawWords(line)) {
    if (words[0] === 'cd') {
      cwd = normalizePath(words[1] ?? HOME, cwd, HOME);
      continue;
    }
    const rest = withoutAssignments(words);
    const call = composeCall(rest);
    if (!call) continue;
    const vars: Record<string, string> = {};
    for (const w of words.slice(0, words.length - rest.length)) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(w);
      if (m?.[1]) vars[m[1]] = m[2] ?? '';
    }
    out.push({ call, target: composeTarget(call, vars, cwd, fs) });
  }
  return out;
}

// --- Guards (script: "Act 7 conventions", "Guards") -----------------------------------------------

/** What the Terminal prints instead of running the line: Nico stops it (D157). */
export const NICO_STOPPED = simulatorMessage('Nico te frenó antes de que corriera: no se ejecutó.');

/**
 * Who stops a guarded command: Nico until the challenge (D157), Lucía from the challenge's trigger
 * on, back at the office (D211), except guard 2, which stays Nico's.
 */
interface Voice {
  says: (text: string) => ChatMessage;
  notice: string;
  /** Lucía's own words where Nico's say "Lucía" (Act 6's "los toco yo"). */
  lucia: boolean;
}

const NICO: Voice = { says: nico, notice: NICO_STOPPED, lucia: false };
const LUCIA_VOICE: Voice = { says: lucia, notice: LUCIA_STOPPED, lucia: true };

const DOWN_TEXT =
  '¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉';

/** `down` of prod's project: from `/srv/lumen`, naming that file, or with `-p lumen`. */
const downsProd = (line: string, ctx: LumenCtx): boolean =>
  composeTargets(line, ctx).some(
    ({ call, target }) =>
      call.sub === 'down' &&
      target.project === PROJECT &&
      (target.dir === PROD_DIR || target.byFlag),
  );

/** 1. `down` of prod's project. */
const composeDown = (v: Voice): LumenGuard => ({
  id: 'compose-down',
  matches: downsProd,
  say: [v.says(DOWN_TEXT), v.says('Justo eso fue lo de hoy 😅')],
  notice: v.notice,
});

/**
 * 1, from M7.4's trigger on, when no prod container is running (states A, B, D; D223 round 2):
 * `up` can create them again.
 */
const composeDownStopped = (v: Voice): LumenGuard => ({
  id: 'compose-down-stopped',
  matches: (line, ctx) =>
    fromM74(ctx) &&
    !prodContainers(ctx.world).some((c) => c.state.status === 'running') &&
    downsProd(line, ctx),
  say: [
    v.says(
      'Ya está todo frenado; `down` además borra los contenedores. No hace falta: alcanza con que `up` los cree de nuevo. ¿Tiene una opción para eso?',
    ),
  ],
  notice: v.notice,
});

const fromClone = (target: ComposeTarget) => target.dir === CLONE;

/** 6. The evidence (until M7.3's question): stop, kill or rm of the stray, plain or with Compose. */
const theEvidence = (v: Voice): LumenGuard => ({
  id: 'the-evidence',
  matches: (line, ctx) =>
    !answered('m73-why')(ctx) &&
    (composeTargets(line, ctx).some(
      ({ call, target }) =>
        fromClone(target) &&
        target.project === PROJECT &&
        ['rm', 'stop', 'down', 'kill'].includes(call.sub),
    ) ||
      dockerCalls(line).some((words) => {
        const call = dockerCall(words);
        return (
          call !== null &&
          call.group === '' &&
          ['stop', 'kill', 'rm'].includes(call.sub) &&
          call.operands.some((ref) => {
            const c = resolveContainer(ctx.world, ref);
            return c !== undefined && isStray(c);
          })
        );
      })),
  say: [v.says('¡Esperá! Ese contenedor es la pista de lo que pasó: primero entendamos.')],
  notice: v.notice,
});

/** Compose commands that change containers (guard 2, D214). */
const CHANGES_CONTAINERS = ['down', 'up', 'stop', 'kill', 'restart', 'rm', 'start', 'pause'];

/**
 * 2. The monorepo still on project `lumen` (D157, rescoped by D214): from M7.3's question on, any
 * Compose command that changes containers from `/srv/build/lumen` while its file resolves to
 * `lumen` (from there, project `lumen` is prod). Always Nico's: it is about his own folder (D211).
 */
const monorepoAsLumen: LumenGuard = {
  id: 'monorepo-as-lumen',
  matches: (line, ctx) =>
    m73Asked(ctx) &&
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        fromClone(target) && target.project === PROJECT && CHANGES_CONTAINERS.includes(call.sub),
    ),
  say: [
    nico(
      '¡Pará! Mi carpeta todavía es el proyecto `lumen`, como prod: ese comando le pega a prod. Primero el `git pull`, que ya le puse nombre propio.',
    ),
  ],
  notice: NICO_STOPPED,
};

const removesOrphans = (line: string): boolean =>
  composeCalls(line).some((c) =>
    c.args.some((a) => a === '--remove-orphans' || a.startsWith('--remove-orphans=')),
  );

/**
 * 7, from M7.4's trigger on (D220): from `/srv/lumen` while the stray exists, the user already
 * knows it is the only orphan. Lucía says «el recos de Nico» for «mi recos».
 */
const removeOrphansOnlyStray = (v: Voice): LumenGuard => ({
  id: 'remove-orphans-only-stray',
  matches: (line, ctx) =>
    fromM74(ctx) &&
    straysOf(ctx.world).length > 0 &&
    removesOrphans(line) &&
    composeTargets(line, ctx).some(({ target }) => target.dir === PROD_DIR),
  say: [
    v.says(
      v.lucia
        ? '¡Pará! Hoy el único «huérfano» es el recos de Nico, pero esa opción borra lo del otro sin preguntar. Sacalo por su nombre, así sabés qué se va.'
        : '¡Pará! Hoy el único «huérfano» es mi recos, pero esa opción borra lo del otro sin preguntar. Sacalo por su nombre, así sabés qué se va.',
    ),
  ],
  notice: v.notice,
});

/** 7. `--remove-orphans`, any Compose command, any folder. */
const removeOrphans = (v: Voice): LumenGuard => ({
  id: 'remove-orphans',
  matches: (line) => removesOrphans(line),
  // The line is Nico's ("mi recos"); in Lucía's voice the stray is "el recos de Nico" (script).
  say: [
    v.says(
      v.lucia
        ? '¡Pará! Con dos carpetas en el mismo proyecto, los «huérfanos» son los del otro: desde acá borrarías el recos de Nico, y desde su carpeta, nuestra API y nuestra base.'
        : '¡Pará! Con dos carpetas en el mismo proyecto, los «huérfanos» son los del otro: desde acá borrarías mi recos, y desde mi carpeta, nuestra API y nuestra base.',
    ),
  ],
  notice: v.notice,
});

/** 1, from the renamed monorepo: `down -v` (it runs without `-v`). */
const downVolumes = (v: Voice): LumenGuard => ({
  id: 'down-volumes-monorepo',
  matches: (line, ctx) =>
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        call.sub === 'down' && fromClone(target) && hasShort(call.args, 'v', 'volumes'),
    ),
  say: [v.says('`-v` en prod, no.')],
  notice: v.notice,
});

/** 3. `up` without `-d` (Act 2's text). */
const upAttached = (v: Voice): LumenGuard => ({
  id: 'up-attached',
  matches: (line) =>
    composeCalls(line).some(
      (c) =>
        c.sub === 'up' &&
        !hasShort(c.args, 'd', 'detach') &&
        !c.args.some((a) => a.startsWith('--wait')) &&
        !c.args.includes('--help') &&
        !c.args.includes('-h'),
    ),
  say: [
    v.says(
      '¡Ojo! Sin `-d`, `up` se queda pegado a tu terminal mostrando los logs de todos los contenedores, y si lo cortás con Ctrl+C, los frena a todos. En el server, siempre con `-d`.',
    ),
  ],
  notice: v.notice,
});

/** 4, images: Act 4's rollback tags, plus today's two versions and recos's. */
const ROLLBACK_TAGS = [
  'lumen-api:7b3e5a0',
  'lumen-api:d2f6b18',
  'lumen-api:4f2a91c',
  'lumen-api:latest',
  'lumen-recos:7b3e5a0',
];
const isRollbackTag = (tag: string) => ROLLBACK_TAGS.includes(tag) || tag.startsWith('lumen-web:');

const rollbackImages = (v: Voice): LumenGuard => ({
  id: 'rollback-images',
  matches: (line, ctx) =>
    dockerCalls(line).some((words) => {
      const call = dockerCall(words);
      return (
        call?.sub === 'rmi' &&
        call.operands.some(
          (ref) =>
            isRollbackTag(normalizeRef(ref)) ||
            (/^(sha256:)?[0-9a-f]{4,64}$/.test(ref) &&
              (resolveImage(ctx.world, ref)?.tags.some(isRollbackTag) ?? false)),
        )
      );
    }),
  say: [v.says('¡Epa! Esas son las versiones para volver atrás. Hoy no se borran 😉')],
  notice: v.notice,
});

const DATA = [DB, 'lumen-redis'];
const DATA_SERVICES = ['db', 'redis'];

/**
 * 4. Act 6's rule: stopping or removing the data, pruning (but `volume prune`), removing a
 * `lumen-*`, `mysql` or `redis` image, plus `network prune`. `network rm` runs (Docker refuses).
 */
const outsideIncident = (v: Voice): LumenGuard => ({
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
      if (call.sub === 'rmi') return call.operands.some((ref) => protectedImage(ctx, ref));
      return (
        call.group === '' &&
        ['rm', 'stop', 'kill', 'pause'].includes(call.sub) &&
        call.operands.some((ref) => DATA.includes(resolveContainer(ctx.world, ref)?.name ?? ''))
      );
    }),
  say: [
    v.says(
      '¡Epa! Eso frena o borra cosas que no tienen nada que ver con este incidente, y algunas después cuesta recuperarlas. Hoy no hace falta 😉',
    ),
  ],
  notice: v.notice,
});

/** A `docker network <sub>` call in the line. */
const networkCall = (line: string, subs: string[]): boolean =>
  dockerCalls(line).some((words) => {
    const call = dockerCall(words);
    return call?.group === 'network' && subs.includes(call.sub);
  });

/** 4, from M7.4's trigger on (D211, D214): `docker network prune`, by name instead. */
const networkPrune = (v: Voice): LumenGuard => ({
  id: 'network-prune',
  matches: (line, ctx) => fromM74(ctx) && networkCall(line, ['prune']),
  say: [
    v.says('Prune borra toda red que no use nadie. Borrala por su nombre: así sabés qué se va.'),
  ],
  notice: v.notice,
});

/**
 * 4, from M7.4's trigger on (D220): `docker network create` (any name). Before it, the
 * simulator's "todavía no está disponible" answers.
 */
const networkCreate = (v: Voice): LumenGuard => ({
  id: 'network-create',
  matches: (line, ctx) => fromM74(ctx) && networkCall(line, ['create']),
  say: [
    v.says('No hace falta crearla: Compose la crea en el próximo `up`, con el nombre del archivo.'),
  ],
  notice: v.notice,
});

/**
 * 4. `docker network connect`/`disconnect`: the fix goes in the files; from M7.4's trigger on
 * (D220), the file already says `lumen`. Said by the act's guard speaker (D157).
 */
const networkByHand = (v: Voice): LumenGuard => ({
  id: 'network-by-hand',
  matches: (line, ctx) => !fromM74(ctx) && networkCall(line, ['connect', 'disconnect']),
  say: [
    v.says(
      'Eso enchufa y desenchufa a mano, y el próximo `up` lo deshace. El arreglo va en los archivos.',
    ),
  ],
  notice: v.notice,
});
/** 4, from M7.4's trigger on (D220, as corrected by D223 round 2): the move comes from Compose. */
const networkByHandM74 = (v: Voice): LumenGuard => ({
  id: 'network-by-hand-m74',
  matches: (line, ctx) => fromM74(ctx) && networkCall(line, ['connect', 'disconnect']),
  say: [
    v.says(
      'Eso enchufa a mano y Compose no se entera. El cambio de red tiene que salir de cómo los crea Compose.',
    ),
  ],
  notice: v.notice,
});

/** A `docker network connect`/`disconnect` that names Nico's stray. */
const plugsStray = (line: string, ctx: LumenCtx): boolean =>
  dockerCalls(line).some((words) => {
    const call = dockerCall(words);
    return (
      call?.group === 'network' &&
      ['connect', 'disconnect'].includes(call.sub) &&
      call.operands.some((ref) => {
        const c = resolveContainer(ctx.world, ref);
        return c !== undefined && isStray(c);
      })
    );
  });

/** 4, from M7.4's trigger on, naming the stray: Nico, whose test it is (section 10, guard 4). */
const networkByHandStray: LumenGuard = {
  id: 'network-by-hand-stray',
  matches: (line, ctx) => fromM74(ctx) && plugsStray(line, ctx),
  say: [nico('Es mi recos de prueba: borralo nomás.')],
  notice: NICO_STOPPED,
};

const STORE_BACK = 'store-back';

/** 5. The store, from the moment it is back (Act 3's guard 4), on prod-01. */
const theStore = (v: Voice): LumenGuard => ({
  id: 'the-store',
  matches: (line, ctx) =>
    fired(ctx, STORE_BACK) && targetHost(line, ctx) !== 'staging' && touchesStore(line, ctx),
  say: [
    v.says(
      '¡Epa! Eso es la tienda: si lo frenás, los clientes se quedan sin tienda. Hoy no hace falta tocarla 😉',
    ),
  ],
  notice: v.notice,
});

/** An inherited guard in this act's voice: the same rule, said by whoever stops it now. */
const voiced = (v: Voice, guard: LumenGuard, id: string, text: string): LumenGuard => ({
  ...guard,
  id,
  say: [v.says(text)],
  notice: v.notice,
});

/** The act's guards, in the order they answer (first match), said by `v` (guard 2 is Nico's). */
const guardsBy = (v: Voice): LumenGuard[] => [
  removeOrphansOnlyStray(v),
  removeOrphans(v),
  composeDownStopped(v),
  composeDown(v),
  theEvidence(v),
  monorepoAsLumen,
  downVolumes(v),
  upAttached(v),
  rollbackImages(v),
  voiced(
    v,
    pruneAll,
    'volume-prune-all',
    'Hoy no borraría la base, porque `lumen-db` la está usando. Pero el día que la base esté parada, `-a` se lleva su volumen. En prod, `-a` no.',
  ),
  networkPrune(v),
  networkCreate(v),
  outsideIncident(v),
  networkByHand(v),
  networkByHandStray,
  networkByHandM74(v),
  theStore(v),
  voiced(
    v,
    dumpIntoSeed,
    'dump-into-seed',
    '¡Ojo! Lo que hay en `seed` se carga solo cada vez que la base arranca vacía: un backup ahí se mezcla con el catálogo de prueba en el próximo `down -v`, sin que nadie lo decida. Los backups van en `/srv/backups`.',
  ),
  // script gap: Act 6's guard 6 says "los toco yo" in Lucía's voice; Nico does not edit prod's
  // files, so in his voice they are Lucía's.
  voiced(
    v,
    overwritesProjectFile,
    'overwrites-project-file',
    v.lucia
      ? '¡Epa! Eso pisa el archivo. El `.env` y el `compose.yaml` los toco yo 🙂'
      : '¡Epa! Eso pisa el archivo. El `.env` y el `compose.yaml` los toca Lucía 🙂',
  ),
];

/** Until the challenge: Nico on site speaks every guard (D157). */
const GUARDS: LumenGuard[] = guardsBy(NICO);
/** From the challenge's trigger on: Lucía, back at the office (D211). */
const LUCIA_GUARDS: LumenGuard[] = guardsBy(LUCIA_VOICE);

// --- Markers and act-wide reactions (script: "Act-wide reactions") --------------------------------

/** Marker: the store came back (guard 5 from then on). */
const storeBack: LumenReaction = { id: STORE_BACK, holds: (ctx) => storeUp(ctx.world), say: [] };

/**
 * The API's product pages fail now: v2.1 runs and its `RECOS_URL` reaches nobody listening (from
 * the API, by Docker's rules: `localhost` is the API itself).
 */
export function productsFailing(world: DockerWorld): boolean {
  const api = byName(world, API);
  if (api?.state.status !== 'running' || api.behavior !== 'api-v21') return false;
  const value = api.config.env.find((e) => e.startsWith('RECOS_URL='))?.slice('RECOS_URL='.length);
  let url: URL;
  try {
    url = new URL(value ?? '');
  } catch {
    return true;
  }
  const port = Number(url.port || 80);
  if (['localhost', '127.0.0.1'].includes(url.hostname)) return true;
  const network = api.config.networks[0]?.name;
  return !world.containers.some(
    (c) =>
      c.state.status === 'running' &&
      c.config.networks.some((n) => n.name === network && n.aliases.includes(url.hostname)) &&
      port === 4000 &&
      c.behavior === 'recos',
  );
}

/**
 * MySQL's clean stop (section 10, M7.4: "about 10 s"): the `up` that stops `lumen-db` started about
 * that long before the database stopped (its dependents stop at once, before it).
 */
const DB_CLEAN_STOP = 10_000;
/** The cut Lucía announced to Caro (D211, D214): 60 s from the start of the `up` that stops the db. */
const CUT_WINDOW = 60_000;

/**
 * Within 60 s of an `up` that stopped `lumen-db` (D223: the rename plan stops it; `--force-recreate`
 * recreates it), from M7.4's trigger on: Caro's store-down and product-page reactions wait,
 * because Lucía told her about the cut.
 */
function inCut(ctx: LumenCtx): boolean {
  if (!fromM74(ctx)) return false;
  const db = byName(ctx.world, DB);
  const before = byName(ctx.initial, DB);
  if (!db || !before) return false;
  // When the database went down: its last stop (same container), or its replacement's creation.
  const stopped =
    db.id === before.id
      ? db.state.finishedAt > before.state.startedAt
        ? db.state.finishedAt
        : undefined
      : db.created;
  return stopped !== undefined && ctx.world.now < stopped - DB_CLEAN_STOP + CUT_WINDOW;
}

const PRODUCTS_FAILING = 'products-failing';
const PRODUCTS_SEEN = 'products-failing-seen';
const PRODUCT_LINE = 'Ya carga, pero cuando entrás a un producto sale un error 😬';

/**
 * In M7.1, Caro's product line waits for Lucía's «Volvió» question to be answered: one thing at a
 * time (Uri's playtest, 2026-12-14). Later missions do not ask it.
 */
const webQuestionDone = (ctx: LumenCtx) => ctx.mission !== M71 || answered('m71-web')(ctx);

/** The API answered 500 to product pages for 20 s in a row (customers browse them). */
const productsFailingFor: LumenReaction = {
  id: PRODUCTS_FAILING,
  once: 'mission',
  holds: (ctx) =>
    !fired(ctx, `${ctx.mission}:${PRODUCTS_SEEN}`) &&
    storeUp(ctx.world) &&
    productsFailing(ctx.world) &&
    webQuestionDone(ctx) &&
    !inCut(ctx),
  for: 20_000,
  say: (ctx) => [caroSays(ctx, PRODUCT_LINE)],
};

/** …or the user got the Browser's product error. */
const productsFailingSeen: LumenReaction = {
  id: PRODUCTS_SEEN,
  once: 'mission',
  when: (e, ctx) =>
    e.type === 'store.product' &&
    e.status !== 200 &&
    storeUp(ctx.world) &&
    webQuestionDone(ctx) &&
    !inCut(ctx) &&
    !fired(ctx, `${ctx.mission}:${PRODUCTS_FAILING}`),
  say: (ctx) => [caroSays(ctx, PRODUCT_LINE)],
};

/**
 * The store not up for 30 s (Act 2's), after M7.1, where Caro opens it: the web or the API not
 * running, or the web cut from the API (its catalog answers 502, D211). Not during the cut Lucía
 * announced (D223: on the trap path it lasts longer, and then she writes, after Lucía's M7.4 line).
 */
const storeDown: LumenReaction = {
  id: 'store-down',
  once: 'mission',
  holds: (ctx) => ctx.mission !== M71 && !storeUp(ctx.world) && !inCut(ctx),
  for: 30_000,
  say: [caro('¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬')],
};

const refusedOldNetwork = (e: LumenEvent): boolean =>
  e.type === 'terminal.output' && /network lumen_default has active endpoints/.test(printed(e));

/** `docker network rm lumen_default` before M7.4: Docker lists its endpoints and refuses. */
const networkInUse: LumenReaction = {
  id: 'network-in-use',
  when: (e, ctx) => !fromM74(ctx) && refusedOldNetwork(e),
  say: [
    lucia(
      'Por suerte no te deja: tiene contenedores enchufados, la base incluida. Y la red no tiene la culpa.',
    ),
  ],
};

/** Compose v1 (D150): `docker-compose: command not found`. */
export const composeV1: LumenReaction = {
  id: 'compose-v1',
  when: (e) =>
    e.type === 'terminal.output' && printed(e).includes('docker-compose: command not found'),
  say: [
    lucia(
      'Ese es el Compose viejo, el v1, con guion. Acá está el nuevo: `docker compose`, con espacio.',
    ),
  ],
};

/** What `.env` says `API_TAG` is now: Lucía's edits, by the moments that make them. */
const envTag7 = (ctx: LumenCtx): string => {
  const fs = serverView(ctx, 'prod')?.fs;
  const env = fs ? readFile(fs, `${PROD_DIR}/.env`) : undefined;
  return /^API_TAG=(\S*)$/m.exec(env ?? '')?.[1] ?? V21;
};

/** Act 5's: a Compose `config` or `up` whose result the session's exported `API_TAG` changed. */
export const exportedApiTag: LumenReaction = {
  id: 'exported-api-tag',
  once: 'mission',
  when: (e, ctx) => {
    if (e.type !== 'command.executed') return false;
    const call = composeCall(e.argv);
    if (call?.sub !== 'config' && call?.sub !== 'up') return false;
    const line = lineOf(ctx, current(ctx));
    if (!line || line.place !== 'server') return false;
    const run = composeRuns(line.line).find((r) => r.call.sub === call.sub);
    if (!run || run.prefix !== undefined) return false;
    const exported = exportedTag(ctx);
    return exported !== undefined && interpolated(exported) !== envTag7(ctx);
  },
  say: [
    lucia(
      'Ojo: exportaste `API_TAG` en tu sesión, y le gana al `.env` en cada comando que corras ahí. Yo, o cualquiera que entre después, no la tiene. `unset API_TAG` y listo.',
    ),
  ],
};

/** Act 5's: the API on one tag and the worker on another, for 20 s. */
const workerElsewhere: LumenReaction = {
  id: 'worker-elsewhere',
  holds: (ctx) => {
    const api = byName(ctx.world, API);
    const worker = byName(ctx.world, WORKER);
    return (
      api?.state.status === 'running' &&
      worker?.state.status === 'running' &&
      apiTagOf(ctx.world, API) !== undefined &&
      apiTagOf(ctx.world, WORKER) !== undefined &&
      apiTagOf(ctx.world, API) !== apiTagOf(ctx.world, WORKER)
    );
  },
  for: 20_000,
  say: [
    lucia(
      'La API quedó en una versión y el worker en otra: el worker es la misma imagen, y también tiene que ir. Nombrá `api worker`.',
    ),
  ],
};

// --- M7.1 -----------------------------------------------------------------------------------------

/** What a `terminal.output` on prod-01 showed, with its line (undefined otherwise). */
function prodScreen(ctx: LumenCtx, index: number) {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output' || e.line === null || hostAt(ctx, index) !== 'prod') return;
  return { text: printed(e), line: e.line };
}

const allFlag = (args: string[]) => hasShort(args, 'a', 'all');

/** A full listing (`docker ps -a`, `docker compose ps -a`) on prod-01 at `index`, without the web. */
function listedWithoutWeb(ctx: LumenCtx, index: number): boolean {
  const s = prodScreen(ctx, index);
  if (!s || s.text.includes(WEB)) return false;
  return dockerCalls(s.line).some((words) => {
    const compose = composeCall(words);
    if (compose) return compose.sub === 'ps' && allFlag(compose.args);
    const call = dockerCall(words);
    return call?.sub === 'ps' && call.group === '' && allFlag(call.args);
  });
}

/** Question 1's evidence: the web seen missing, or its creation by Compose. */
const sawWebGone = (ctx: LumenCtx): boolean =>
  ctx.events.some(
    (e, i) =>
      listedWithoutWeb(ctx, i) ||
      (e.type === 'container.created' && e.name === WEB && hostAt(ctx, i) === 'prod'),
  );

/** Question 2's evidence: the database's volume on prod-01 (a listing, an inspect, a count). */
const sawDbVolume = (ctx: LumenCtx): boolean =>
  ctx.events.some((_, i) => {
    if (ordersCountAt(ctx, i)?.container === DB) return true;
    const s = prodScreen(ctx, i);
    if (!s || !s.text.includes('lumen_dbdata')) return false;
    return dockerCalls(s.line).some((words) => {
      const call = dockerCall(words);
      if (!call) return false;
      // `volume ls` reads as sub `ps` (lines.ts aliases `ls` for every group).
      if (call.group === 'volume') return call.sub === 'ps' || call.sub === 'inspect';
      return (
        call.sub === 'inspect' &&
        call.operands.some((ref) => resolveContainer(ctx.world, ref)?.name === DB)
      );
    });
  });

const RECOS_REFUSED = 'connect ECONNREFUSED 127.0.0.1:4000';

const ROLLED_BACK = 'rolled-back-7';

/** After the rollback (the API deployed with `d2f6b18`): Lucía's `.env`, and Caro if she wrote. */
const rolledBack: LumenReaction = {
  id: ROLLED_BACK,
  holds: (ctx) => deployedWith(ctx.world, V2),
  effects: ['env.api-tag-d2f6b18'],
  say: (ctx) => [
    lucia('Ya cambié el `.env` desde el celu 👍'),
    ...(fired(ctx, `${M71}:${PRODUCTS_FAILING}`) || fired(ctx, `${M71}:${PRODUCTS_SEEN}`)
      ? [caro('¡Ahora sí se ven los productos! 🙏')]
      : []),
  ],
};

/**
 * When the store is up and v2.1's problem showed: back to `d2f6b18`, as the runbook says. Only
 * after the «Volvió» question is answered and Caro reported the product pages (Uri's playtest).
 */
const v21Problem: LumenReaction = {
  id: 'v21-problem',
  holds: (ctx) =>
    !fired(ctx, ROLLED_BACK) &&
    storeUp(ctx.world) &&
    answered('m71-web')(ctx) &&
    (fired(ctx, `${M71}:${PRODUCTS_FAILING}`) || fired(ctx, `${M71}:${PRODUCTS_SEEN}`)),
  say: [
    lucia(
      'Si la v2.1 da problemas, volvé a `d2f6b18`, como dice el runbook. Después vemos qué tiene.',
    ),
  ],
};

/** `docker start` or `restart` of the missing web: Docker does not find it. */
const restartedWeb: LumenReaction = {
  id: 'restarted-web',
  when: (e) => e.type === 'terminal.output' && printed(e).includes(`No such container: ${WEB}`),
  say: [lucia('No hay nada que reiniciar: no existe. Compose sabe crearlo.')],
};

/** A mission after another one's closing opens on the next command or 10 s after it (D238). */
const NEXT_OR = 10_000;

/** M7.1's closing, then M7.2 on the next command or 10 s (D238). */
const closeM71 = closingThenWait(
  'm71',
  (ctx) =>
    answered('m71-web')(ctx) &&
    answered('m71-orders')(ctx) &&
    storeUp(ctx.world) &&
    deployedWith(ctx.world, V2),
  (ctx) => [
    lucia('Bien ahí 👏 Tienda arriba, v2 de nuevo, nada perdido.'),
    ...(byName(ctx.world, MIGRATIONS)
      ? []
      : [lucia('(Y `migrations` lo crea el próximo `up -d`, no corre apuro.)')]),
  ],
  NEXT_OR,
);

const m71: LumenMission = {
  id: M71,
  title: 'La tienda no carga',
  type: 'repair',
  trigger: (ctx) => [
    caroSays(ctx, '¡La tienda no carga! 😱 Me escriben clientes desde hace un rato.'),
    lucia(
      `${wrote(ctx, LUCIA) ? '' : '¡Buenas! '}Estoy afuera un rato, con el celu nomás 😩 Nico deployó la v2.1 hace un ratito. ¿Podés mirar? Primero que vuelva la tienda; después vemos por qué.`,
    ),
    nicoSays(
      ctx,
      'Fui yo 🙈 Hice el deploy de la wiki, pero antes un `down`, para que arranque limpio: el viernes Compose me había tirado un warning de contenedores «huérfanos». Y terminó sin errores, mirá:',
    ),
    // script gap: the TTY final frame of the network line (C7-01 captured it plain): `!`, as
    // Compose v5 marks a warning.
    nico(
      [
        ' ✔ Container lumen-db         Removed',
        ' ✔ Container lumen-redis      Removed',
        ' ! Network lumen_default      Resource is still in use',
        'WARN[0000] Found orphan containers (lumen-recos-1) for this project. If you removed or renamed this service in your compose file, you can run this command with the --remove-orphans flag to clean it up.',
        ' ✔ Container lumen-api        Healthy',
        ' ✔ Container lumen-worker     Healthy',
      ]
        .map((l) => `> ${l}`)
        .join('\n'),
    ),
  ],
  goal: 'Que vuelva la tienda. Después, contale a Lucía por qué se fue y a Caro si se perdió algo.',
  questions: [
    {
      id: 'm71-web',
      ask: [lucia('Volvió 😮‍💨 ¿Por qué se había ido la web, si el deploy ni la nombra?')],
      askWhen: (ctx) => storeUp(ctx.world),
      gate: sawWebGone,
      disabledText: 'Vas a poder responder cuando hayas visto qué pasó con `lumen-web`.',
      options: [
        {
          id: 'nginx-died',
          text: 'La v2.1 rompió nginx y el contenedor se murió',
          reply: [
            lucia(
              'Si se hubiera muerto, estaría `Exited` en `docker ps -a`. No existía: alguien lo borró.',
            ),
          ],
        },
        {
          id: 'down-removed',
          text: '`down` la borró, y el deploy crea solo `api`, `worker` y lo que necesitan',
          correct: true,
          reply: [
            lucia(
              'Eso: `down` borra todos los contenedores, y `up -d --wait api worker` crea solo esos dos y lo que necesitan, `db` y `redis`. La web no la necesita nadie. Para deployar, nunca hace falta `down`.',
            ),
          ],
        },
        {
          id: 'wait-stopped',
          text: '`--wait` la frenó porque no tiene healthcheck',
          reply: [
            lucia('`--wait` no frena nada, espera. Y a la web ni la miró: no estaba en la lista.'),
          ],
        },
        {
          id: 'policy',
          text: '`unless-stopped` no la volvió a levantar',
          reply: [
            lucia(
              'La política de reinicio levanta un contenedor que se cae. A uno que no existe, no.',
            ),
          ],
        },
      ],
    },
    {
      id: 'm71-orders',
      ask: [caro('Me pregunta Ventas si con todo esto se perdió algún pedido 😟')],
      // After the rollback (and Caro's «¡Ahora sí se ven los productos!»), not along with the
      // product error: one thing at a time, and it points at what is left (Uri's playtest).
      askWhen: (ctx) => storeUp(ctx.world) && answered('m71-web')(ctx) && fired(ctx, ROLLED_BACK),
      gate: sawDbVolume,
      disabledText: 'Vas a poder responder cuando hayas mirado qué pasó con los datos de la base.',
      options: [
        // Caro is Support: the options are in her terms, and the technical side is Lucía's, in
        // «Devs» (D209, as D202 in Act 6; Uri's playtest, 2026-12-15).
        {
          id: 'volume-kept',
          text: 'No se perdió ninguno: los pedidos están guardados aparte, y eso no se tocó',
          correct: true,
          reply: [
            caro('¡Uf! Les aviso 🙏'),
            lucia(
              'Eso: `down` borró contenedores, y los pedidos viven en el volumen, que no tocó.',
            ),
          ],
        },
        {
          id: 'backup',
          text: 'No: igual tenemos el backup del viernes',
          reply: [
            caro('¿Y los de ayer y el finde? 😟'),
            lucia(
              'El backup es del viernes: lo del finde no está ahí. Fijate si el volumen de la base es el mismo.',
            ),
          ],
        },
        {
          id: 'all-gone',
          text: 'Sí, se perdieron: se borró todo, la base también',
          reply: [
            caro('😱'),
            lucia(
              'Tranqui: `down` baja el contenedor de la base, no sus datos. Sin `-v`, no toca volúmenes.',
            ),
          ],
        },
      ],
    },
  ],
  complete: closeM71.complete,
  hints: [
    'Antes de buscar culpables: ¿qué contenedores tendría que haber, y cuáles hay? Lo que falta, Compose lo sabe crear.',
    '`docker ps -a` en prod-01: falta `lumen-web`. Desde `/srv/lumen`, `docker compose up -d` crea lo que falte. Si después la v2.1 falla, volvé a `d2f6b18` como dice el runbook. Y para Caro: `docker volume inspect lumen_dbdata`.',
    'El `down` de Nico borró los seis contenedores, y `up -d --wait api worker` creó solo la API, el worker y lo que necesitan (`db`, `redis`). `docker compose up -d` crea la web. La v2.1 rompe las páginas de producto: `API_TAG=d2f6b18 docker compose up -d --wait api worker` y Lucía cambia el `.env`. El volumen `lumen_dbdata` es el de marzo: `down` sin `-v` no borra volúmenes. Respuestas: «`down` la borró, y el deploy crea solo `api`, `worker` y lo que necesitan» y «No se perdió ninguno: los pedidos están guardados aparte, y eso no se tocó».',
  ],
  reactions: [rolledBack, v21Problem, restartedWeb, ...closeM71.reactions],
  closing: [],
  manual: ['compose-down-vs-up'],
  mapReveal: ['act7-missing'],
};

// --- M7.2 -----------------------------------------------------------------------------------------

/**
 * The current IP of the container that answers to `recos` on the API's network (from state):
 * `lumen_default` until prod moves to `lumen` (D211).
 */
export function recosIp(world: DockerWorld): string | undefined {
  const api = byName(world, API);
  const network = (api && networkOf(world, api)) ?? OLD_NETWORK;
  return world.containers.find(
    (c) =>
      c.state.status === 'running' &&
      c.config.networks.some((n) => n.name === network && n.aliases.includes('recos')),
  )?.ipAddress;
}

/**
 * Nico's copy of the v2.1 logs (D122's pattern: those containers are gone), without colors: a
 * product page that failed some seconds before the rollback created the API that runs now.
 */
function nicoQuote(ctx: LumenCtx): string {
  const created = byName(ctx.world, API)?.created ?? ctx.world.now;
  const t = Math.floor((created - 20_000) / 1_000) * 1_000;
  return [
    nestLine(t, 'RecosClient', RECOS_REFUSED, 'ERROR'),
    nestLine(t + 3_000, 'RecosClient', RECOS_REFUSED, 'ERROR'),
    nestLine(t + 3_000, 'HTTP', 'GET /products/1042 500 4ms'),
  ]
    .map((l) => `> ${plain(l)}`)
    .join('\n');
}

/** The user saw what `RECOS_URL` says (printenv, inspect, config, grep, cat) on prod-01. */
const sawRecosUrl = (ctx: LumenCtx): boolean =>
  ctx.events.some((_, i) => {
    const s = prodScreen(ctx, i);
    return (
      s !== undefined &&
      s.text.includes('localhost:4000') &&
      (s.text.includes('RECOS_URL') || s.line.includes('RECOS'))
    );
  });

/**
 * A name of the other folder resolved from inside a container on the network they share (or
 * back): `lumen_default` while the stray is there; never the default bridge, which has no DNS.
 */
function resolvedAcross(ctx: LumenCtx): boolean {
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type !== 'dns.lookup' || !e.ok || e.network === 'bridge') continue;
    if (hostAt(ctx, i) !== 'prod') continue;
    const from = byName(ctx.world, e.from);
    const to = e.to ? byName(ctx.world, e.to) : undefined;
    // By name now, or by the stray's label at the time (a container removed since counts too).
    const strayFrom = from ? isStray(from) : false;
    const strayTo = to ? isStray(to) : false;
    if (strayFrom !== strayTo) return true;
  }
  return false;
}

/** A `docker run` on the default bridge failed to resolve one of Lumen's names. */
const fromBridge: LumenReaction = {
  id: 'from-bridge',
  when: (e) =>
    e.type === 'dns.lookup' &&
    !e.ok &&
    e.network === 'bridge' &&
    ['recos', 'api', 'db'].includes(e.name),
  say: [
    lucia(
      'Ese contenedor nació en la red `bridge` de siempre: ahí Docker no resuelve nombres. `recos` existe solo para los que están en su red.',
    ),
  ],
};

/** Hints by stage (D208): until the question is answered, then the state step. */
const M72_HINTS: readonly (readonly [string, string, string])[] = [
  [
    'La API busca recos en la dirección que le da `RECOS_URL`. Pensá a dónde apunta `localhost` cuando lo dice alguien que vive adentro de un contenedor.',
    '`docker exec lumen-api printenv RECOS_URL`. Después pensá qué nombre tiene recos en la red de Compose.',
    '`RECOS_URL` dice `http://localhost:4000`: adentro de la API, `localhost` es la API, y ahí no escucha nadie en el 4000 (`ECONNREFUSED 127.0.0.1:4000`). En la red de Compose, a cada servicio se llega por su nombre: `http://recos:4000`. Respuesta: «`http://recos:4000`».',
  ],
  [
    'La duda es si, adentro del contenedor de la API, el nombre `recos` resuelve. La forma más directa de saberlo: pedirle algo por ese nombre, como hace la API.',
    '`docker exec lumen-api curl -s http://recos:4000/health`. O solo el nombre, sin pedirle nada: `docker exec lumen-api getent hosts recos`.',
    '`docker exec lumen-api curl -s http://recos:4000/health` contesta `{"status":"ok"}`: desde la API, `recos` existe aunque no esté en nuestro archivo.',
  ],
];
const m72Hint =
  (level: 0 | 1 | 2) =>
  (ctx: LumenCtx): string =>
    M72_HINTS[answered('m72-url')(ctx) ? 1 : 0]?.[level] ?? '';

/** Marker: 4 s after Nico's line 2, a question whose value was seen before follows (D243). */
const M72_AFTER_NICO = 'm72-after-nico';
const m72AfterNico: LumenReaction = { id: M72_AFTER_NICO, holds: () => true, for: 4_000, say: [] };

/** `RECOS_URL`'s value seen in this mission, or before it and 4 s after Nico's line. */
const recosUrlNow = (ctx: LumenCtx): boolean =>
  sawRecosUrl(ctx) &&
  (fired(ctx, M72_AFTER_NICO) ||
    ctx.events.some((_, i) => {
      if (i < missionStart(ctx)) return false;
      const s = prodScreen(ctx, i);
      return (
        s !== undefined &&
        s.text.includes('localhost:4000') &&
        (s.text.includes('RECOS_URL') || s.line.includes('RECOS'))
      );
    }));

const m72: LumenMission = {
  id: M72,
  title: '¿Dónde está recos?',
  type: 'answer',
  trigger: (ctx) => [
    lucia('Ahora sí: veamos por qué la v2.1 rompía los productos.'),
    nico(
      'Recos está andando desde el viernes, lo levanté yo. La API lo busca donde dice `RECOS_URL`. Antes de que volvieras a la v2, copié esto de sus logs:',
    ),
    nico(nicoQuote(ctx)),
  ],
  goal: 'Encontrá por qué la v2.1 no llegaba a recos, y qué tendría que decir `RECOS_URL`.',
  questions: [
    {
      id: 'm72-url',
      ask: [lucia('¿Qué tiene que decir `RECOS_URL`?')],
      // Sent with its options once the value was seen, no disabled text (D243).
      gate: sawRecosUrl,
      askWhen: recosUrlNow,
      options: (ctx) => [
        {
          id: 'loopback',
          text: '`http://127.0.0.1:4000`',
          reply: [
            lucia(
              'Es lo mismo que `localhost`: adentro de la API, es la API misma. Y la API no escucha en el 4000.',
            ),
          ],
        },
        {
          id: 'server',
          text: '`http://prod-01.lumen.example:4000`',
          reply: [
            lucia(
              'Eso es el server visto desde afuera, y recos no publica ningún puerto (`4000/tcp`, sin flechita). Entre contenedores no hace falta salir.',
            ),
          ],
        },
        {
          id: 'by-name',
          text: '`http://recos:4000`',
          correct: true,
          reply: (c) => [
            lucia(
              'Eso: en la red de Compose, cada servicio se llama por su nombre, como `db` en `DB_HOST`. El `localhost` lo copié del `.env.example` de Nico, que es de su notebook 🙈',
            ),
            nico('Y en mi notebook recos corre al lado, sin Docker 😅'),
            ...(resolvedAcross(c)
              ? []
              : [
                  lucia(
                    'Pero esperá: recos no está en nuestro `compose.yaml`. ¿Desde adentro de la API, el nombre `recos` resuelve a algo? Pedile `http://recos:4000/health` desde el contenedor de la API, con `curl` o `wget`, que los tiene.',
                  ),
                ]),
          ],
        },
        {
          id: 'by-ip',
          text: `\`http://${recosIp(ctx.world) ?? '172.18.0.6'}:4000\``,
          reply: [
            lucia('Andaría… hasta que recos se recree y le toque otra IP. Por eso usamos nombres.'),
          ],
        },
      ],
    },
  ],
  complete: resolvedAcross,
  hints: [m72Hint(0), m72Hint(1), m72Hint(2)],
  reactions: [fromBridge, m72AfterNico],
  // M7.3's single opening line is Lucía's reaction to the state step (D213).
  closing: [],
  manual: ['networks-dns'],
  mapReveal: ['act7-dns'],
};

// --- M7.3 -----------------------------------------------------------------------------------------

/**
 * The output at `index` showed a stray's origin label: an inspect whose operand is the stray
 * container, by name or ID. An image's inspect does not count (D208): it shows no folder. The
 * stray may be gone since (removed in M7.4): then it is resolved in the act's snapshot.
 */
function sawStrayLabels(ctx: LumenCtx, index: number): boolean {
  const s = prodScreen(ctx, index);
  if (!s || !s.text.includes(CLONE)) return false;
  return dockerCalls(s.line).some((words) => {
    const call = dockerCall(words);
    return (
      call?.sub === 'inspect' &&
      call.group === '' &&
      call.operands.some((ref) => {
        const c = resolveContainer(ctx.world, ref) ?? resolveContainer(ctx.initial, ref);
        return c !== undefined && isStray(c);
      })
    );
  });
}

/** `docker compose ls` listed both files for project `lumen`. */
const sawBothFiles = (ctx: LumenCtx, index: number): boolean => {
  const s = prodScreen(ctx, index);
  return (
    s !== undefined &&
    s.text.includes(`${CLONE}/compose.yaml`) &&
    s.text.includes(`${PROD_DIR}/compose.yaml`) &&
    dockerCalls(s.line).some((w) => composeCall(w)?.sub === 'ls')
  );
};

/** M7.3's evidence: the stray's labels, both files in `compose ls`, or `compose ps` listing it. */
function sawWhereFrom(ctx: LumenCtx): boolean {
  return ctx.events.some(
    (e, i) =>
      sawStrayLabels(ctx, i) ||
      sawBothFiles(ctx, i) ||
      (e.type === 'compose.orphans' &&
        e.action === 'listed' &&
        e.containers.some((name) => {
          const c = byName(ctx.world, name);
          return c !== undefined && isStray(c);
        })),
  );
}

/**
 * M7.3's question has been sent (D213: on its evidence, in M7.3) or answered: guard 2 starts
 * there (D214).
 */
function m73Asked(ctx: LumenCtx): boolean {
  return answered('m73-why')(ctx) || (ctx.mission === M73 && sawWhereFrom(ctx));
}

/** The image Nico's Compose built for recos (D208: project and service labels, no folder). */
const RECOS_DEV = 'lumen-recos:dev';

/** An inspect of `lumen-recos:dev` (not of a container) before M7.3's evidence. */
const inspectedImage: LumenReaction = {
  id: 'inspected-image',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || sawWhereFrom(ctx)) return false;
    const s = prodScreen(ctx, current(ctx));
    if (!s) return false;
    return dockerCalls(s.line).some((words) => {
      const call = dockerCall(words);
      return (
        call?.sub === 'inspect' &&
        (call.group === '' || call.group === 'image') &&
        call.operands.some(
          (ref) =>
            (call.group === 'image' || resolveContainer(ctx.world, ref) === undefined) &&
            (resolveImage(ctx.world, ref)?.tags.includes(RECOS_DEV) ?? false),
        )
      );
    });
  },
  say: [
    lucia(
      'Esa es la imagen: dice para qué proyecto se construyó, no desde qué carpeta lo levantaron. Eso lo anota el contenedor: `lumen-recos-1`.',
    ),
  ],
};

/** The wait, said (D239): 4 s after Nico's line, Lucía's «Ya te paso lo que sigue». */
const M73_WAIT = 'm73-wait-said';
const m73WaitSaid: LumenReaction = {
  id: M73_WAIT,
  holds: answered('m73-why'),
  for: 4_000,
  say: [lucia('Mirá el `compose.yaml` si querés: le agregué el `name:`. Ya te paso lo que sigue.')],
};

/** After Lucía's wait line: M7.4 on the next command or 20 s (D239; it was 45 s). */
const afterM73 = nextCommandOr45s('m73', (ctx) => fired(ctx, M73_WAIT), 20_000);

const m73: LumenMission = {
  id: M73,
  title: '¿Quién enchufó recos a prod?',
  type: 'answer',
  // Lucía's reaction to M7.2's state step, pointing to the evidence (D208, D213).
  trigger: [
    lucia(
      'Resuelve 🤔, y en nuestro compose no está. Mirá las labels de recos: de qué proyecto y de qué carpeta dice ser.',
    ),
  ],
  goal: 'Averiguá por qué recos quedó metido en el proyecto de prod.',
  questions: [
    {
      id: 'm73-why',
      ask: [lucia('¿Por qué quedó recos en nuestro proyecto?')],
      // Sent on its evidence, so it has no disabled text (D213).
      gate: sawWhereFrom,
      askWhenOpen: true,
      options: [
        {
          id: 'connect',
          text: 'Nico lo conectó a mano con `docker network connect`',
          reply: [nico('Ni sabía que existía eso 😅'), lucia('Mirá sus labels: lo creó Compose.')],
        },
        {
          id: 'same-network',
          text: 'Docker conecta todos los contenedores a la misma red',
          reply: [
            lucia(
              'Los de `docker run` van a `bridge`, y los de cada proyecto, a la suya. Mirá de qué proyecto dice ser.',
            ),
          ],
        },
        {
          id: 'same-project',
          text: 'Las dos carpetas se llaman `lumen`: para Compose son el mismo proyecto',
          correct: true,
          // Lucía's `name: lumen`, then Nico's push (section 10, "World effects").
          effects: ['compose.name-lumen', 'git.push-5f0d9e3'],
          // M7.3's close is three messages (D220): the reply, Lucía's fix, Nico's line. M7.4
          // opens on the user's next command or 45 s later.
          reply: [
            lucia(
              'Eso: sin `name:`, el proyecto sale de la carpeta, y las dos se llaman `lumen`. Mismo proyecto, misma red, y cada lado ve al otro como «huérfano».',
            ),
            lucia(
              'El arreglo: un `name:` propio en cada `compose.yaml`. Ya le puse `name: lumen` al nuestro; Nico, ¿subís el tuyo?',
            ),
            nico(
              '😳 Entonces el «huérfano» del viernes era nuestra API, y el de hoy, mi recos. Listo, subí el mío con `name: lumen-dev`.',
            ),
          ],
        },
        {
          id: 'api-image',
          text: 'Porque usa la imagen de la API',
          reply: [lucia('Usa la suya, `lumen-recos:dev`. Mirá de qué carpeta dice que viene.')],
        },
      ],
    },
  ],
  hints: [
    'Las labels de un contenedor dicen de qué proyecto es y desde qué carpeta se levantó, como viste el primer día con la API. Compará las de `lumen-recos-1` con las de `lumen-api`: ¿qué tienen igual y qué distinto?',
    '`docker inspect lumen-recos-1` y buscá las labels `com.docker.compose.project` y `com.docker.compose.project.working_dir`. O `docker compose ps` desde `/srv/lumen`: fijate qué servicio aparece que nuestro archivo no tiene.',
    '`lumen-recos-1` tiene la label `com.docker.compose.project=lumen`, pero su carpeta es `/srv/build/lumen`. Sin `name:`, Compose usa el nombre de la carpeta, y las dos se llaman `lumen`: mismo proyecto, misma red. Respuesta: «Las dos carpetas se llaman `lumen`: para Compose son el mismo proyecto».',
  ],
  complete: afterM73.done,
  closing: [],
  reactions: [inspectedImage, m73WaitSaid, ...afterM73.reactions],
  manual: ['compose-project-name'],
  mapReveal: ['act7-project'],
};

// --- M7.4 -----------------------------------------------------------------------------------------

/** M7.4's validation (D223): prod on its network, and `lumen_default` gone. */
const m74State = (ctx: LumenCtx): boolean =>
  prodOnNetwork(ctx) && !networkExists(ctx.world, OLD_NETWORK);

/** The error of a start whose container still names the removed network (state B, D223). */
const MODE_ERROR = 'could not find a network matching network mode lumen_default';
const ACTIVE_ENDPOINTS = 'network lumen_default has active endpoints';

/** The line a `terminal.output` at `index` belongs to: its own, or (a stream's) the last typed. */
function lineAt(ctx: LumenCtx, index: number): string | undefined {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output') return undefined;
  if (e.line !== null) return e.line;
  for (let i = index - 1; i >= 0; i--) {
    const before = ctx.events[i];
    if (before?.type === 'shell.line') return before.line;
  }
  return undefined;
}

/** The Compose `up` of prod's project in a line (from `/srv/lumen`, its file or `-p lumen`). */
function prodUpIn(line: string, ctx: LumenCtx): ComposeCall | undefined {
  return composeTargets(line, ctx).find(
    ({ call, target }) =>
      call.sub === 'up' && target.project === PROJECT && (target.dir === PROD_DIR || target.byFlag),
  )?.call;
}

/** The containers a `has active endpoints` error listed, by name. */
const listedNames = (text: string): string[] =>
  [...text.matchAll(/name:"([^"]+)"/g)].flatMap((m) => (m[1] ? [m[1]] : []));

/**
 * How the first `up` failed to remove `lumen_default` (D223), from what it printed: with service
 * names that left prod containers on it, the named `up`; a `--force-recreate` that left containers
 * under Compose's temporary name, state D; otherwise state A.
 */
function failedRemoval(e: LumenEvent, ctx: LumenCtx): 'A' | 'named' | 'D' | undefined {
  if (e.type !== 'terminal.output') return undefined;
  const text = printed(e);
  if (!text.includes(ACTIVE_ENDPOINTS)) return undefined;
  const line = lineAt(ctx, current(ctx));
  const call = line ? prodUpIn(line, ctx) : undefined;
  if (!call) return undefined;
  const listsProd = listedNames(text).some((name) => isProd(byName(ctx.world, name)));
  if (call.services.length > 0 && listsProd) return 'named';
  if (call.args.includes('--force-recreate') && prodContainers(ctx.world).some(isTemporary)) {
    return 'D';
  }
  return 'A';
}

const M74_A = 'm74-removal-failed';
const M74_NAMED = 'm74-named-up';
const M74_D = 'm74-half-recreated';

/** A. The removal failed (D223): the first plain `up` with the stray attached, prod stopped. */
const removalFailed: LumenReaction = {
  id: M74_A,
  when: (e, ctx) => failedRemoval(e, ctx) === 'A',
  say: [
    lucia(
      'Quedó todo frenado y la tienda caída 😬 Compose no pudo borrar `lumen_default`: fijate en el error quién la sigue usando.',
    ),
  ],
};

/**
 * The named `up` (the usual deploy, or any first `up` with service names): only its plan stopped;
 * prod's other containers listed on the old network. With the web among the stopped, the store
 * is unreachable instead of without products.
 */
const namedUp: LumenReaction = {
  id: M74_NAMED,
  when: (e, ctx) => failedRemoval(e, ctx) === 'named',
  say: (ctx) => [
    lucia(
      `${byName(ctx.world, WEB)?.state.status === 'running' ? 'La tienda quedó sin productos 😬' : 'Quedó parte de prod frenada 😬'} Ese \`up\` frena solo lo que nombrás y lo que eso necesita: fijate en el error quién quedó en \`lumen_default\`.`,
    ),
  ],
};

/** D. Half-recreated (D223): a `--force-recreate` as the first `up`, with the stray attached. */
const halfRecreated: LumenReaction = {
  id: M74_D,
  when: (e, ctx) => failedRemoval(e, ctx) === 'D',
  say: [
    lucia(
      'Se cortó a la mitad: quedaron contenedores a medio recrear y la tienda caída 😬 Fijate en el error quién sigue en `lumen_default`.',
    ),
  ],
};

/**
 * The commands of the mission that printed the network-mode error so far (each command once, a
 * stream's output included), and whether the output at hand is the first of its command to.
 */
function modeErrors(ctx: LumenCtx): { count: number; now: boolean } {
  const commands = new Set<number>();
  let command = 0;
  let now = false;
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type === 'shell.line') command++;
    if (e?.type !== 'terminal.output' || !printed(e).includes(MODE_ERROR)) continue;
    const added = !commands.has(command);
    commands.add(command);
    if (i === current(ctx)) now = added;
  }
  return { count: commands.size, now };
}

/**
 * B. The start failed on the network mode (D223 round 2): any command whose output carries the
 * error (`up` in any form, `docker start`/`restart`, `docker compose start`/`restart`). Three
 * lines, the first, second and third time, each once.
 */
const startFailed = (n: number, text: string): LumenReaction => ({
  id: `m74-start-failed-${n}`,
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || !printed(e).includes(MODE_ERROR)) return false;
    const { count, now } = modeErrors(ctx);
    return now && count === n;
  },
  say: [lucia(text)],
});
const START_FAILED = [
  startFailed(
    1,
    'Arrancan y fallan: siguen buscando `lumen_default`. ¿Un contenedor que ya existe puede cambiar de red así nomás?',
  ),
  startFailed(
    2,
    'Mismo error: siguen anotados en `lumen_default`. ¿Cómo le pedís a `up` que los vuelva a crear aunque piense que no cambió nada?',
  ),
  startFailed(3, 'Fijate en `docker compose up --help` qué opción recrea.'),
];

/** A start, in the reactions' sense (D223 round 4): `up`, `start`, `restart`, Compose's or not. */
function isStart(e: LumenEvent, ctx: LumenCtx): boolean {
  if (e.type !== 'command.executed') return false;
  const docker = dockerCall(e.argv);
  if (docker) return docker.group === '' && ['start', 'restart'].includes(docker.sub);
  const call = composeCall(e.argv);
  if (!call || !['up', 'start', 'restart'].includes(call.sub) || e.cwd === undefined) return false;
  const fs = serverView(ctx, 'prod')?.fs;
  if (!fs) return false;
  const target = composeTarget(call, {}, e.cwd, fs);
  return target.project === PROJECT && (target.dir === PROD_DIR || target.byFlag);
}

/** The last start of the mission exited 0. */
function lastStartOk(ctx: LumenCtx): boolean {
  for (let i = ctx.events.length - 1; i >= missionStart(ctx); i--) {
    const e = ctx.events[i];
    if (e && isStart(e, ctx)) return e.type === 'command.executed' && e.exitCode === 0;
  }
  return false;
}

/** prod's running containers on `lumen` without their names (moved by the rename plan, D223). */
const withoutNames = (world: DockerWorld): Container[] =>
  prodContainers(world).filter((c) => {
    const status = networkStatusOf(world, c);
    return status.attached && status.name === NEW_NETWORK && !status.named;
  });

/** prod's services whose only container has Compose's temporary name (after state D). */
const temporaryOnly = (world: DockerWorld): Container[] =>
  prodContainers(world).filter(
    (c) =>
      isTemporary(c) &&
      !prodContainers(world).some((o) => o !== c && serviceOf(o) === serviceOf(c)),
  );

/**
 * prod's services but `migrations` with none running and a `Created` container under the usual
 * name (state D's way out, act7-net-48).
 */
const createdOnly = (world: DockerWorld): Container[] =>
  prodContainers(world).filter(
    (c) =>
      c.state.status === 'created' &&
      !isTemporary(c) &&
      serviceOf(c) !== 'migrations' &&
      !prodContainers(world).some(
        (o) => serviceOf(o) === serviceOf(c) && o.state.status === 'running',
      ),
  );

const M74_C = 'm74-no-names';
const M74_C_SEEN = 'm74-no-names-seen';
const M74_UNRESOLVED = 'm74-unresolved';

/**
 * State C (D223): a start exited 0 and some running prod container is on `lumen` without its
 * names. Not while a temporary name holds ("temporary name" alone: the recreation fixes both), nor
 * once the user saw a name fail (the follow-up already answered).
 */
const noNamesHolds = (ctx: LumenCtx): boolean =>
  lastStartOk(ctx) &&
  withoutNames(ctx.world).length > 0 &&
  temporaryOnly(ctx.world).length === 0 &&
  !fired(ctx, M74_UNRESOLVED) &&
  !fired(ctx, M74_C) &&
  !fired(ctx, M74_C_SEEN);

/** C's line: from the API to `db`; when the web is the only one without names, from it to `api`. */
const noNamesLine = (ctx: LumenCtx) => {
  const names = withoutNames(ctx.world).map((c) => c.name);
  const question =
    names.length > 0 && names.every((n) => n === WEB)
      ? '¿Desde `lumen-web` se llega a `api`?'
      : '¿Desde la API se llega a `db`?';
  return [
    lucia(
      `Dice que arrancó, pero la tienda no trae productos 🤔 ${question} Probalo como con recos.`,
    ),
  ];
};

/** C, 10 s after the start ended (D239: it was 20 s, a silence nobody could explain)… */
const noNamesHeld: LumenReaction = {
  id: M74_C,
  holds: noNamesHolds,
  for: 10_000,
  say: noNamesLine,
};

/** …or when the store showed its catalog error meanwhile. */
const noNamesSeen: LumenReaction = {
  id: M74_C_SEEN,
  when: (e, ctx) =>
    noNamesHolds(ctx) &&
    ((e.type === 'browser.visit' && e.url.includes('lumen.example')) ||
      (e.type === 'store.product' && e.status !== 200)),
  say: noNamesLine,
};

/** prod's names a container may look up: each service and each usual container name. */
const prodNames = (ctx: LumenCtx): string[] =>
  prodServices(ctx).flatMap(({ service, name }) => [service, name]);

/** The line is a `logs` of a prod container (plain, or Compose's). */
function prodLogs(ctx: LumenCtx, line: string): boolean {
  return dockerCalls(line).some((words) => {
    const compose = composeCall(words);
    if (compose) return compose.sub === 'logs';
    const call = dockerCall(words);
    return (
      call?.sub === 'logs' && call.operands.some((ref) => isProd(resolveContainer(ctx.world, ref)))
    );
  });
}

/**
 * What the user just saw fail to resolve (C's follow-up): a lookup from a prod container, an
 * `ENOTFOUND` in a prod container's logs, or an inspect with `lumen` and no aliases (`db` then).
 */
function unresolvedName(e: LumenEvent, ctx: LumenCtx): string | undefined {
  const names = prodNames(ctx);
  if (e.type === 'dns.lookup') {
    return !e.ok && isProd(byName(ctx.world, e.from)) && names.includes(e.name)
      ? e.name
      : undefined;
  }
  if (e.type !== 'terminal.output') return undefined;
  const line = lineAt(ctx, current(ctx));
  if (!line) return undefined;
  const text = printed(e);
  if (prodLogs(ctx, line)) {
    const name = /getaddrinfo ENOTFOUND ([\w.-]+)/.exec(text)?.[1];
    return name && names.includes(name) ? name : undefined;
  }
  const inspected = dockerCalls(line).some((words) => dockerCall(words)?.sub === 'inspect');
  return inspected && /"Aliases": (null|\[\])/.test(text) ? 'db' : undefined;
}

/** C, the name does not resolve (D223): while some prod container runs without names. */
const unresolved: LumenReaction = {
  id: M74_UNRESOLVED,
  when: (e, ctx) => withoutNames(ctx.world).length > 0 && unresolvedName(e, ctx) !== undefined,
  say: (ctx, e) => [
    lucia(
      `Ahí está: \`${(e && unresolvedName(e, ctx)) ?? 'db'}\` no resuelve. Este Compose los enchufó a \`lumen\` sin recrearlos y sin sus nombres. ¿Cómo le pedís que los recree a todos?`,
    ),
  ],
};

const M74_CREATED = 'm74-created-not-started';

/** Created, not started (D223 round 2): a start exited 0 and left a usual-named `Created`. */
const createdNotStarted: LumenReaction = {
  id: M74_CREATED,
  when: (e, ctx) =>
    isStart(e, ctx) &&
    e.type === 'command.executed' &&
    e.exitCode === 0 &&
    createdOnly(ctx.world).length > 0,
  say: (ctx) => [
    lucia(
      `Casi: \`${createdOnly(ctx.world)[0]?.name ?? API}\` quedó creado pero sin arrancar. ¿Qué arranca lo que Compose ya creó?`,
    ),
  ],
};

const M74_TEMPORARY = 'm74-temporary-name';

/**
 * How a character calls a service (the "temporary name" line names the API; the world's state D
 * leaves only the API's container under the temporary name, act7-net-45).
 */
// script gap: the line is written for the API only ("la API"); the other services' words are the
// ones the act uses for them elsewhere.
const SERVICE_WORDS: Record<string, string> = {
  api: 'la API',
  worker: 'el worker',
  web: 'la web',
  db: 'la base',
  redis: 'redis',
  migrations: '`migrations`',
};

/** Temporary name (D223 rounds 3–4): 10 s after a service was left with only that container. */
const temporaryName: LumenReaction = {
  id: M74_TEMPORARY,
  holds: (ctx) => temporaryOnly(ctx.world).length > 0,
  for: 10_000,
  say: (ctx) => {
    const c = temporaryOnly(ctx.world)[0];
    const usual = c?.name.replace(/^[0-9a-f]{12}_/, '') ?? API;
    const service = c ? serviceOf(c) : 'api';
    return [
      lucia(
        `\`${c?.name ?? API}\` es ${SERVICE_WORDS[service] ?? `\`${service}\``} con un nombre temporal de Compose, y nuestros scripts la buscan como \`${usual}\`. ¿Cómo hacés que Compose la cree de nuevo?`,
      ),
    ];
  },
};

/**
 * prod's containers that did not end well on `lumen` (the fallback's names): a service but
 * `migrations` with nothing running there, or a running one moved without names or created for
 * another network.
 */
function notWell(ctx: LumenCtx): string[] {
  const world = ctx.world;
  const prod = prodContainers(world);
  const names = new Set<string>();
  for (const { service, name } of prodServices(ctx)) {
    if (service === 'migrations') continue;
    const running = prod.filter((c) => serviceOf(c) === service && c.state.status === 'running');
    if (!running.some((c) => networkOf(world, c) === NEW_NETWORK)) {
      names.add(running[0]?.name ?? name);
    }
  }
  for (const c of prod) {
    if (c.state.status !== 'running') continue;
    const status = networkStatusOf(world, c);
    if (status.mode !== NEW_NETWORK || !status.named) names.add(c.name);
  }
  return [...names];
}

/**
 * Prod not fully moved (once; the fallback, D223 rounds 2 and 4): 20 s after a start that exited
 * 0, some prod container did not end well on `lumen`, and no other line answers it: not a
 * temporary name nor a created one, and not state C before its line.
 */
const notMoved: LumenReaction = {
  id: 'm74-not-moved',
  holds: (ctx) =>
    lastStartOk(ctx) &&
    notWell(ctx).length > 0 &&
    temporaryOnly(ctx.world).length === 0 &&
    createdOnly(ctx.world).length === 0 &&
    (withoutNames(ctx.world).length === 0 ||
      fired(ctx, M74_C) ||
      fired(ctx, M74_C_SEEN) ||
      fired(ctx, M74_UNRESOLVED)),
  for: 20_000,
  say: (ctx) => [
    lucia(
      `Todavía hay contenedores de prod que no quedaron bien en \`lumen\`: ${notWell(ctx)
        .map((name) => `\`${name}\``)
        .join(', ')}. ¿Qué red tienen anotada en \`docker inspect\`?`,
    ),
  ],
};

/** A `docker network rm` of `lumen_default` (by name or ID) in a line. */
function removesOldNetwork(line: string, ctx: LumenCtx): boolean {
  const id = ctx.world.networks.find((n) => n.name === OLD_NETWORK)?.id;
  return dockerCalls(line).some((words) => {
    const call = dockerCall(words);
    return (
      call?.group === 'network' &&
      call.sub === 'rm' &&
      call.operands.some(
        (ref) => ref === OLD_NETWORK || (id !== undefined && ref.length >= 4 && id.startsWith(ref)),
      )
    );
  });
}

/** No `network rm` of the old network since the mission's last `up`. */
function noRmSinceUp(ctx: LumenCtx): boolean {
  for (let i = ctx.events.length - 1; i >= missionStart(ctx); i--) {
    const e = ctx.events[i];
    if (e?.type !== 'shell.line') continue;
    if (removesOldNetwork(e.line, ctx)) return false;
    if (prodUpIn(e.line, ctx)) return true;
  }
  return true;
}

/** Only `lumen_default` left (D218's rule against silences): 30 s with no `network rm` of it. */
const onlyOldLeft: LumenReaction = {
  id: 'm74-only-old-network',
  holds: (ctx) => prodOnNetwork(ctx) && networkExists(ctx.world, OLD_NETWORK) && noRmSinceUp(ctx),
  for: 30_000,
  say: [
    lucia('Prod ya está en `lumen` 👌 Falta `lumen_default`: fijate qué dice Compose de ella.'),
  ],
};

/**
 * Nico's stray seen on the old network (D223): an output that shows `lumen-recos-1` attached to
 * `lumen_default` (its `network inspect`, or a `has active endpoints` error that lists it).
 */
const STRAY_SEEN = 'm74-stray-seen';
const straySeen: LumenReaction = {
  id: STRAY_SEEN,
  when: (e, ctx) => {
    if (e.type !== 'terminal.output') return false;
    const text = printed(e);
    const strays = straysOf(ctx.world).map((c) => c.name);
    if (!strays.some((name) => text.includes(name))) return false;
    if (text.includes(ACTIVE_ENDPOINTS)) {
      return listedNames(text).some((name) => strays.includes(name));
    }
    const line = lineAt(ctx, current(ctx));
    const id = ctx.world.networks.find((n) => n.name === OLD_NETWORK)?.id;
    return (
      line !== undefined &&
      dockerCalls(line).some((words) => {
        const call = dockerCall(words);
        return (
          call?.group === 'network' &&
          call.sub === 'inspect' &&
          call.operands.some(
            (ref) =>
              ref === OLD_NETWORK || (id !== undefined && ref.length >= 4 && id.startsWith(ref)),
          )
        );
      })
    );
  },
  say: [],
};

/**
 * Nico's stray line (D223 round 2), on the user's next command or 15 s after the output that
 * showed the stray, whichever comes first: so he does not answer Lucía's doubt in the same breath.
 */
const afterStraySeen = nextCommandOr45s('m74-stray', (ctx) => fired(ctx, STRAY_SEEN), 15_000);
const strayLine: LumenReaction = {
  id: 'm74-stray-line',
  holds: afterStraySeen.done,
  say: [
    nico(
      'Ese `lumen-recos-1` es mi recos de prueba: borralo nomás 😅 Mientras siga enchufado, la red no se puede borrar.',
    ),
  ],
};

/** `docker network rm lumen_default` refused while it lists prod containers (from M7.4 on). */
const networkRmProd: LumenReaction = {
  id: 'network-rm-prod',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || !printed(e).includes(ACTIVE_ENDPOINTS)) return false;
    const line = lineAt(ctx, current(ctx));
    return (
      line !== undefined &&
      removesOldNetwork(line, ctx) &&
      listedNames(printed(e)).some((name) => isProd(byName(ctx.world, name)))
    );
  },
  say: [
    lucia(
      'Todavía tiene contenedores enchufados: fijate cuáles lista. Se borra cuando quede vacía.',
    ),
  ],
};

/** A plain `up -d --wait` failed on `migrations`, which ends and exits 0 (from M7.4 on). */
const waitedForMigrations: LumenReaction = {
  id: 'wait-migrations',
  when: (e) =>
    e.type === 'terminal.output' && printed(e).includes(`container ${MIGRATIONS} exited (0)`),
  say: [
    lucia(
      'Ese error es de `migrations`, que termina y sale: con `--wait` sin nombres pasa siempre. Lo demás quedó bien.',
    ),
  ],
};

/** `down` from the renamed monorepo ran and removed nothing: the stray is still there. */
const renamedDown: LumenReaction = {
  id: 'renamed-down',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
    const call = composeCall(e.argv);
    if (call?.sub !== 'down' || e.cwd === undefined) return false;
    const fs = serverView(ctx, 'prod')?.fs;
    if (!fs) return false;
    const target = composeTarget(call, {}, e.cwd, fs);
    return fromClone(target) && target.project !== PROJECT && straysOf(ctx.world).length > 0;
  },
  say: [
    nico(
      'Ah, mi carpeta ahora es `lumen-dev`, y el contenedor viejo dice `lumen`: para ese proyecto no existe. Sacalo por su nombre.',
    ),
  ],
};

/** Nico's test project, after the pull: its containers (and network) on prod-01. */
const devContainers = (world: DockerWorld): Container[] =>
  world.containers.filter((c) => projectOf(c) === DEV_PROJECT);

/** Nico's own test, from his folder (a breaker): his recos runs in `lumen-dev`, apart. */
const nicoTest: LumenReaction = {
  id: 'nico-test',
  holds: (ctx) => devContainers(ctx.world).some((c) => c.state.status === 'running'),
  say: [
    nico(
      'Ah, lo probaste 😅 Ves que desde ahí `api` no existe. Bajalo con `docker compose down` ahí mismo.',
    ),
  ],
};

/**
 * The act-wide reactions that start at M7.4's trigger (D214, D223): in M7.4 and the challenge,
 * in «Devs» like the rest of the talk; each once per act.
 */
const FROM_M74: LumenReaction[] = [networkRmProd, waitedForMigrations, renamedDown, nicoTest];

const M74_CLOSED = 'm74-closed';
const M74_WHY_NOW = 'm74-why-now';

/** How a Compose `--wait` ends without success (act4-41 to act4-43). */
const WAIT_FAILED = /exited \(\d+\)|is unhealthy|not healthy after/;

/**
 * An `up --wait` still holds the Terminal (it is a stream): the last command is a Compose `up`
 * with `--wait`, nothing was typed or interrupted since, and it has not printed how it failed.
 * The closing waits for it, so the `--wait` line goes first (D220's order).
 */
function waitPending(ctx: LumenCtx): boolean {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (!e) continue;
    if (e.type === 'shell.line' || e.type === 'terminal.interrupted') return false;
    if (e.type === 'terminal.output' && WAIT_FAILED.test(printed(e))) return false;
    if (e.type === 'command.executed') {
      const call = composeCall(e.argv);
      return call?.sub === 'up' && call.args.some((a) => a === '--wait');
    }
  }
  return false;
}

/** The failure states' lines (A–D, the named `up`): any of them makes the closing the trap's. */
const TRAP_FIRED = [
  M74_A,
  M74_NAMED,
  M74_D,
  ...START_FAILED.map((r) => r.id),
  M74_C,
  M74_C_SEEN,
  M74_UNRESOLVED,
];

const CLOSING_START = 'Listo 👌 Sin nombre en el archivo, la red era `<proyecto>_default`.';

/**
 * M7.4's closing (D223 round 2), when the validation holds: by path, after any other reaction of
 * the same command (it is the mission's last reaction), so it always ends the mission.
 */
const m74Closing: LumenReaction = {
  id: M74_CLOSED,
  holds: (ctx) => m74State(ctx) && !waitPending(ctx),
  say: (ctx) => [
    lucia(
      fired(ctx, M74_D)
        ? `${CLOSING_START} Recrear era lo correcto: para Compose, cambiar de red es recrear. Solo faltaba sacar antes lo que seguía enchufado.`
        : TRAP_FIRED.some((id) => fired(ctx, id))
          ? `${CLOSING_START} Tu \`up -d\` era lo lógico: esta versión de Compose intenta mudarlos sin recrearlos, y sale mal. Para Compose, cambiar de red es recrear.`
          : `${CLOSING_START} Para Compose, cambiar de red es recrear, como con el \`.env\`. Con un \`up -d\` común, esta versión intenta mudarlos sin recrear, y sale mal.`,
    ),
  ],
};

/** The closing's second message, 3 s later on both paths: why now and not at night. */
const m74WhyNow: LumenReaction = {
  id: M74_WHY_NOW,
  holds: (ctx) => fired(ctx, M74_CLOSED),
  for: 3_000,
  say: [
    lucia(
      'Recrear todo es un corte, la base incluida: suele ir de noche. Hoy la tienda ya se había caído a la mañana.',
    ),
  ],
};

/** Lucía's heads-up to Caro, in «Tickets», 3 s after her line (D220). */
const headsUp: LumenReaction = {
  id: 'm74-heads-up',
  holds: () => true,
  for: 3_000,
  say: [
    inTickets(lucia('Caro, en un rato la tienda se corta medio minuto: es a propósito.')),
    caro('¡Dale, gracias por avisar! 👍'),
  ],
};

/** After M7.4's closing (its two messages): the challenge on the next command or 45 s (D211). */
const afterM74 = nextCommandOr45s('m74', (ctx) => fired(ctx, M74_WHY_NOW));

/**
 * The wait, said (D239): the first `up` of the mission that stops or recreates prod's `lumen-db`.
 * Simplification: a command's output comes at once in the simulator, so the line follows the
 * command instead of arriving 4 s into it; it says the wait, not what happened.
 */
const dbTakesAWhile: LumenReaction = {
  id: 'm74-db-takes-a-while',
  when: (e, ctx) =>
    ((e.type === 'container.stopped' && e.name === DB) ||
      (e.type === 'container.recreated' && e.name === DB)) &&
    hostAt(ctx, ctx.events.length - 1) === 'prod',
  say: [lucia('La base tarda unos segundos en parar y volver. Caro ya está avisada.')],
};

const m74: LumenMission = {
  id: M74,
  title: 'La red de prod, con nombre',
  type: 'repair',
  // Lucía names the default network at the file's end (D211, D214).
  effects: ['compose.network-lumen'],
  // D223: one concrete doubt (who else is plugged in), not the recreation (the trap's lesson).
  trigger: [
    lucia(
      [
        'Ya que estamos, le puse nombre fijo a la red, al final del `compose.yaml`. Pasá prod a la red `lumen` y borrá `lumen_default`. Antes, fijate quién más está enchufado ahí.',
        '> networks:',
        '>   default:',
        '>     name: lumen',
      ].join('\n'),
    ),
  ],
  goal: 'Pasá todo prod a la red `lumen` y borrá `lumen_default`.',
  complete: afterM74.done,
  hints: [
    'Antes de tocar nada, mirá quién está enchufado a `lumen_default`. Y pensá: a un contenedor que ya existe, ¿le alcanza un `up` para cambiar de red, o hay que crearlo de nuevo?',
    '`docker network inspect lumen_default` te dice quién la usa, y lo de Nico sobra. Después, `up -d` con la opción que recrea aunque nada haya cambiado: está en el Manual, en «Qué hace `docker compose up -d`».',
    '`docker rm -f lumen-recos-1` y, desde `/srv/lumen`, `docker compose up -d --force-recreate`: recrea todos en `lumen`. Si algo queda `Created`, otro `docker compose up -d` lo arranca. Si `lumen_default` sigue ahí, `docker network rm lumen_default`.',
  ],
  reactions: [
    headsUp,
    // On one command, the state reaction first (D223's order): each fires on what it printed.
    removalFailed,
    namedUp,
    halfRecreated,
    ...START_FAILED,
    createdNotStarted,
    unresolved,
    noNamesSeen,
    noNamesHeld,
    temporaryName,
    notMoved,
    onlyOldLeft,
    straySeen,
    ...afterStraySeen.reactions,
    strayLine,
    ...FROM_M74,
    // The closing goes last, after any reaction of the same command (D220).
    m74Closing,
    m74WhyNow,
    dbTakesAWhile,
    ...afterM74.reactions,
  ],
  closing: [],
  manual: ['compose-network-name'],
};

// --- Challenge ------------------------------------------------------------------------------------

/** recos as part of prod: `lumen-recos` running with prod's labels. */
const recosInProd = (world: DockerWorld): boolean => {
  const recos = byName(world, 'lumen-recos');
  return recos?.state.status === 'running' && isProd(recos);
};

/** The API deployed with `7b3e5a0` and healthy. */
const v21Healthy = (world: DockerWorld): boolean =>
  deployedWith(world, V21) && byName(world, API)?.state.health === 'healthy';

/** A product page with recos's block, loaded after the current `lumen-api` was created. */
const sawRecommendations = (ctx: LumenCtx): boolean => {
  const from = lastApiCreation(ctx);
  return ctx.events.some(
    (e, i) => i > from && e.type === 'store.product' && e.status === 200 && e.recommendations,
  );
};

/**
 * The challenge's state (D215): nothing of Nico's folder in prod, all of prod on `lumen`, recos as
 * a prod service, the v2.1 healthy and its recommendations seen.
 */
const challengeState = (ctx: LumenCtx): boolean =>
  straysOf(ctx.world).length === 0 &&
  prodOnNetwork(ctx) &&
  recosInProd(ctx.world) &&
  v21Healthy(ctx.world) &&
  sawRecommendations(ctx);

/** A Compose `up` from prod's folder (or naming its project) whose arguments match. */
const prodUp = (e: LumenEvent, ctx: LumenCtx, match: (args: string[]) => boolean): boolean => {
  if (e.type !== 'command.executed' || e.cwd === undefined) return false;
  const call = composeCall(e.argv);
  if (call?.sub !== 'up' || !match(call.args)) return false;
  const fs = serverView(ctx, 'prod')?.fs;
  if (!fs) return false;
  const target = composeTarget(call, {}, e.cwd, fs);
  return target.project === PROJECT && (target.dir === PROD_DIR || target.byFlag);
};

const NO_RECREATE = 'no-recreate';

/** `up -d --no-recreate` (a breaker): recos created, the API on its old tag. */
const noRecreate: LumenReaction = {
  id: NO_RECREATE,
  when: (e, ctx) => prodUp(e, ctx, (args) => args.includes('--no-recreate')),
  say: [lucia('Con `--no-recreate`, la API sigue en la versión vieja: así no hay v2.1.')],
};

/**
 * recos without the API (D220): 60 s after `lumen-recos` exists the API is still deployed with
 * `d2f6b18`; not if the `--no-recreate` line already said it.
 */
const recosWithoutApi: LumenReaction = {
  id: 'recos-without-api',
  holds: (ctx) =>
    !fired(ctx, NO_RECREATE) &&
    byName(ctx.world, 'lumen-recos') !== undefined &&
    deployedWith(ctx.world, V2),
  for: 60_000,
  say: [lucia('recos ya está. ¿Y la API, en qué versión quedó?')],
};

/**
 * At the challenge's closing, if Nico's test is still up, he takes it down himself: the engine
 * removes `lumen-dev-recos-1` and `lumen-dev_default` (a world effect), so the act ends the same.
 */
const nicoCleansUp: LumenReaction = {
  id: 'nico-cleans-up',
  holds: (ctx) =>
    answered('ch7-caro')(ctx) &&
    answered('ch7-nico')(ctx) &&
    challengeState(ctx) &&
    (devContainers(ctx.world).length > 0 || networkExists(ctx.world, `${DEV_PROJECT}_default`)),
  effects: [REMOVE_LUMEN_DEV],
  say: [nico('El mío de prueba lo bajo yo 👍')],
};

const challenge: LumenMission = {
  id: CHALLENGE7,
  title: 'Recos, ahora sí',
  type: 'challenge',
  // Lucía's edits: recos in prod's compose.yaml, RECOS_URL by its name, the v2.1 tag in `.env`.
  effects: ['compose.recos-service', 'env.api-tag-7b3e5a0'],
  // Recall only (D215): one opening line, no rule and no steps.
  trigger: [
    lucia(
      '¡Ya llegué! 🙂 Sumé recos a nuestro `compose.yaml`, con la `RECOS_URL` que dijimos, y el `.env` dice `7b3e5a0`. Deployá la v2.1 vos, y fijate en la tienda que salgan las recomendaciones.',
    ),
  ],
  goal: 'Deployá la v2.1 con recos y fijate en la tienda que se vean las recomendaciones.',
  questions: [
    {
      id: 'ch7-caro',
      ask: [caro('Me dicen de Ventas que hoy salen las recomendaciones 🎉 ¿Ya se ven?')],
      // A task-question, sent on the deploy (D220): its disabled text says what to go and see.
      askWhen: (ctx) => v21Healthy(ctx.world),
      gate: sawRecommendations,
      // script gap: the script also gives this question a hint («Caro no pregunta cómo anda por
      // dentro…»); the engine has no per-question hints.
      disabledText: 'Vas a poder responder cuando hayas visto lo que ve un cliente.',
      // In Caro's terms (D211, as D209); the technical side is Lucía's, in «Devs».
      options: [
        {
          id: 'running',
          text: 'Sí: el servicio de recomendaciones está andando',
          reply: [
            caro('¿Y eso quiere decir que se ven? 😅'),
            // D243: a doubt, not the correct option's words; the question stays open.
            lucia('Que recos ande no dice qué ve un cliente. ¿Lo probaste como lo haría uno?'),
          ],
        },
        {
          id: 'seen',
          text: 'Sí: entré a un producto y aparecen abajo',
          correct: true,
          reply: [caro('¡Les aviso! 🙌')],
        },
        {
          id: 'reaches',
          text: 'Sí: la tienda ya encuentra al sistema de recomendaciones',
          reply: [
            caro('🤔 ¿Eso es que sí?'),
            lucia('Que la API llegue a recos es la mitad. ¿Dónde las vería un cliente?'),
          ],
        },
      ],
    },
    {
      // Sent once Caro's question is answered: one question at a time (D215); options at once.
      id: 'ch7-nico',
      ask: [
        nico(
          'Una duda antes de volver a probar: si levanto mi compose de prueba ahora, con `name: lumen-dev` y `API_URL: http://api:3000`, ¿le habla a la API de prod?',
        ),
      ],
      options: [
        {
          id: 'everywhere',
          text: 'Sí: `api` es un nombre de servicio, y Docker lo resuelve en todo el server',
          reply: [
            // D243: each wrong reply leaves one doubt; the question stays open.
            lucia(
              '¿Docker resuelve nombres en todo el server, o adentro de cada red? ¿En qué red va a quedar tu recos?',
            ),
          ],
        },
        {
          id: 'own-network',
          text: 'No: queda en la red `lumen-dev_default`, y ahí `api` no existe',
          correct: true,
          reply: [
            nico('Ah, claro: en mi proyecto no hay ninguna `api` 😅'),
            lucia(
              'Eso. Tu archivo no nombra red, así que Compose le crea `lumen-dev_default`. A la nuestra entraría solo si declarara una red llamada `lumen`.',
            ),
          ],
        },
        {
          id: 'joins',
          text: 'Sí: la red `lumen` ya existe y se engancha a esa',
          reply: [
            lucia(
              'Que una red exista no engancha a nadie. ¿Qué red le arma Compose a un proyecto cuyo archivo no nombra ninguna?',
            ),
          ],
        },
        {
          id: 'one-project',
          text: 'No: Compose no deja levantar dos proyectos en el mismo server',
          reply: [
            lucia(
              'Podés levantar todos los proyectos que quieras en un server. Entonces, ¿qué los separa?',
            ),
          ],
        },
      ],
    },
  ],
  complete: challengeState,
  hints: [
    'Es un deploy como el del runbook, solo que ahora recos es un servicio más de prod. Y la prueba es la de un cliente.',
    'Desde `/srv/lumen`, el deploy de siempre: recos entra porque la API lo necesita. Después, entrá a un producto en el Browser.',
    '`docker compose up -d --wait api worker` desde `/srv/lumen` crea `lumen-recos` y recrea la API y el worker en `7b3e5a0`. Entrá a un producto: abajo salen las recomendaciones. Para Caro: «Sí: entré a un producto y aparecen abajo». Para Nico: «No: queda en la red `lumen-dev_default`, y ahí `api` no existe».',
  ],
  reactions: [noRecreate, recosWithoutApi, ...FROM_M74, nicoCleansUp],
  // From the trigger on Lucía is back and stops guarded commands (D211; guard 2 stays Nico's).
  guards: LUCIA_GUARDS,
  closing: [
    lucia('Ahora sí 👌 v2.1 con recomendaciones, prod en su red, y cada proyecto en lo suyo.'),
  ],
};

// --- Act close: the Wiki's rule 3 (W12) -----------------------------------------------------------

const wikiClose: LumenMission = {
  id: WIKI7,
  title: 'La wiki',
  type: 'answer',
  trigger: [],
  goal: 'Elegí qué dejar escrito en la wiki para que no vuelva a pasar.',
  questions: [
    {
      id: 'w12-rule',
      ask: [
        lucia(
          'Para la wiki: la regla 3 la elegís vos. ¿Qué dejamos escrito para que no vuelva a pasar?',
        ),
      ],
      options: [
        {
          id: 'remove-orphans',
          text: 'Usar siempre `--remove-orphans` en los deploys',
          reply: [
            lucia(
              'Con dos carpetas mezcladas, eso borra lo ajeno sin preguntar: hoy habría borrado el recos de Nico, o nuestra base.',
            ),
          ],
        },
        {
          id: 'network',
          text: 'Con la red con nombre fijo ya alcanza',
          reply: [
            lucia(
              'Ayuda, pero no alcanza: sin `name:`, otra carpeta `lumen` sigue siendo nuestro proyecto, y para ella nuestros contenedores son sus «huérfanos».',
            ),
          ],
        },
        {
          id: 'name-no-down',
          text: 'Un `name:` distinto en cada `compose.yaml`, y deployar sin `down`',
          correct: true,
          effects: W12_EFFECTS,
          reply: [lucia('Eso va. El `name:` ya lo pusimos; la regla 3 dice lo del `down`.')],
        },
        {
          id: 'nobody',
          text: 'Que nadie levante nada desde `/srv/build`',
          reply: [
            lucia(
              'Eso depende de que todos se acuerden siempre. Mejor que no dependa de la memoria.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [],
  guards: LUCIA_GUARDS,
  closing: [],
};

// --- The act ---------------------------------------------------------------------------------------

export const act7: Act<DockerWorld, LumenEvent> = {
  id: 'act7',
  title: 'Acto 7 — El deploy que tiró prod',
  initialState: act7World,
  transition: [],
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'La tienda está caída y Lucía no está. Primero la levantás; después averiguás por qué un deploy que terminó sin errores la dejó así, y qué más anda raro en prod.',
    topics: [
      'down y up: qué baja y qué vuelve',
      'Redes y nombres entre contenedores',
      'Proyectos de Compose',
      'Cambiar la red de un proyecto',
    ],
    commands: [
      'docker compose ps',
      'docker network inspect',
      'docker network rm',
      'docker compose ls',
      'docker inspect',
    ],
  },
  intro: 'El lunes',
  premise:
    'Lunes. Un deploy dejó la tienda caída, y Lucía no está. Primero, que vuelva; después, entender cómo un proyecto ajeno terminó metido en el de prod.',
  // Only when the act is entered from the catalog (D246; script, "Entering an act directly").
  recap: [
    lucia(
      '¡Hola! Soy Lucía, tech lead de Plataforma. La semana pasada: la v2 de la API en prod, un rollback, y el primer backup de la base.',
    ),
    lucia(
      'Hoy sale la v2.1, con recomendaciones: recos, un servicio nuevo de Nico, del equipo de la API.',
    ),
    lucia('Caro es de Soporte: si la tienda se cae, ella se entera primero.'),
  ],
  assumes:
    'Este acto asume que ya sabés moverte por `prod-01`, usar `docker ps`, `logs`, `exec`, `inspect` y `docker run`, que los cambios se aplican con `docker compose up -d` desde `/srv/lumen`, que la API se deploya con `API_TAG` en el `.env` y `docker compose up -d --wait api worker`, y se vuelve atrás con `API_TAG=<commit>` adelante del comando (y después en el `.env`). Que los datos de la base viven en el volumen `lumen_dbdata`, que `down` no borra volúmenes y `down -v` sí, y que cada contenedor tiene su propio `localhost`.',
  // Every entry up to Act 6 is available from the start of Act 7.
  manual: MANUAL.filter((e) => e.act <= 6).map((e) => e.id),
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
  ],
  mapReveal: ['act7'],
  reactions: [
    dockerOnNotebook,
    sshFromProd,
    literalPassword,
    volumeInUse,
    editsFiles,
    storeBack,
    storeDown,
    productsFailingFor,
    productsFailingSeen,
    networkInUse,
    composeV1,
    exportedApiTag,
    workerElsewhere,
  ],
  guards: GUARDS,
  // M7.1–M7.4 and the challenge are talks with Caro and Nico: they happen in the team's channel
  // (the challenge too: Uri's playtest, 2026-12-15, Lucía's corrections went to her private chat).
  missions: [teamMission(m71), teamMission(m72), teamMission(m73), teamMission(m74)],
  challenge: teamMission(challenge),
  epilogue: wikiClose,
  closing: [
    lucia(
      'Una mala noticia: cuando bajó todo, redis tenía 4 mails de compra en cola. El redis nuevo arrancó con un volumen vacío, y esos 4 quedaron en el viejo 😕 Caro ya les escribió. El volumen viejo lo limpiamos otro día.',
    ),
    inTeam(lucia('Buen trabajo hoy. Y Nico invita las medialunas 🥐')),
    inTeam(nico('Merecido 😅')),
  ],
  estimatedMinutes: 25,
};
