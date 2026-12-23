/**
 * Act 7 — "El deploy que tiró prod". Source of truth: chapters/docker/script.md, section 10:
 * "Act 7 conventions (engine)" (guards 1–11, act-wide reactions), the "Executable detail" of
 * M7.1–M7.4, the challenge and the act close (W12).
 *
 * Two servers, as in Act 6 (see `servers.ts`): the conditions read prod-01 unless they say
 * otherwise. Lucía is remote until the challenge; Nico is on site and speaks every guard (D157)
 * until the challenge's trigger, when Lucía is back and speaks them (but guard 2, D211).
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
  asMap,
  networkStatusOf,
  normalizeProjectName,
  parseYaml,
  type Container,
  type DockerWorld,
  type YamlMap,
} from '../../../simulators/docker';
import { normalizePath, simulatorMessage, type VirtualFS } from '../../../simulators/shell';
import { LUMEN } from '../../../companies/lumen';
import {
  TEAM,
  caro,
  inTeam,
  inTickets,
  lucia,
  nico,
  teamMission,
  type LumenEvent,
} from '../events';
import { MANUAL } from '../manual';
import { nestLine } from '../apps/format';
import { COMPOSE_PATH, ENV_PATH, PUSH_RENAME, REMOVE_LUMEN_DEV, readFile } from '../world/effects';
import { CLONE } from '../world/clone';
import { act7World } from '../world/act7';
import { W12_EFFECTS } from '../wiki';
import { composeCalls } from './act2';
import {
  ALREADY_EDITED,
  STOPPED as LUCIA_STOPPED,
  brokenFile,
  composeError,
  composeNow,
  composeValue,
  emptyVariable,
  envFileTag,
  envValue,
  fileServices,
  isSave,
  lastSave,
  opensInEditor,
  pathsOf,
  planOf,
  resolvedImage,
  resolvedServices,
  savedNotApplied,
  wrongLevel,
  wrongService,
} from './edits';
import { touchesStore } from './act3';
import { lastApiCreation } from './act5';
import {
  dumpIntoSeed,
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
import { API, DB, MIGRATIONS, WEB, WORKER, envOf, missionStart, type LumenCtx } from './incident';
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
import { hostAt, ordersCountAt, serverView, serversOf, targetHost, terminalCwd } from './servers';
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

/** Lines quoted in a message, each as it is on screen. */
const quoted = (lines: string[]): string => lines.map((l) => `> ${l}`).join('\n');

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

/**
 * prod's six services, each with its container's usual name. Fixed, not read from the file: a file
 * the user broke or changed must not make "prod on its network" hold (recos has its own check).
 */
const PROD_SERVICES = ['web', 'api', 'worker', 'migrations', 'redis', 'db'].map((service) => ({
  service,
  name: `${PROJECT}-${service}`,
}));

/** `compose.yaml` read as YAML alone (Compose may refuse it): {} when not even that. */
function yamlNow(ctx: LumenCtx): YamlMap {
  try {
    return asMap(parseYaml(composeNow(ctx) ?? ''));
  } catch {
    return {};
  }
}

/** The name the file gives the default network, if any (undefined too when Compose refuses it). */
const networkInFile = (ctx: LumenCtx): string | undefined => {
  const name = composeValue(ctx, ['networks', 'default', 'name']);
  return name === undefined || name === null ? undefined : String(name);
};
const namesNetwork = (ctx: LumenCtx): boolean => networkInFile(ctx) === NEW_NETWORK;
/** …and it is neither prod's new network nor the one it had. */
const otherNetwork = (ctx: LumenCtx): string | undefined => {
  const name = networkInFile(ctx);
  return name === NEW_NETWORK || name === OLD_NETWORK ? undefined : name;
};
const otherNetworkText = (name: string): string =>
  `El archivo le pone \`${name}\` a la red. La nuestra se va a llamar \`lumen\`.`;

/** `/srv/lumen/compose.yaml` declares a `recos` service. */
const declaresRecos = (ctx: LumenCtx): boolean =>
  fileServices(composeNow(ctx))?.recos !== undefined;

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
    PROD_SERVICES.filter((s) => s.service !== 'migrations').every((s) =>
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
 * then `COMPOSE_PROJECT_NAME` (in front of the command, exported or in the folder's `.env`), then the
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
  const name = /^name:\s*["']?([^"'\s#]+)["']?\s*(#.*)?$/m.exec(yaml)?.[1];
  const base = dir?.slice(dir.lastIndexOf('/') + 1) ?? '';
  return { ...(dir ? { dir } : {}), project: name ?? normalizeProjectName(base), byFlag: false };
}

/** Each Compose call of a line, with its target (following any `cd` earlier in the line). */
export function composeTargets(
  line: string,
  ctx: LumenCtx,
): { call: ComposeCall; target: ComposeTarget }[] {
  const host = targetHost(line, ctx) ?? 'prod';
  const view = serverView(ctx, host);
  const fs = view?.fs ?? { root: emptyRoot };
  // Exported in the session, if the Terminal is on that server.
  const terminal = serversOf(ctx.world)?.terminal;
  const exported = terminal?.host === host ? terminal.env?.COMPOSE_PROJECT_NAME : undefined;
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
    const vars: Record<string, string> = exported ? { COMPOSE_PROJECT_NAME: exported } : {};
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
  /** Lucía's words where Nico's say «mi recos». */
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

const isHelp = (call: ComposeCall): boolean =>
  call.args.includes('--help') || call.args.includes('-h');

/** Every `up` of a line from `/srv/lumen` (project `lumen`). */
const upsFromProd = (line: string, ctx: LumenCtx): ComposeCall[] =>
  composeTargets(line, ctx).flatMap(({ call, target }) =>
    call.sub === 'up' && !isHelp(call) && target.dir === PROD_DIR && target.project === PROJECT
      ? [call]
      : [],
  );

/**
 * The `up` includes the file's `recos` service: every service, or the ones it names with their
 * dependencies. It would adopt Nico's stray (same project and service) and recreate it.
 */
function upTakesRecos(line: string, ctx: LumenCtx): boolean {
  if (!declaresRecos(ctx)) return false;
  const services = resolvedServices(ctx);
  return upsFromProd(line, ctx).some((call) => {
    if (call.services.length === 0) return true;
    const plan = new Set(call.services);
    // A set grows while it is walked: the dependencies of the dependencies too.
    for (const name of plan) {
      services.find((s) => s.name === name)?.dependsOn.forEach((d) => plan.add(d));
    }
    return plan.has('recos');
  });
}

/** prod was left stopped or without names by an early move (M7.4's states). */
const leftHalfMoved = ({ world }: LumenCtx): boolean =>
  networkExists(world, NEW_NETWORK) &&
  (!prodContainers(world).some((c) => c.state.status === 'running') ||
    withoutNames(world).length > 0);

const EVIDENCE_TEXT = '¡Esperá! Ese contenedor es la pista de lo que pasó: primero entendamos.';

/**
 * 6. The evidence (until M7.3's question): stop, kill or rm of the stray, plain or with Compose, or
 * an `up` from `/srv/lumen` that would adopt it (v0.19).
 */
const theEvidence = (v: Voice): LumenGuard => ({
  id: 'the-evidence',
  matches: (line, ctx) =>
    !answered('m73-why')(ctx) &&
    ((straysOf(ctx.world).length > 0 && upTakesRecos(line, ctx)) ||
      composeTargets(line, ctx).some(
        ({ call, target }) =>
          target.project === PROJECT &&
          (fromClone(target)
            ? ['rm', 'stop', 'down', 'kill'].includes(call.sub)
            : ['rm', 'stop', 'kill'].includes(call.sub) && call.services.includes('recos')),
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
  say: [v.says(EVIDENCE_TEXT)],
  saying: (_line, ctx) => [
    v.says(
      leftHalfMoved(ctx)
        ? `${EVIDENCE_TEXT} Para levantar prod no hace falta borrarlo.`
        : EVIDENCE_TEXT,
    ),
  ],
  notice: v.notice,
});

const CHANGES_PROJECT = ['up', 'create', 'run', 'start', 'stop', 'restart', 'rm', 'kill'];

/** 9. Another project name (v0.19): the file's, `-p`'s or `COMPOSE_PROJECT_NAME`'s. */
const otherProject = (v: Voice): LumenGuard => ({
  id: 'other-project',
  matches: (line, ctx) =>
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        target.dir === PROD_DIR &&
        target.project !== PROJECT &&
        CHANGES_PROJECT.includes(call.sub) &&
        !isHelp(call),
    ) && composeError(ctx) === undefined,
  say: [v.says('Con otro nombre, Compose arma otro proyecto. El nuestro es `lumen`.')],
  notice: v.notice,
});

/** 10. Another network name (v0.19): the move has one known destination. */
const otherNetworkName = (v: Voice): LumenGuard => ({
  id: 'other-network',
  matches: (line, ctx) => otherNetwork(ctx) !== undefined && upsFromProd(line, ctx).length > 0,
  say: [],
  saying: (_line, ctx) => [v.says(otherNetworkText(otherNetwork(ctx) ?? ''))],
  notice: v.notice,
});

/** The `API_TAG` set for the line's `up`: in front of it, or exported in the session. */
const tagOverride = (line: string, ctx: LumenCtx): string | undefined =>
  composeRuns(line).find((r) => r.call.sub === 'up')?.prefix ?? exportedTag(ctx);

/** The line's `up` would put the API on a tag other than `d2f6b18`. */
const leavesV2 = (line: string, ctx: LumenCtx): boolean =>
  upsFromProd(line, ctx).length > 0 &&
  interpolated(tagOverride(line, ctx) ?? envFileTag(ctx)) !== V2 &&
  planOf(line, ctx).some(
    (s) => s.project === PROJECT && s.service === 'api' && s.action !== 'remove',
  );

/**
 * 11. The v2.1 before its turn (v0.19): from M7.1's closing to the challenge's trigger; from M7.3's
 * question on, also an `up` that would bring recos in.
 */
const beforeItsTurn = (v: Voice): LumenGuard => ({
  id: 'before-its-turn',
  matches: (line, ctx) =>
    fired(ctx, M71_CLOSED) &&
    ctx.mission !== CHALLENGE7 &&
    ctx.mission !== WIKI7 &&
    (leavesV2(line, ctx) || (answered('m73-why')(ctx) && upTakesRecos(line, ctx))),
  say: [],
  saying: (line, ctx) => [
    v.says(
      leavesV2(line, ctx)
        ? `Todavía no: Lucía quiere \`d2f6b18\` hasta que recos esté en el compose de prod. ${
            tagOverride(line, ctx) === undefined
              ? '¿Qué dice el `.env`?'
              : '¿Qué versión le estás pasando?'
          }`
        : 'recos entra con la v2.1, cuando la red esté lista. Sacalo del archivo por ahora.',
    ),
  ],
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
  say: [],
  // Before his push (v0.19: after the user's save), there is nothing to pull yet.
  saying: (_line, ctx) => [
    nico(
      `¡Pará! Mi carpeta todavía es el proyecto \`lumen\`, como prod: ese comando le pega a prod. ${
        nicoPushed(ctx)
          ? 'Primero el `git pull`, que ya le puse nombre propio.'
          : 'Ya le pongo nombre propio y te aviso.'
      }`,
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
  voiced(
    v,
    overwritesProjectFile,
    'overwrites-project-file',
    '¡Epa! Eso pisa el archivo entero. Para cambiar una línea, `nano`.',
  ),
  otherProject(v),
  otherNetworkName(v),
  beforeItsTurn(v),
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
      c.config.networks.some(
        (n) =>
          n.name === network && (n.aliases.includes(url.hostname) || c.ipAddress === url.hostname),
      ) &&
      port === 4000 &&
      c.behavior === 'recos',
  );
}

/**
 * MySQL's clean stop (section 10, M7.4: "about 10 s"): the `up` that stops `lumen-db` started about
 * that long before the database stopped (its dependents stop at once, before it).
 */
const DB_CLEAN_STOP = 10_000;
/** Lucía's heads-up to Caro in M7.4 (D220). */
const HEADS_UP = 'm74-heads-up';
/** The cut Lucía announced to Caro (D211, D214): 60 s from the start of the `up` that stops the db. */
const CUT_WINDOW = 60_000;

/**
 * Within 60 s of an `up` that stopped `lumen-db` (D223: the rename plan stops it; `--force-recreate`
 * recreates it), from Lucía's heads-up on: Caro's store-down and product-page reactions wait,
 * because Lucía told her about the cut.
 */
function inCut(ctx: LumenCtx): boolean {
  if (!fired(ctx, HEADS_UP)) return false;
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
  say: [caro(PRODUCT_LINE)],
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
  say: [caro(PRODUCT_LINE)],
};

/**
 * The store not up for 30 s (Act 2's), once it was back in M7.1, where Caro opens it: the web or the API not
 * running, or the web cut from the API (its catalog answers 502, D211). Not during the cut Lucía
 * announced (D223: on the trap path it lasts longer, and then she writes, after Lucía's M7.4 line).
 */
const storeDown: LumenReaction = {
  id: 'store-down',
  once: 'mission',
  holds: (ctx) =>
    (ctx.mission !== M71 || fired(ctx, STORE_BACK)) && !storeUp(ctx.world) && !inCut(ctx),
  for: 30_000,
  say: [caro('¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬')],
};

/** `docker network rm lumen_default` before M7.4: Docker lists its endpoints and refuses. */
const networkInUse: LumenReaction = {
  id: 'network-in-use',
  when: (e, ctx) =>
    !fromM74(ctx) &&
    e.type === 'terminal.output' &&
    printed(e).includes(ACTIVE_ENDPOINTS) &&
    // Not an `up` that moves prod early: it prints the same error (state A).
    removesOldNetwork(lineAt(ctx, current(ctx)) ?? '', ctx),
  say: [
    lucia(
      'Por suerte no te deja: tiene contenedores enchufados, la base incluida. Y la red no tiene la culpa.',
    ),
  ],
};

/** Compose could not pull an image of ours that does not exist (`API_TAG`, or recos's). */
const noSuchImage: LumenReaction = {
  id: 'no-such-image',
  once: 'mission',
  when: (e, ctx) =>
    e.type === 'terminal.output' &&
    /pull access denied for lumen-/.test(printed(e)) &&
    prodUpIn(lineAt(ctx, current(ctx)) ?? '', ctx) !== undefined,
  say: [lucia('¿Existe esa imagen? Fijate en `docker images`.')],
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
    return exported !== undefined && interpolated(exported) !== interpolated(envFileTag(ctx));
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

/** A Compose `up` from prod's folder (or naming its project) whose arguments match. */
const prodUp = (e: LumenEvent, ctx: LumenCtx, match: (args: string[]) => boolean): boolean => {
  if (e.type !== 'command.executed' || e.cwd === undefined) return false;
  const call = composeCall(e.argv);
  if (call?.sub !== 'up' || isHelp(call) || !match(call.args)) return false;
  const fs = serverView(ctx, 'prod')?.fs;
  if (!fs) return false;
  const target = composeTarget(call, {}, e.cwd, fs);
  return target.project === PROJECT && (target.dir === PROD_DIR || target.byFlag);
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

/** The question's evidence: the web seen missing, or its creation by Compose. */
const sawWebGone = (ctx: LumenCtx): boolean =>
  ctx.events.some(
    (e, i) =>
      listedWithoutWeb(ctx, i) ||
      (e.type === 'container.created' && e.name === WEB && hostAt(ctx, i) === 'prod'),
  );

/** The orders' evidence: the database's volume on prod-01 (a listing, an inspect, a count). */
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

const WEB_ANSWERED = answered('m71-web');
const caroSawProducts = (ctx: LumenCtx): boolean =>
  fired(ctx, `${M71}:${PRODUCTS_FAILING}`) || fired(ctx, `${M71}:${PRODUCTS_SEEN}`);
/** The rollback is done and written: deployed with `d2f6b18`, and `.env` says so. */
const rolledBackInFile = (ctx: LumenCtx): boolean =>
  deployedWith(ctx.world, V2) && envFileTag(ctx) === V2;

const M71_ASK = 'm71-rollback-ask';
const M71_OVERRIDE = 'm71-override';
const M71_ORDERS = 'm71-orders-ask';
const M71_ORDERS_READ = 'm71-orders-read';
const M71_NOTHING_LOST = 'm71-nothing-lost';

/** The rollback, its ask and variants, then the orders (script: "The rollback's ask"). */
const m71Steps: LumenReaction[] = [
  {
    // Deployed with an override and `.env` still on the v2.1, before or after the ask.
    id: M71_OVERRIDE,
    holds: (ctx) =>
      storeUp(ctx.world) &&
      WEB_ANSWERED(ctx) &&
      deployedWith(ctx.world, V2) &&
      envFileTag(ctx) !== V2,
    say: [lucia('Anda 👌 Pero si mañana alguien hace `up -d`, ¿qué levanta? Que quede escrito.')],
  },
  {
    // After the question and Caro's product line: one thing at a time (Uri's playtest). Rolled
    // back already, Caro's line may never come.
    id: M71_ASK,
    holds: (ctx) =>
      !fired(ctx, M71_OVERRIDE) &&
      storeUp(ctx.world) &&
      WEB_ANSWERED(ctx) &&
      (rolledBackInFile(ctx) || caroSawProducts(ctx)),
    say: (ctx) => [
      lucia(
        envFileTag(ctx) === V2
          ? ALREADY_EDITED
          : 'Volvé la API a `d2f6b18`, la que andaba, y que quede escrito.',
      ),
    ],
  },
  {
    id: 'm71-products-back',
    holds: (ctx) => caroSawProducts(ctx) && deployedWith(ctx.world, V2),
    say: [caro('¡Ahora sí se ven los productos! 🙏')],
  },
  {
    // 4 s after Caro's thanks, or after the file says it too.
    id: M71_ORDERS,
    holds: (ctx) =>
      (fired(ctx, M71_ASK) || fired(ctx, M71_OVERRIDE)) &&
      storeUp(ctx.world) &&
      rolledBackInFile(ctx),
    for: 4_000,
    say: [caro('Me pregunta Ventas si con todo esto se perdió algún pedido 😟')],
  },
  { id: M71_ORDERS_READ, holds: (ctx) => fired(ctx, M71_ORDERS), for: 4_000, say: [] },
  {
    id: 'm71-volume-ask',
    holds: (ctx) => fired(ctx, M71_ORDERS_READ) && !sawDbVolume(ctx),
    say: [lucia('Fijate si el volumen de la base es el de siempre.')],
  },
  {
    id: M71_NOTHING_LOST,
    holds: (ctx) => fired(ctx, M71_ORDERS_READ) && sawDbVolume(ctx),
    say: [
      inTickets(lucia('No se perdió ningún pedido, Caro: se guardan aparte.')),
      caro('¡Uf! Les aviso 🙏'),
    ],
  },
];

/** `docker start` or `restart` of the missing web: Docker does not find it. */
const restartedWeb: LumenReaction = {
  id: 'restarted-web',
  when: (e) => e.type === 'terminal.output' && printed(e).includes(`No such container: ${WEB}`),
  say: [lucia('No hay nada que reiniciar: no existe. Compose sabe crearlo.')],
};

/** `.env` was just saved with an `API_TAG` that means the v1. */
const savedV1 = (e: LumenEvent, ctx: LumenCtx): boolean =>
  isSave(e, ENV_PATH, 'prod') && [undefined, 'latest', '4f2a91c'].includes(envFileTag(ctx));

/** The reactions to the user's edit of `API_TAG` (v0.19). */
const m71Edits: LumenReaction[] = [
  {
    id: 'm71-tag-empty',
    when: (e, ctx) => savedV1(e, ctx) && envFileTag(ctx) === undefined,
    say: [lucia('Sin esa línea usa `latest`, que hoy es la v1: ni siquiera es la que andaba.')],
  },
  {
    id: 'm71-tag-v1',
    when: (e, ctx) => savedV1(e, ctx) && envFileTag(ctx) !== undefined,
    say: [lucia('Esa es la v1: ni siquiera es la que andaba.')],
  },
  {
    id: 'm71-same-version',
    when: (e, ctx) =>
      prodUp(e, ctx, () => true) &&
      e.type === 'command.executed' &&
      e.exitCode === 0 &&
      fired(ctx, M71_ASK) &&
      envFileTag(ctx) === V21 &&
      !deployedWith(ctx.world, V2) &&
      exportedTag(ctx) === undefined &&
      !composeRuns(lineOf(ctx, current(ctx))?.line ?? '').some((r) => r.prefix !== undefined),
    say: [lucia('Dice `Running` en todo: no cambió nada. ¿Qué versión pide el `.env`?')],
  },
  savedNotApplied({
    id: 'm71-saved-not-applied',
    ready: (ctx) => envFileTag(ctx) === V2,
    applied: (ctx) => deployedWith(ctx.world, V2),
    path: ENV_PATH,
  }),
];

/** A mission after another one's closing opens on the next command or 10 s after it (D238). */
const NEXT_OR = 10_000;

/** Hints by stage: each ladder starts over when the stage changes (a shorter one has fewer). */
const staged = (
  stage: (ctx: LumenCtx) => number,
  ladders: readonly (readonly string[])[],
): Pick<LumenMission, 'hints' | 'hintStage'> => ({
  hintStage: (ctx) => String(stage(ctx)),
  hints: [0, 1, 2].map((level) => (ctx: LumenCtx) => ladders[stage(ctx)]?.[level] ?? ''),
});

/** M7.1's closing, then M7.2 on the next command or 10 s (D238). */
const closeM71 = closingThenWait(
  'm71',
  (ctx) =>
    WEB_ANSWERED(ctx) &&
    fired(ctx, M71_NOTHING_LOST) &&
    storeUp(ctx.world) &&
    rolledBackInFile(ctx),
  (ctx) => [
    lucia(
      `Bien ahí 👏 Tienda arriba, la v2 de nuevo y nada perdido: \`down\` borró los contenedores, no los volúmenes.${
        byName(ctx.world, MIGRATIONS)
          ? ''
          : ' (Y `migrations` lo crea el próximo `up -d`, no corre apuro.)'
      }`,
    ),
  ],
  NEXT_OR,
);
const M71_CLOSED = 'm71-closed';

const m71: LumenMission = {
  id: M71,
  title: 'La tienda no carga',
  type: 'repair',
  trigger: (ctx) => [
    caro('¡La tienda no carga! 😱 Me escriben clientes desde hace un rato.'),
    lucia(
      `${wrote(ctx, LUCIA) ? '' : '¡Buenas! '}Estoy afuera un rato, con el celu nomás 😩 Nico deployó la v2.1 hace un ratito. ¿Podés mirar? Primero que vuelva la tienda; después vemos por qué.`,
    ),
    nico(
      'Fui yo 🙈 Hice el deploy de la wiki, pero antes un `down`, para que arranque limpio: el viernes Compose me había tirado un warning de contenedores «huérfanos». Y terminó sin errores, mirá:',
    ),
    // script gap: the TTY final frame of the network line (C7-01 captured it plain): `!`, as
    // Compose v5 marks a warning.
    nico(
      quoted([
        ' ✔ Container lumen-db         Removed',
        ' ✔ Container lumen-redis      Removed',
        ' ! Network lumen_default      Resource is still in use',
        'WARN[0000] Found orphan containers (lumen-recos-1) for this project. If you removed or renamed this service in your compose file, you can run this command with the --remove-orphans flag to clean it up.',
        ' ✔ Container lumen-api        Healthy',
        ' ✔ Container lumen-worker     Healthy',
      ]),
    ),
  ],
  goal: 'Que vuelva la tienda, con la versión que andaba, y fijate si se perdió algún pedido.',
  questions: [
    {
      id: 'm71-web',
      ask: [lucia('Volvió 😮‍💨 ¿Por qué se había ido la web, si el deploy ni la nombra?')],
      askWhen: (ctx) => storeUp(ctx.world),
      gate: sawWebGone,
      disabledText: 'Vas a poder responder cuando hayas visto qué pasó con `lumen-web`.',
      options: [
        {
          id: 'down-removed',
          text: 'La borró el `down`',
          correct: true,
          reply: [
            lucia(
              'Eso: `down` borra todos los contenedores, y `up -d --wait api worker` crea solo esos dos y lo que necesitan, `db` y `redis`. La web no la necesita nadie. Para deployar, nunca hace falta `down`.',
            ),
          ],
        },
        {
          id: 'v21-died',
          text: 'Se cayó con la v2.1',
          reply: [
            lucia(
              'Si se hubiera caído, estaría `Exited` en `docker ps -a`. No existía: alguien la borró.',
            ),
          ],
        },
        {
          id: 'wait-stopped',
          text: 'La frenó el `--wait`',
          reply: [
            lucia('`--wait` no frena nada, espera. Y a la web ni la miró: no estaba en la lista.'),
          ],
        },
        {
          id: 'policy',
          text: 'Falló su reinicio',
          reply: [
            lucia(
              'La política de reinicio levanta un contenedor que se cae. A uno que no existe, no.',
            ),
          ],
        },
      ],
    },
  ],
  complete: closeM71.complete,
  ...staged(
    (ctx) =>
      fired(ctx, M71_ORDERS) || (WEB_ANSWERED(ctx) && rolledBackInFile(ctx))
        ? 2
        : storeUp(ctx.world) && WEB_ANSWERED(ctx)
          ? 1
          : 0,
    [
      [
        'Antes de buscar culpables: ¿qué contenedores tendría que haber, y cuáles hay? Lo que falta, Compose lo sabe crear.',
        '`docker ps -a` en prod-01: falta `lumen-web`. Desde `/srv/lumen`, `docker compose up -d` crea lo que falte.',
        'El `down` de Nico borró los seis contenedores, y `up -d --wait api worker` creó solo la API, el worker y lo que necesitan (`db`, `redis`). `docker compose up -d` crea la web. Respuesta: «La borró el `down`».',
      ],
      [
        'La versión sale de `API_TAG`. Para que quede escrita, pensá qué archivo lee el que haga `up -d` mañana.',
        '`docker compose config --images` te muestra qué versión armaría Compose. Se cambia con `nano .env`, desde `/srv/lumen`.',
        'En el `.env`, `API_TAG=d2f6b18`: guardá con Ctrl+O y salí con Ctrl+X. Después, `docker compose up -d --wait api worker`.',
      ],
      [
        'Los contenedores de la base se crearon hoy. ¿Y el lugar donde guarda los datos?',
        '`docker volume inspect lumen_dbdata`: mirá cuándo se creó.',
        'El volumen `lumen_dbdata` es el de marzo: `down` sin `-v` no borra volúmenes, así que los pedidos siguen ahí.',
      ],
    ],
  ),
  reactions: [restartedWeb, ...m71Edits, ...m71Steps, ...closeM71.reactions],
  closing: [],
  manual: ['compose-down-vs-up'],
  mapReveal: ['act7-missing'],
};

// --- M7.2 -----------------------------------------------------------------------------------------

/**
 * Nico's copy of the v2.1 logs (D122's pattern: those containers are gone), without colors: a
 * product page that failed some seconds before the rollback created the API that runs now.
 */
function nicoQuote(ctx: LumenCtx): string {
  const created = byName(ctx.world, API)?.created ?? ctx.world.now;
  const t = Math.floor((created - 20_000) / 1_000) * 1_000;
  return quoted(
    [
      nestLine(t, 'RecosClient', RECOS_REFUSED, 'ERROR'),
      nestLine(t + 3_000, 'RecosClient', RECOS_REFUSED, 'ERROR'),
      nestLine(t + 3_000, 'HTTP', 'GET /products/1042 500 4ms'),
    ].map(plain),
  );
}

/**
 * The user saw what `RECOS_URL` says on prod-01 (printenv, inspect, config, grep, cat, or the file
 * open in the editor), whatever it says now: they may have changed it already.
 */
const sawRecosUrl = (ctx: LumenCtx): boolean =>
  ctx.events.some((e, i) => {
    if (e.type === 'shell.line') {
      return (
        e.place === 'server' &&
        hostAt(ctx, i) === 'prod' &&
        opensInEditor(e.line, e.cwd, COMPOSE_PATH)
      );
    }
    const s = prodScreen(ctx, i);
    return (
      s !== undefined &&
      (/RECOS_URL[=:]\s*"?[^\s",]+/.test(s.text) ||
        (s.line.includes('RECOS') && /:\/\//.test(s.text)))
    );
  });

const strayNames = (ctx: LumenCtx): string[] =>
  [...straysOf(ctx.world), ...straysOf(ctx.initial)].map((c) => c.name);

/** The lookup at `index` was a request's, and nobody answered it. */
function refusedAt(ctx: LumenCtx, index: number, to: string | undefined): boolean {
  if (!/\b(curl|wget)\b/.test(lineOf(ctx, index)?.line ?? '')) return false;
  for (let i = index + 1; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (!e || e.type === 'shell.line' || e.type === 'terminal.output') break;
    if (e.type === 'http.request' && e.to === to) return false;
  }
  return true;
}

/**
 * What came of looking `recos` up on prod-01 from a container on its network, other than the stray:
 * resolved (and answered, if it was a request), or refused (the port).
 */
function recosLookups(ctx: LumenCtx): { resolved: boolean; refused: boolean } {
  const strays = strayNames(ctx);
  const out = { resolved: false, refused: false };
  ctx.events.forEach((e, i) => {
    if (e.type !== 'dns.lookup' || !e.ok || e.name !== 'recos' || e.network === 'bridge') return;
    if (hostAt(ctx, i) !== 'prod' || strays.includes(e.from)) return;
    if (refusedAt(ctx, i, e.to)) out.refused = true;
    else out.resolved = true;
  });
  return out;
}
const recosResolved = (ctx: LumenCtx): boolean => recosLookups(ctx).resolved;

/**
 * Prod already moved to `lumen` (the network block written early) and recos did not: `recos` failed
 * to resolve from a prod container, which is the state step then.
 */
const recosOnOldNetwork = (ctx: LumenCtx): boolean => {
  const api = byName(ctx.world, API);
  return (
    api !== undefined &&
    networkOf(ctx.world, api) === NEW_NETWORK &&
    straysOf(ctx.world).length > 0 &&
    ctx.missionEvents.some(
      (e) =>
        e.type === 'dns.lookup' && !e.ok && e.name === 'recos' && isProd(byName(ctx.world, e.from)),
    )
  );
};

const urlOf = (value: unknown): URL | undefined => {
  try {
    return new URL(String(value ?? ''));
  } catch {
    return undefined;
  }
};
/** recos by name, the service's or the container's, on its port. */
const byRecosName = (value: unknown): boolean => {
  const url = urlOf(value);
  return (
    url !== undefined && ['recos', 'lumen-recos'].includes(url.hostname) && url.port === '4000'
  );
};
const serviceInFile = (ctx: LumenCtx, name: string) =>
  resolvedServices(ctx).find((s) => s.name === name);
/** `RECOS_URL` of a service in the file. */
const recosUrlIn = (service: { config: YamlMap } | undefined) =>
  asMap(service?.config.environment).RECOS_URL;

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

const M72_LINE3 = 'm72-line3';
const M72_LINE4 = 'm72-line4';
/** 4 s after Nico's line 2, or the user already ran something after it. */
const M72_AFTER_NICO = 'm72-after-nico';
const m72Read = (ctx: LumenCtx): boolean =>
  fired(ctx, M72_AFTER_NICO) || ctx.missionEvents.some((e) => e.type === 'shell.line');

const m72Steps: LumenReaction[] = [
  { id: M72_AFTER_NICO, holds: () => true, for: 4_000, say: [] },
  {
    // Skipped if `recos` already resolved (or the network says why it does not).
    id: M72_LINE3,
    holds: (ctx) =>
      m72Read(ctx) &&
      sawRecosUrl(ctx) &&
      !recosResolved(ctx) &&
      !recosOnOldNetwork(ctx) &&
      !fired(ctx, M72_LINE4),
    say: [
      lucia(
        'Para la API, `localhost` es ella misma. ¿Y por el nombre `recos` llega? Pedile `/health` desde su contenedor.',
      ),
    ],
  },
  {
    id: 'm72-name-first',
    holds: (ctx) => m72Read(ctx) && recosResolved(ctx) && !sawRecosUrl(ctx),
    say: [lucia('Por el nombre llega. ¿Y qué dice `RECOS_URL`?')],
  },
  {
    // On the state step.
    id: M72_LINE4,
    holds: (ctx) =>
      m72Read(ctx) && ((recosResolved(ctx) && sawRecosUrl(ctx)) || recosOnOldNetwork(ctx)),
    say: (ctx) => [
      lucia(
        recosResolved(ctx)
          ? `Ese es el nombre que tiene que decir \`RECOS_URL\`: el \`localhost\` lo copié del ejemplo de Nico 🙈 ${
              byRecosName(recosUrlIn(serviceInFile(ctx, 'api')))
                ? ALREADY_EDITED
                : 'La cambiamos con el deploy.'
            }`
          : 'No resuelve: la API ya está en `lumen` y recos quedó en `lumen_default`. En la misma red, `RECOS_URL` tiene que decir `recos`.',
      ),
      nico('Y en mi notebook recos corre al lado, sin Docker 😅'),
    ],
  },
  {
    // A request to `recos` that nobody answered: no port, or another one.
    id: 'm72-port',
    holds: (ctx) => {
      const { resolved, refused } = recosLookups(ctx);
      return refused && !resolved;
    },
    say: [lucia('El nombre lo encontró; ahí no atiende nadie. ¿En qué puerto escucha recos?')],
  },
  {
    id: 'm72-other-way',
    when: (e, ctx) =>
      e.type === 'dns.lookup' &&
      e.ok &&
      strayNames(ctx).includes(e.from) &&
      prodNames.includes(e.name) &&
      !recosResolved(ctx),
    say: [lucia('De recos para acá, llega. ¿Y de la API a recos?')],
  },
  {
    id: 'm72-container-name',
    when: (e, ctx) =>
      e.type === 'dns.lookup' &&
      e.ok &&
      e.network !== 'bridge' &&
      strayNames(ctx).includes(e.name) &&
      !strayNames(ctx).includes(e.from) &&
      !recosResolved(ctx),
    say: [lucia('Ese es el nombre del contenedor. ¿Y por el del servicio, `recos`?')],
  },
];

/** M7.3 on the next command after line 4 or 10 s (D238). */
const afterM72 = nextCommandOr45s('m72', (ctx) => fired(ctx, M72_LINE4), NEXT_OR);

const m72: LumenMission = {
  id: M72,
  title: '¿Dónde está recos?',
  type: 'verify',
  trigger: (ctx) => [
    lucia('Ahora sí: veamos por qué la v2.1 rompía los productos.'),
    nico(
      'Recos está andando desde el viernes, lo levanté yo. La API lo busca donde dice `RECOS_URL`. Antes de que volvieras a la v2, copié esto de sus logs:',
    ),
    nico(nicoQuote(ctx)),
  ],
  goal: 'Encontrá por qué la v2.1 no llegaba a recos, y con qué nombre sí llega.',
  complete: afterM72.done,
  ...staged(
    (ctx) => (sawRecosUrl(ctx) ? 1 : 0),
    [
      [
        'La API busca recos en la dirección que le da `RECOS_URL`. Es una variable: ¿dónde se ve qué valor le llegó al contenedor?',
        '`docker exec lumen-api printenv RECOS_URL`. Después pensá a dónde apunta esa dirección para alguien que vive adentro de un contenedor.',
        '`RECOS_URL` dice `http://localhost:4000`: adentro de la API, `localhost` es la API, y ahí no escucha nadie en el 4000 (`ECONNREFUSED 127.0.0.1:4000`).',
      ],
      [
        'La duda es si, adentro del contenedor de la API, el nombre `recos` resuelve. La forma más directa de saberlo: pedirle algo por ese nombre, como hace la API.',
        '`docker exec lumen-api curl -s http://recos:4000/health`. O solo el nombre, sin pedirle nada: `docker exec lumen-api getent hosts recos`.',
        '`docker exec lumen-api curl -s http://recos:4000/health` contesta `{"status":"ok"}`: desde la API, `recos` existe aunque no esté en nuestro archivo.',
      ],
    ],
  ),
  reactions: [fromBridge, ...m72Steps, ...afterM72.reactions],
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

/** `/srv/lumen/compose.yaml` fixes the project's name: `name: lumen` at the root. */
const namesProject = (ctx: LumenCtx): boolean => composeValue(ctx, ['name']) === PROJECT;

const M73_ASK = 'm73-ask';
const M73_PUSH = 'm73-push';
const M73_PUSH_WAITED = 'm73-push-waited';
/** Nico pushed his file's own name (`5f0d9e3`). */
const nicoPushed = (ctx: LumenCtx): boolean => fired(ctx, M73_PUSH) || fired(ctx, M73_PUSH_WAITED);
const NICO_PUSH: Pick<LumenReaction, 'say' | 'effects'> = {
  effects: [PUSH_RENAME],
  say: [
    nico(
      '😳 Entonces el «huérfano» del viernes era nuestra API, y el de hoy, mi recos. Listo, subí el mío con `name: lumen-dev`.',
    ),
  ],
};

/** M7.3's `name:` hangs from a service, or right under `services:`. */
const misplacedName = (ctx: LumenCtx): boolean => {
  const doc = yamlNow(ctx);
  const services = asMap(doc.services);
  return (
    doc.name === undefined &&
    (services.name !== undefined ||
      Object.values(services).some((s) => asMap(s).name !== undefined))
  );
};

const m73Steps: LumenReaction[] = [
  {
    // The Manual entry comes with the ask: it says where the name goes.
    id: M73_ASK,
    holds: answered('m73-why'),
    for: 4_000,
    unlocks: ['compose-project-name'],
    say: (ctx) => [
      lucia(
        namesProject(ctx)
          ? 'Veo que ya le fijaste el nombre 👌 Nico, ¿hacés lo mismo con el tuyo?'
          : 'Que no dependa de la carpeta: fijale el nombre `lumen` al proyecto, en nuestro `compose.yaml`. Nico, ¿hacés lo mismo con el tuyo?',
      ),
    ],
  },
  {
    // Nico's push: 4 s after the correct save, or 60 s after the ask (then, a natural example).
    id: M73_PUSH,
    holds: (ctx) => fired(ctx, M73_ASK) && namesProject(ctx) && !nicoPushed(ctx),
    for: 4_000,
    ...NICO_PUSH,
  },
  {
    id: M73_PUSH_WAITED,
    holds: (ctx) => fired(ctx, M73_ASK) && !nicoPushed(ctx),
    for: 60_000,
    ...NICO_PUSH,
  },
  {
    id: 'm73-other-name',
    when: (e, ctx) => {
      const name = isSave(e, COMPOSE_PATH, 'prod') ? composeValue(ctx, ['name']) : undefined;
      return name !== undefined && name !== null && name !== PROJECT;
    },
    say: [lucia('Con otro nombre, Compose arma otro proyecto. El nuestro es `lumen`.')],
  },
  {
    id: 'm73-name-in-env',
    when: (e, ctx) =>
      isSave(e, ENV_PATH, 'prod') &&
      envValue(ctx, 'COMPOSE_PROJECT_NAME') === PROJECT &&
      !namesProject(ctx),
    say: [
      lucia(
        'Eso también lo fija, pero escondido en el `.env`. ¿Y en el `compose.yaml`, a la vista de todos?',
      ),
    ],
  },
  wrongLevel('m73-wrong-level', misplacedName),
];

/** The closing, 4 s after the later of the save and Nico's line; it says the wait (D239). */
const M73_CLOSED = 'm73-closed';
const m73Closing: LumenReaction = {
  id: M73_CLOSED,
  holds: (ctx) => namesProject(ctx) && nicoPushed(ctx),
  for: 4_000,
  say: [
    lucia(
      'Listo el nombre. No hay nada que aplicar: es el mismo que salía de la carpeta. Ya te paso lo que sigue.',
    ),
  ],
};

/** After Lucía's wait line: M7.4 on the next command or 20 s (D239; it was 45 s). */
const afterM73 = nextCommandOr45s('m73', (ctx) => fired(ctx, M73_CLOSED), 20_000);

const m73: LumenMission = {
  id: M73,
  title: '¿Quién enchufó recos a prod?',
  type: 'answer',
  // Lucía's reaction to M7.2's state step, pointing to the evidence (D208, D213).
  trigger: (ctx) => [
    lucia(
      `${recosResolved(ctx) ? 'Resuelve 🤔, y en nuestro compose no está.' : '¿Y por qué estaba en nuestra red?'} Mirá las labels de recos: de qué proyecto y de qué carpeta dice ser.`,
    ),
  ],
  goal: 'Averiguá por qué recos quedó metido en el proyecto de prod, y que no vuelva a pasar.',
  questions: [
    {
      id: 'm73-why',
      ask: [lucia('¿Por qué quedó recos en nuestro proyecto?')],
      // Sent on its evidence, so it has no disabled text (D213).
      gate: sawWhereFrom,
      askWhenOpen: true,
      options: [
        {
          id: 'same-folder',
          text: 'Las dos carpetas se llaman igual',
          correct: true,
          reply: [
            lucia(
              'Eso: sin `name:`, el proyecto sale de la carpeta, y las dos se llaman `lumen`. Mismo proyecto, misma red, y cada lado ve al otro como «huérfano».',
            ),
          ],
        },
        {
          id: 'connect',
          text: 'Nico lo conectó a mano a la red',
          reply: [nico('Ni sabía que se podía 😅'), lucia('Mirá sus labels: lo creó Compose.')],
        },
        {
          id: 'same-network',
          text: 'Docker los junta en una sola red',
          reply: [
            lucia(
              'Los de `docker run` van a `bridge`, y los de cada proyecto, a la suya. Mirá de qué proyecto dice ser.',
            ),
          ],
        },
        {
          id: 'api-image',
          text: 'Comparten la imagen de la API',
          reply: [lucia('Usa la suya, `lumen-recos:dev`. Mirá de qué carpeta dice que viene.')],
        },
      ],
    },
  ],
  ...staged(
    (ctx) => (answered('m73-why')(ctx) ? 1 : 0),
    [
      [
        'Las labels de un contenedor dicen de qué proyecto es y desde qué carpeta se levantó, como viste el primer día con la API. Compará las de `lumen-recos-1` con las de `lumen-api`: ¿qué tienen igual y qué distinto?',
        '`docker inspect lumen-recos-1` y buscá las labels `com.docker.compose.project` y `com.docker.compose.project.working_dir`. O `docker compose ps` desde `/srv/lumen`: fijate qué servicio aparece que nuestro archivo no tiene.',
        '`lumen-recos-1` tiene la label `com.docker.compose.project=lumen`, pero su carpeta es `/srv/build/lumen`. Sin `name:`, Compose usa el nombre de la carpeta, y las dos se llaman `lumen`: mismo proyecto, misma red. Respuesta: «Las dos carpetas se llaman igual».',
      ],
      [
        'El nombre es del proyecto entero, no de un servicio: va suelto en el archivo, al mismo nivel que `services:`.',
        '`nano compose.yaml`, desde `/srv/lumen`: agregá una primera línea, sin espacios adelante. La clave está en el Manual, en «El nombre del proyecto».',
        'La primera línea del archivo: `name: lumen`. Guardá con Ctrl+O y salí con Ctrl+X.',
      ],
    ],
  ),
  complete: afterM73.done,
  closing: [],
  reactions: [inspectedImage, ...m73Steps, m73Closing, ...afterM73.reactions],
  mapReveal: ['act7-project'],
};

// --- M7.4 -----------------------------------------------------------------------------------------

/** M7.4's validation (D223): prod on its network, `lumen_default` gone, and the file says it. */
const m74State = (ctx: LumenCtx): boolean =>
  prodOnNetwork(ctx) && !networkExists(ctx.world, OLD_NETWORK) && namesNetwork(ctx);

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
      call.sub === 'up' &&
      !isHelp(call) &&
      target.project === PROJECT &&
      (target.dir === PROD_DIR || target.byFlag),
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
 * The commands of the act that printed the network-mode error so far (each command once, a
 * stream's output included), and whether the output at hand is the first of its command to.
 */
function modeErrors(ctx: LumenCtx): { count: number; now: boolean } {
  const commands = new Set<number>();
  let command = 0;
  let now = false;
  for (let i = 0; i < ctx.events.length; i++) {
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

/** The last start of the act exited 0, and an `up` already created `lumen` (the move began). */
function lastStartOk(ctx: LumenCtx): boolean {
  if (!networkExists(ctx.world, NEW_NETWORK)) return false;
  for (let i = ctx.events.length - 1; i >= 0; i--) {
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
      `Dice que arrancó, pero la tienda no trae productos 🤔 ${question}${fromM74(ctx) ? ' Probalo como con recos.' : ''}`,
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
const prodNames: string[] = PROD_SERVICES.flatMap(({ service, name }) => [service, name]);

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
  if (e.type === 'dns.lookup') {
    return !e.ok && isProd(byName(ctx.world, e.from)) && prodNames.includes(e.name)
      ? e.name
      : undefined;
  }
  if (e.type !== 'terminal.output') return undefined;
  const line = lineAt(ctx, current(ctx));
  if (!line) return undefined;
  const text = printed(e);
  if (prodLogs(ctx, line)) {
    const name = /getaddrinfo ENOTFOUND ([\w.-]+)/.exec(text)?.[1];
    return name && prodNames.includes(name) ? name : undefined;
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
    networkExists(ctx.world, NEW_NETWORK) &&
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
  holds: (ctx) => networkExists(ctx.world, NEW_NETWORK) && temporaryOnly(ctx.world).length > 0,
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
  for (const { service, name } of PROD_SERVICES) {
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
  // Not after line 2's «Prod ya está en `lumen`», which says the same.
  holds: (ctx) =>
    !fired(ctx, M74_LINE2_MOVED) &&
    prodOnNetwork(ctx) &&
    networkExists(ctx.world, OLD_NETWORK) &&
    noRmSinceUp(ctx),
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

/** After M7.4's closing (its two messages): the challenge on the next command or 45 s (D211). */
const afterM74 = nextCommandOr45s('m74', (ctx) => fired(ctx, M74_WHY_NOW));

/**
 * The wait, said (D239): the first `up` with the network block that stops or recreates prod's `lumen-db`.
 * Simplification: a command's output comes at once in the simulator, so the line follows the
 * command instead of arriving 4 s into it; it says the wait, not what happened.
 */
const dbTakesAWhile: LumenReaction = {
  id: 'm74-db-takes-a-while',
  when: (e, ctx) =>
    namesNetwork(ctx) &&
    ((e.type === 'container.stopped' && e.name === DB) ||
      (e.type === 'container.recreated' && e.name === DB)) &&
    hostAt(ctx, ctx.events.length - 1) === 'prod',
  say: (ctx) => [
    lucia(
      `La base tarda unos segundos en parar y volver.${fired(ctx, HEADS_UP) ? ' Caro ya está avisada.' : ''}`,
    ),
  ],
};

/**
 * M7.4's reactions to the move, armed from the act's start (v0.19): the user may write the network
 * block before it is asked for. In «Devs»; on one command, the state reaction first (D223's order):
 * each fires on what it printed.
 */
const MOVE: LumenReaction[] = [
  dbTakesAWhile,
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
];

const M74_LINE2 = 'm74-line2';
const M74_LINE2_UP = 'm74-line2-on-up';
const M74_LINE2_MOVED = 'm74-line2-moved';
const line2Said = (ctx: LumenCtx): boolean =>
  [M74_LINE2, M74_LINE2_UP, M74_LINE2_MOVED].some((id) => fired(ctx, id));
const M74_LINE2_TEXT =
  'Pasá prod a la red `lumen` y borrá `lumen_default`. Antes, fijate quién más está enchufado ahí.';

/** Line 2, the ask to apply: 4 s after the save that names the network, or at once on an `up`. */
const m74Lines: LumenReaction[] = [
  {
    id: M74_LINE2_UP,
    when: (e, ctx) =>
      e.type === 'shell.line' &&
      !line2Said(ctx) &&
      namesNetwork(ctx) &&
      prodUpIn(e.line, ctx) !== undefined,
    say: [lucia(M74_LINE2_TEXT)],
  },
  {
    id: M74_LINE2,
    holds: (ctx) => !line2Said(ctx) && namesNetwork(ctx) && !prodOnNetwork(ctx),
    for: 4_000,
    since: (ctx) => lastSave(ctx),
    say: [lucia(M74_LINE2_TEXT)],
  },
  {
    // The block was written and applied in an earlier mission.
    id: M74_LINE2_MOVED,
    holds: (ctx) =>
      !line2Said(ctx) &&
      namesNetwork(ctx) &&
      prodOnNetwork(ctx) &&
      networkExists(ctx.world, OLD_NETWORK),
    for: 4_000,
    say: [
      lucia(
        'Prod ya está en `lumen` 👌 Falta borrar `lumen_default`: fijate quién sigue enchufado ahí.',
      ),
    ],
  },
  {
    // In «Tickets», 3 s after line 2 (D220): nothing is cut until the file has the block.
    id: HEADS_UP,
    holds: (ctx) => line2Said(ctx) && !fired(ctx, M74_LINE2_MOVED) && !prodOnNetwork(ctx),
    for: 3_000,
    say: [
      inTickets(lucia('Caro, en un rato la tienda se corta medio minuto: es a propósito.')),
      caro('¡Dale, gracias por avisar! 👍'),
    ],
  },
];

/** The `networks:` block hangs from something else, or its `name:` is not under `default:`. */
const misplacedNetwork = (ctx: LumenCtx): boolean => {
  const doc = yamlNow(ctx);
  return (
    asMap(asMap(doc.networks).default).name === undefined &&
    (pathsOf(doc, 'networks').some((p) => p.length > 1) ||
      asMap(doc.networks).name !== undefined ||
      doc.default !== undefined)
  );
};

/** The reactions to the user's network block (v0.19). */
const m74Edits: LumenReaction[] = [
  wrongLevel('m74-wrong-level', misplacedNetwork),
  {
    id: 'm74-other-network',
    when: (e, ctx) => isSave(e, COMPOSE_PATH, 'prod') && otherNetwork(ctx) !== undefined,
    say: (ctx) => [lucia(otherNetworkText(otherNetwork(ctx) ?? ''))],
  },
  {
    id: 'm74-no-block',
    when: (e, ctx) =>
      prodUp(e, ctx, () => true) &&
      !namesNetwork(ctx) &&
      otherNetwork(ctx) === undefined &&
      composeError(ctx) === undefined,
    say: [lucia('¿Ya está el bloque en el archivo?')],
  },
];

const m74: LumenMission = {
  id: M74,
  title: 'La red de prod, con nombre',
  type: 'repair',
  // The user writes the block (D252); line 2 follows once the file has it.
  trigger: (ctx) => [
    lucia(
      namesNetwork(ctx)
        ? `Ahora la red, con nombre fijo. ${ALREADY_EDITED}`
        : `Ahora la red, con nombre fijo. Agregá esto al final del \`compose.yaml\`, al mismo nivel que \`services:\`.\n${quoted(['networks:', '  default:', '    name: lumen'])}`,
    ),
  ],
  goal: 'Ponele nombre a la red en el `compose.yaml`, pasá todo prod a `lumen` y borrá `lumen_default`.',
  complete: afterM74.done,
  ...staged(
    (ctx) => (namesNetwork(ctx) ? 1 : 0),
    [
      [
        'La red es del proyecto entero, no de un servicio ni de un volumen: el bloque va suelto, sin colgar de nadie.',
        '`nano compose.yaml`, debajo de la última línea del archivo. `networks:` va contra el margen, igual que `services:` y `volumes:`.',
        'Al final del archivo: `networks:` sin espacios adelante, `default:` con dos y `name: lumen` con cuatro. Si `docker compose config` no se queja, quedó.',
      ],
      [
        'Antes de tocar nada, mirá quién está enchufado a `lumen_default`. Y pensá: a un contenedor que ya existe, ¿le alcanza un `up` para cambiar de red, o hay que crearlo de nuevo?',
        '`docker network inspect lumen_default` te dice quién la usa, y lo de Nico sobra. Después, `up -d` con la opción que recrea aunque nada haya cambiado: está en el Manual, en «Qué hace `docker compose up -d`».',
        '`docker rm -f lumen-recos-1` y, desde `/srv/lumen`, `docker compose up -d --force-recreate`: recrea todos en `lumen`. Si algo queda `Created`, otro `docker compose up -d` lo arranca. Si `lumen_default` sigue ahí, `docker network rm lumen_default`.',
      ],
    ],
  ),
  // The state reactions (A–D and the rest) are act-wide (`MOVE`), before these.
  reactions: [
    ...m74Edits,
    ...m74Lines,
    onlyOldLeft,
    straySeen,
    ...afterStraySeen.reactions,
    strayLine,
    ...FROM_M74,
    // The closing goes last, after any reaction of the same command (D220).
    m74Closing,
    m74WhyNow,
    ...afterM74.reactions,
  ],
  closing: [],
  manual: ['compose-network-name'],
};

// --- Challenge ------------------------------------------------------------------------------------

const RECOS = 'lumen-recos';
const RECOS_IMAGE = `lumen-recos:${V21}`;

/** prod's containers of service `recos` (Nico's stray is not one). */
const prodRecos = (world: DockerWorld): Container[] =>
  prodContainers(world).filter((c) => serviceOf(c) === 'recos');
const recosRunning = (world: DockerWorld): boolean =>
  prodRecos(world).some((c) => c.state.status === 'running');

/** recos as part of prod: `lumen-recos` running with prod's labels, on today's image. */
const recosInProd = (world: DockerWorld): boolean =>
  prodRecos(world).some(
    (c) => c.name === RECOS && c.state.status === 'running' && c.image === RECOS_IMAGE,
  );

/** The API deployed with `7b3e5a0` and healthy. */
const v21Healthy = (world: DockerWorld): boolean =>
  deployedWith(world, V21) && byName(world, API)?.state.health === 'healthy';

/** The `RECOS_URL` the running API got. */
const apiRecosUrl = (world: DockerWorld): string => envOf(world, API, 'RECOS_URL');

/** A product page loaded since the current `lumen-api` was created (with recos's block). */
const sawProduct = (ctx: LumenCtx, recommendations: boolean): boolean => {
  const from = lastApiCreation(ctx);
  return ctx.events.some(
    (e, i) =>
      i > from &&
      e.type === 'store.product' &&
      (!recommendations || (e.status === 200 && e.recommendations)),
  );
};

/**
 * The challenge's state (D215, v0.19): nothing of Nico's folder in prod, all of prod on `lumen`,
 * recos as a prod service on today's image, the v2.1 deployed, healthy, written in `.env` and
 * reaching recos by name, and its recommendations seen.
 */
const challengeState = (ctx: LumenCtx): boolean =>
  straysOf(ctx.world).length === 0 &&
  prodOnNetwork(ctx) &&
  recosInProd(ctx.world) &&
  v21Healthy(ctx.world) &&
  envFileTag(ctx) === V21 &&
  byRecosName(apiRecosUrl(ctx.world)) &&
  sawProduct(ctx, true);

const NO_RECREATE = 'no-recreate';

/** `up -d --no-recreate` (a breaker): recos created, the API on its old tag. */
const noRecreate: LumenReaction = {
  id: NO_RECREATE,
  when: (e, ctx) =>
    prodUp(e, ctx, (args) => args.includes('--no-recreate')) && !deployedWith(ctx.world, V21),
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
    byName(ctx.world, RECOS) !== undefined &&
    deployedWith(ctx.world, V2),
  for: 60_000,
  say: [lucia('recos ya está. ¿Y la API, en qué versión quedó?')],
};

const apiNeedsRecos = (ctx: LumenCtx): boolean =>
  serviceInFile(ctx, 'api')?.dependsOn.includes('recos') ?? false;

/** The block landed under `volumes:`, `networks:`, the root or another service. */
const misplacedRecos = (ctx: LumenCtx): boolean => {
  const doc = yamlNow(ctx);
  return (
    asMap(doc.services).recos === undefined &&
    pathsOf(doc, 'recos').some((p) => !p.includes('depends_on'))
  );
};

/** A service other than `api` that got the API's edit, while `api` lacks it. */
const recosEditElsewhere = (ctx: LumenCtx): string | undefined => {
  const others = resolvedServices(ctx).filter((s) => s.name !== 'api');
  return (
    (byRecosName(recosUrlIn(serviceInFile(ctx, 'api')))
      ? undefined
      : others.find((s) => recosUrlIn(s) !== undefined)) ??
    (apiNeedsRecos(ctx) ? undefined : others.find((s) => s.dependsOn.includes('recos')))
  )?.name;
};

const isIp = (host: string | undefined): boolean => /^\d+(\.\d+){3}$/.test(host ?? '');

/**
 * What the deploy left wrong, one at a time: a state's line waits while an earlier one of the list
 * still holds (script: "the first that applies").
 */
const DEPLOYED_WRONG: {
  id: string;
  holds: (ctx: LumenCtx) => boolean;
  for?: number;
  text: string;
}[] = [
  {
    // Nobody named recos and the file does not say the API needs it (or has no block).
    id: 'ch7-no-recos',
    holds: ({ world }) => deployedWith(world, V21) && prodRecos(world).length === 0,
    for: 10_000,
    text: '¿Compose sabe que la API necesita a recos?',
  },
  {
    id: 'ch7-localhost',
    holds: ({ world }) =>
      deployedWith(world, V21) &&
      recosRunning(world) &&
      ['localhost', '127.0.0.1'].includes(urlOf(apiRecosUrl(world))?.hostname ?? ''),
    for: 10_000,
    text: '¿Quién es `localhost` para la API?',
  },
  {
    id: 'ch7-by-ip',
    holds: ({ world }) =>
      deployedWith(world, V21) &&
      recosRunning(world) &&
      isIp(urlOf(apiRecosUrl(world))?.hostname) &&
      !productsFailing(world),
    for: 10_000,
    text: 'Anda… hasta que recos se recree y le toque otra IP. ¿Y por el nombre?',
  },
  {
    id: 'ch7-other-url',
    holds: ({ world }) => deployedWith(world, V21) && recosRunning(world) && productsFailing(world),
    for: 10_000,
    text: 'Los productos fallan. ¿A qué dirección fue la API? Está en su log.',
  },
  {
    id: 'ch7-test-image',
    holds: ({ world }) => prodRecos(world).some((c) => c.image === RECOS_DEV),
    text: 'Esa es la de prueba de Nico. ¿Qué commit sale hoy?',
  },
  {
    id: 'ch7-container-name',
    holds: ({ world }) =>
      prodRecos(world).some((c) => c.name === 'lumen-recos-1' && c.state.status === 'running'),
    text: 'Quedó como `lumen-recos-1`, no como `lumen-recos`. ¿Qué línea del bloque de Nico falta?',
  },
  {
    id: 'ch7-override',
    holds: (ctx) => deployedWith(ctx.world, V21) && envFileTag(ctx) !== V21,
    text: 'Anda 👌 Pero si mañana alguien hace `up -d`, ¿qué levanta?',
  },
];

/** The reactions to the challenge's four edits (v0.19). */
const ch7Edits: LumenReaction[] = [
  wrongLevel('ch7-wrong-level', misplacedRecos),
  wrongService('ch7-wrong-service', recosEditElsewhere),
  {
    id: 'ch7-tag-v1',
    when: savedV1,
    say: [lucia('Así sale la v1. ¿Qué commit sale hoy?')],
  },
  ...DEPLOYED_WRONG.map((step, i): LumenReaction => ({
    id: step.id,
    holds: (ctx) => step.holds(ctx) && !DEPLOYED_WRONG.slice(0, i).some((s) => s.holds(ctx)),
    ...(step.for !== undefined ? { for: step.for } : {}),
    say: [lucia(step.text)],
  })),
  savedNotApplied({
    id: 'ch7-saved-not-applied',
    // The four values, or all but `depends_on`.
    ready: (ctx) =>
      envFileTag(ctx) === V21 &&
      byRecosName(recosUrlIn(serviceInFile(ctx, 'api'))) &&
      resolvedImage(ctx, 'recos') === RECOS_IMAGE,
    applied: (ctx) => recosInProd(ctx.world) && deployedWith(ctx.world, V21),
    from: 0,
  }),
  {
    id: 'ch7-nobody-looked',
    holds: (ctx) =>
      v21Healthy(ctx.world) &&
      recosRunning(ctx.world) &&
      !productsFailing(ctx.world) &&
      !sawProduct(ctx, false),
    for: 60_000,
    say: [lucia('La v2.1 ya corre. ¿Y en la tienda, se ven?')],
  },
];

const CH7_SEEN = 'ch7-caro-sees';
const CH7_SEEN_READ = 'ch7-caro-read';
/** Caro sees them (v0.19: she asks nothing), and 4 s later Nico may ask. */
const theStoreShowsIt: LumenReaction[] = [
  { id: CH7_SEEN, holds: (ctx) => sawProduct(ctx, true), say: [caro('¡Ya se ven! 🎉')] },
  { id: CH7_SEEN_READ, holds: (ctx) => fired(ctx, CH7_SEEN), for: 4_000, say: [] },
];

/**
 * At the challenge's closing, if Nico's test is still up, he takes it down himself: the engine
 * removes `lumen-dev-recos-1` and `lumen-dev_default` (a world effect), so the act ends the same.
 */
const nicoCleansUp: LumenReaction = {
  id: 'nico-cleans-up',
  holds: (ctx) =>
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
  // Recall only (D215): the task and what to check; Nico brings his service's block (D256).
  trigger: (ctx) => [
    lucia(
      '¡Ya llegué! 🙂 Hoy sale la v2.1, `7b3e5a0`, con recos adentro de prod. Nico, ¿nos pasás tu servicio?',
    ),
    nico(
      `Lo armé para el de ustedes, con la imagen de mi prueba 👇\n${quoted([
        '  recos:',
        '    image: lumen-recos:dev',
        '    container_name: lumen-recos',
        '    environment:',
        '      API_URL: http://api:3000',
        '    restart: unless-stopped',
      ])}`,
    ),
    lucia(
      declaresRecos(ctx)
        ? 'Veo que ya lo sumaste 👌 Deployá la v2.1 y fijate en la tienda que salgan las recomendaciones.'
        : 'Sumalo a nuestro compose como un servicio más de prod, deployá la v2.1 y fijate en la tienda que salgan las recomendaciones.',
    ),
  ],
  goal: 'Sumá recos al `compose.yaml` de prod, deployá la v2.1 y fijate en la tienda que se vean las recomendaciones.',
  questions: [
    {
      // Once the rest of the validation is met, 4 s after Caro's line at the earliest (D215).
      id: 'ch7-nico',
      ask: [
        nico(
          'Una duda: si levanto mi compose de prueba ahora, con `name: lumen-dev`, ¿le habla a la API de prod?',
        ),
      ],
      askWhen: (ctx) => fired(ctx, CH7_SEEN_READ) && challengeState(ctx),
      options: [
        {
          id: 'own-network',
          text: 'No, `api` no existe en su red',
          correct: true,
          reply: [
            nico('Ah, claro: en mi proyecto no hay ninguna `api` 😅'),
            lucia(
              'Eso. Tu archivo no nombra red, así que Compose le crea `lumen-dev_default`. A la nuestra entraría solo si declarara una red llamada `lumen`.',
            ),
          ],
        },
        {
          id: 'everywhere',
          text: 'Sí, `api` vale en todo el server',
          reply: [
            // D243: each wrong reply leaves one doubt; the question stays open.
            lucia(
              '¿Docker resuelve nombres en todo el server, o adentro de cada red? ¿En qué red va a quedar tu recos?',
            ),
          ],
        },
        {
          id: 'joins',
          text: 'Sí, la red `lumen` ya existe',
          reply: [
            lucia(
              'Que una red exista no engancha a nadie. ¿Qué red le arma Compose a un proyecto cuyo archivo no nombra ninguna?',
            ),
          ],
        },
        {
          id: 'one-project',
          text: 'No, Compose no deja levantarlo',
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
  ...staged(
    (ctx) => (challengeState(ctx) ? 1 : 0),
    [
      [
        'Es un deploy como el del runbook, solo que ahora recos es un servicio más de prod. Primero los archivos, después el deploy, y la prueba es la de un cliente.',
        'recos es un servicio más: su bloque va adentro de `services:`, a la altura de `api:`. Y la API tiene que saber en qué dirección está y que lo necesita.',
        'Son cuatro cambios: el bloque de recos con la imagen de hoy, la `7b3e5a0`; en `api`, el valor de `RECOS_URL` (`http://recos:4000`) y `recos` en `depends_on`; y en el `.env`, `API_TAG`. Después, el deploy de siempre y un producto en la tienda.',
      ],
      [
        'Los nombres se resuelven adentro de cada red, y su archivo no nombra ninguna. Respuesta: «No, `api` no existe en su red».',
      ],
    ],
  ),
  reactions: [
    noRecreate,
    recosWithoutApi,
    ...ch7Edits,
    ...FROM_M74,
    ...theStoreShowsIt,
    nicoCleansUp,
  ],
  // From the trigger on Lucía is back and stops guarded commands (D211; guard 2 stays Nico's).
  guards: LUCIA_GUARDS,
  closing: (ctx) => [
    lucia(
      apiNeedsRecos(ctx)
        ? 'Ahora sí 👌 v2.1 con recomendaciones, prod en su red, y cada proyecto en lo suyo.'
        : 'Ahora sí 👌 Ojo: la API no dice que necesita a recos. Si un día falta, el deploy del runbook no lo va a levantar.',
    ),
  ],
};

// --- Act close: the Wiki (W12) ---------------------------------------------------------------------

/** The user opened the Wiki. */
const opensWiki = (e: LumenEvent): boolean =>
  (e.type === 'browser.visit' || e.type === 'wiki.read') && e.url.startsWith(LUMEN.sites.wiki);

/** The act's last lines: on the next command, on opening the Wiki, or 10 s after the line. */
const afterWiki = nextCommandOr45s('m7-wiki', () => true, NEXT_OR);

const wikiClose: LumenMission = {
  id: WIKI7,
  title: 'La wiki',
  type: 'tour',
  // W12, applied at her message; nothing is asked (D258).
  effects: W12_EFFECTS,
  trigger: [
    lucia(
      'Ya anoté lo de hoy en la wiki: deployar sin `down`, y un `name:` propio en cada `compose.yaml`. Mirala si querés.',
    ),
  ],
  goal: 'Lucía actualizó la wiki con lo de hoy.',
  complete: (ctx) => afterWiki.done(ctx) || ctx.missionEvents.some(opensWiki),
  hints: [],
  reactions: afterWiki.reactions,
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
    'Este acto asume que ya sabés moverte por `prod-01`, usar `docker ps`, `logs`, `exec`, `inspect` y `docker run`, que el `.env` y el `compose.yaml` se editan con `nano` (Ctrl+O guarda, Ctrl+X sale) y los cambios se aplican con `docker compose up -d` desde `/srv/lumen`, que la API se deploya con `API_TAG` en el `.env` y `docker compose up -d --wait api worker`, y se vuelve atrás con `API_TAG=<commit>` adelante del comando (y después en el `.env`). Que los datos de la base viven en el volumen `lumen_dbdata`, que `down` no borra volúmenes y `down -v` sí, y que cada contenedor tiene su propio `localhost`.',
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
    storeBack,
    storeDown,
    productsFailingFor,
    productsFailingSeen,
    networkInUse,
    composeV1,
    exportedApiTag,
    workerElsewhere,
    // The user's edits and the early move are talked about in «Devs», as the act's missions.
    ...[brokenFile, emptyVariable(), noSuchImage, ...MOVE].map((r) => ({
      ...r,
      say: sayIn(TEAM, r.say),
    })),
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
  estimatedMinutes: 28,
};
