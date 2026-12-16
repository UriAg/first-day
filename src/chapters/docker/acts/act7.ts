/**
 * Act 7 — "El deploy que tiró prod". Source of truth: chapters/docker/script.md, section 10:
 * "Act 7 conventions (engine)" (guards 1–8, act-wide reactions), the "Executable detail" of
 * M7.1–M7.3, the challenge and the act close (W12).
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
  endpointsOf,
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
import { STOPPED as LUCIA_STOPPED, composeCalls } from './act2';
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
import { dockerOnNotebook } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

export const M71 = 'M7.1';
export const M72 = 'M7.2';
export const M73 = 'M7.3';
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

/** A running container answers to `alias` on the network `network` (Docker's DNS there). */
const answersOn = (world: DockerWorld, network: string, alias: string): boolean =>
  world.containers.some(
    (c) =>
      c.state.status === 'running' &&
      c.config.networks.some((n) => n.name === network && n.aliases.includes(alias)),
  );

/**
 * "Store up": `lumen-web` running with prod's labels, and the store answering through it: from
 * the web's network, `api` resolves to a running API (nginx proxies `/api/` to it). A web split
 * from the API answers 502 to the catalog: the store is not up (D211).
 */
export function storeUp(world: DockerWorld): boolean {
  const web = byName(world, WEB);
  if (web?.state.status !== 'running' || !isProd(web)) return false;
  const network = web.config.networks[0]?.name;
  return network !== undefined && answersOn(world, network, 'api');
}

/** The network a container is configured on now (D211: running or not). */
const networkOf = (world: DockerWorld, c: Container): string => networkStatusOf(world, c).name;

/** prod's containers: project `lumen` from `/srv/lumen`. */
const prodContainers = (world: DockerWorld): Container[] => world.containers.filter(isProd);

/**
 * "Prod on its network" (D211): every prod container has `lumen` in its configuration, and is an
 * endpoint of it if it runs (an exited one, `lumen-migrations`, by its configuration).
 */
export function prodOnNetwork(world: DockerWorld): boolean {
  return prodContainers(world).every((c) => {
    const status = networkStatusOf(world, c);
    return (
      status.name === NEW_NETWORK &&
      status.exists &&
      (c.state.status !== 'running' || status.attached)
    );
  });
}

/** prod's containers still configured on `lumen_default`, running or not (D211). */
const leftOnOld = (world: DockerWorld): Container[] =>
  prodContainers(world).filter((c) => networkOf(world, c) === OLD_NETWORK);

const networkExists = (world: DockerWorld, name: string): boolean =>
  world.networks.some((n) => n.name === name);

/**
 * Prod split across two networks (D211, the trap): `lumen-web` runs on `lumen_default` while
 * `lumen-api` runs on `lumen`, so from the web `api` no longer exists.
 */
export function prodSplit(world: DockerWorld): boolean {
  const web = byName(world, WEB);
  const api = byName(world, API);
  return (
    web?.state.status === 'running' &&
    api?.state.status === 'running' &&
    networkOf(world, web) === OLD_NETWORK &&
    networkOf(world, api) === NEW_NETWORK
  );
}

/** prod's `compose.yaml` has a `recos` service (M7.3's close on). */
const prodHasRecos = (ctx: LumenCtx): boolean =>
  /^ {2}recos:$/m.test(
    readFile(serverView(ctx, 'prod')?.fs ?? { root: emptyRoot }, `${PROD_DIR}/compose.yaml`) ?? '',
  );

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

/** 1. `down` of prod's project: from `/srv/lumen`, naming that file, or with `-p lumen`. */
const composeDown = (v: Voice): LumenGuard => ({
  id: 'compose-down',
  matches: (line, ctx) =>
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        call.sub === 'down' &&
        target.project === PROJECT &&
        (target.dir === PROD_DIR || target.byFlag),
    ),
  say: [v.says(DOWN_TEXT), v.says('Justo eso fue lo de hoy 😅')],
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

/**
 * 2. The monorepo still on project `lumen` (D157): `down` or `up` from `/srv/build/lumen` while its
 * file resolves to `lumen`, once prod's file has a `recos` service. Always Nico's: it is about
 * his own folder (D211).
 */
const monorepoAsLumen: LumenGuard = {
  id: 'monorepo-as-lumen',
  matches: (line, ctx) =>
    prodHasRecos(ctx) &&
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        fromClone(target) && target.project === PROJECT && ['down', 'up'].includes(call.sub),
    ),
  say: [
    nico(
      '¡Pará! Desde acá el proyecto también se llama `lumen` y el servicio es `recos`: ese `down` borraría el recos de prod, y ese `up` lo recrearía con mi config de desarrollo. Primero el `git pull`, que ya le puse nombre propio.',
    ),
  ],
  notice: NICO_STOPPED,
};

/** 7. `--remove-orphans`, any Compose command, any folder. */
const removeOrphans = (v: Voice): LumenGuard => ({
  id: 'remove-orphans',
  matches: (line) =>
    composeCalls(line).some((c) =>
      c.args.some((a) => a === '--remove-orphans' || a.startsWith('--remove-orphans=')),
    ),
  // script gap: the line is Nico's ("mi recos"); in Lucía's voice the stray is "el recos de Nico".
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

/**
 * 4, in the challenge (D211): `docker network prune` once `lumen_default` is empty (it exists and
 * nothing runs on it): Lucía asks to remove it by its name.
 */
const pruneEmptyNetwork: LumenGuard = {
  id: 'network-prune-empty',
  matches: (line, ctx) =>
    networkExists(ctx.world, OLD_NETWORK) &&
    endpointsOf(ctx.world, OLD_NETWORK).length === 0 &&
    dockerCalls(line).some((words) => {
      const call = dockerCall(words);
      return call?.group === 'network' && call.sub === 'prune';
    }),
  say: [
    lucia(
      'Prune borra toda red que no use nadie. Hoy sería solo esa, pero borrala por su nombre: así sabés qué se va.',
    ),
  ],
  notice: LUCIA_STOPPED,
};

/** 4. `docker network connect`/`disconnect`: the fix goes in the files. */
const networkByHand = (v: Voice): LumenGuard => ({
  id: 'network-by-hand',
  matches: (line) =>
    dockerCalls(line).some((words) => {
      const call = dockerCall(words);
      return call?.group === 'network' && (call.sub === 'connect' || call.sub === 'disconnect');
    }),
  // script gap: the script gives this line to Lucía, but D157 has Nico speak every guard of the
  // act until the challenge (and the notice says he stopped it): his conversation, her words.
  say: [
    v.says(
      'Eso enchufa y desenchufa a mano, y el próximo `up` lo deshace. El arreglo va en los archivos.',
    ),
  ],
  notice: v.notice,
});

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
  removeOrphans(v),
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
  ...(v.lucia ? [pruneEmptyNetwork] : []),
  outsideIncident(v),
  networkByHand(v),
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
 * MySQL's clean stop before the new database is created (section 10, the challenge's deploy:
 * "about 10 s"): the cut starts that long before the recreated `lumen-db`'s creation.
 */
const DB_CLEAN_STOP = 10_000;
/** The cut Lucía announced to Caro (D211): 60 s from the start of the `up` that recreates the db. */
const CUT_WINDOW = 60_000;

/**
 * Within 60 s of an `up` that recreated `lumen-db`, from M7.3's edit on (D211): Caro's store-down
 * and product-page reactions wait, because Lucía told her about the cut.
 */
function inCut(ctx: LumenCtx): boolean {
  if (!answered('m73-why')(ctx)) return false;
  const db = byName(ctx.world, DB);
  const before = byName(ctx.initial, DB);
  if (!db || !before || db.id === before.id) return false;
  return ctx.world.now < db.created - DB_CLEAN_STOP + CUT_WINDOW;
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

/** The challenge's split reaction (D211); Caro's store-down line comes after it. */
const SPLIT = 'prod-split';

/**
 * The store not up for 30 s (Act 2's), after M7.1, where Caro opens it: the web or the API not
 * running, or the web split from the API (its catalog answers 502, D211). Not during the cut
 * Lucía announced, and on the trap path only after Lucía's split line.
 */
const storeDown: LumenReaction = {
  id: 'store-down',
  once: 'mission',
  holds: (ctx) =>
    ctx.mission !== M71 &&
    !storeUp(ctx.world) &&
    !inCut(ctx) &&
    (!prodSplit(ctx.world) || fired(ctx, SPLIT) || fired(ctx, 'prod-split-seen')),
  for: 30_000,
  say: [caro('¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬')],
};

const refusedOldNetwork = (e: LumenEvent): boolean =>
  e.type === 'terminal.output' && /network lumen_default has active endpoints/.test(printed(e));

/** `docker network rm lumen_default` before the challenge: Docker lists its endpoints and refuses. */
const networkInUse: LumenReaction = {
  id: 'network-in-use',
  when: (e, ctx) => ctx.mission !== CHALLENGE7 && refusedOldNetwork(e),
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
              'Eso. `down` borra **todos** los contenedores del proyecto. Después, `up -d --wait api worker` crea esos dos y sus dependencias, `db` y `redis`. A la web no la necesita nadie, así que no volvió. Un `up -d` sin nombres crea todo lo que falte. Para deployar, nunca hace falta `down`.',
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
  complete: (ctx) => storeUp(ctx.world) && deployedWith(ctx.world, V2),
  hints: [
    'Antes de buscar culpables: ¿qué contenedores tendría que haber, y cuáles hay? Lo que falta, Compose lo sabe crear.',
    '`docker ps -a` en prod-01: falta `lumen-web`. Desde `/srv/lumen`, `docker compose up -d` crea lo que falte. Si después la v2.1 falla, volvé a `d2f6b18` como dice el runbook. Y para Caro: `docker volume inspect lumen_dbdata`.',
    'El `down` de Nico borró los seis contenedores, y `up -d --wait api worker` creó solo la API, el worker y lo que necesitan (`db`, `redis`). `docker compose up -d` crea la web. La v2.1 rompe las páginas de producto: `API_TAG=d2f6b18 docker compose up -d --wait api worker` y Lucía cambia el `.env`. El volumen `lumen_dbdata` es el de marzo: `down` sin `-v` no borra volúmenes. Respuestas: «`down` la borró, y el deploy crea solo `api`, `worker` y lo que necesitan» y «No se perdió ninguno: los pedidos están guardados aparte, y eso no se tocó».',
  ],
  reactions: [rolledBack, v21Problem, restartedWeb],
  closing: (ctx) => [
    lucia('Bien ahí 👏 Tienda arriba, v2 de nuevo, nada perdido.'),
    ...(byName(ctx.world, MIGRATIONS)
      ? []
      : [lucia('(Y `migrations` lo crea el próximo `up -d`, no corre apuro.)')]),
  ],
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

const m72: LumenMission = {
  id: M72,
  title: '¿Dónde está recos?',
  type: 'answer',
  trigger: (ctx) => [
    lucia('Ahora sí: ¿por qué la v2.1 rompía los productos?'),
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
      gate: sawRecosUrl,
      disabledText: 'Vas a poder responder cuando hayas visto qué dice hoy `RECOS_URL`.',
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
  reactions: [fromBridge],
  closing: [lucia('Resuelve 🤔 ¿Cómo puede ser, si nadie lo puso en nuestro compose?')],
  manual: ['networks-dns'],
  mapReveal: ['act7-dns'],
};

// --- M7.3 -----------------------------------------------------------------------------------------

/**
 * The output at `index` showed a stray's origin label: an inspect whose operand is the stray
 * container, by name or ID. An image's inspect does not count (D208): it shows no folder. The
 * stray may be gone since (removed in the challenge): then it is resolved in the act's snapshot.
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
const sawWhereFrom = (ctx: LumenCtx): boolean =>
  ctx.events.some(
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
      'Esa es la imagen: dice que se construyó para el proyecto `lumen`, pero no desde qué carpeta lo levantaron. Eso lo anota el contenedor: `lumen-recos-1`.',
    ),
  ],
};

/**
 * Lucía's two messages after Nico's push (D211): the project's name and the network's, short (she
 * is still on the phone); the first one quotes the block she added at the file's end.
 */
const NETWORK_LINES = [
  lucia(
    [
      'Y yo le agregué dos cosas al nuestro. Arriba de todo, `name: lumen`: el nombre del proyecto, que sin eso sale de la carpeta (lo que nos pasó). Y al final, esto:',
      '> networks:',
      '>   default:',
      '>     name: lumen',
    ].join('\n'),
  ),
  lucia(
    'La red que Compose crea sola se llama `<proyecto>_default`: por eso la nuestra era `lumen_default`. Con esto se llama `lumen`, a secas, y todos los servicios se enchufan ahí sin tocar nada más. Se aplica cuando se recrean los contenedores.',
  ),
];

/** After M7.3's answer: the user's next command (any line that ran). */
const M73_NEXT = 'm73-next-command';
/** …or 45 s after it, whichever comes first (D211: so the challenge's lines are not a burst). */
const M73_WAITED = 'm73-waited';

const nextCommand: LumenReaction = {
  id: M73_NEXT,
  when: (e, ctx) => e.type === 'shell.line' && answered('m73-why')(ctx),
  say: [],
};

const waited: LumenReaction = {
  id: M73_WAITED,
  holds: answered('m73-why'),
  for: 45_000,
  say: [],
};

const m73: LumenMission = {
  id: M73,
  title: '¿Quién enchufó recos a prod?',
  type: 'answer',
  trigger: [],
  goal: 'Averiguá cómo terminó recos en la red de prod.',
  questions: [
    {
      id: 'm73-why',
      // The task and the question are one message (Uri, 2026-12-12).
      ask: [
        lucia(
          'Recos lo levantó Nico desde la carpeta del repo, no desde la nuestra, y sin embargo está en nuestra red. ¿Por qué quedó ahí? Compose anota en las labels de cada contenedor que crea de qué proyecto es y desde qué carpeta lo levantaron: fijate qué dicen las de recos.',
        ),
      ],
      gate: sawWhereFrom,
      disabledText:
        'Vas a poder responder cuando sepas de qué proyecto y de qué carpeta es ese contenedor.',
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
              'Los que levantás con `docker run` van a `bridge`, y los de cada proyecto a la suya. Mirá de qué proyecto dice ser.',
            ),
          ],
        },
        {
          id: 'same-project',
          text: 'Las dos carpetas se llaman `lumen`: para Compose son el mismo proyecto',
          correct: true,
          effects: ['git.push-5f0d9e3', 'compose.name-lumen'],
          // The close is in the reply (Nico's push, Lucía's two network lines), so that the
          // challenge opens on the user's next command or 45 s later (D211).
          reply: [
            lucia(
              'Eso: sin `name:`, Compose saca el nombre de la carpeta, y `/srv/lumen` y `/srv/build/lumen` terminan las dos en `lumen`. Mismo proyecto, misma red, y cada lado ve los contenedores del otro como «huérfanos».',
            ),
            nico('😳 Entonces el «huérfano» del viernes era nuestra API, y el de hoy, mi recos…'),
            lucia(
              'El arreglo: un `name:` propio en cada `compose.yaml`, así no depende de la carpeta. Nico, ¿subís el tuyo?',
            ),
            nico('Listo, ya subí el mío con `name: lumen-dev`.'),
            ...NETWORK_LINES,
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
    '`docker compose ps` desde `/srv/lumen`: fijate qué servicio aparece que nuestro archivo no tiene. Las labels de `lumen-recos-1` (`docker inspect lumen-recos-1`) dicen de qué proyecto y de qué carpeta es. `docker compose ls` también.',
    '`lumen-recos-1` tiene la label `com.docker.compose.project=lumen`, pero su carpeta es `/srv/build/lumen`. Sin `name:`, Compose usa el nombre de la carpeta, y las dos se llaman `lumen`: mismo proyecto, misma red. Respuesta: «Las dos carpetas se llaman `lumen`: para Compose son el mismo proyecto».',
  ],
  complete: (ctx) => fired(ctx, M73_NEXT) || fired(ctx, M73_WAITED),
  closing: [],
  reactions: [inspectedImage, nextCommand, waited],
  manual: ['compose-project-name'],
  mapReveal: ['act7-project'],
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
 * The challenge's state (D211): nothing of Nico's folder in prod, all of prod on `lumen`,
 * `lumen_default` gone, recos as a prod service, the v2.1 healthy and its recommendations seen.
 */
const challengeState = (ctx: LumenCtx): boolean =>
  straysOf(ctx.world).length === 0 &&
  prodOnNetwork(ctx.world) &&
  !networkExists(ctx.world, OLD_NETWORK) &&
  recosInProd(ctx.world) &&
  v21Healthy(ctx.world) &&
  sawRecommendations(ctx);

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
    lucia(
      'Esa carpeta ahora es `lumen-dev`, y el contenedor viejo dice `lumen` en sus labels: para ese proyecto, no existe. Sacalo por su nombre.',
    ),
  ],
};

const SPLIT_LINE = lucia(
  'La tienda no carga productos: la web quedó en la red vieja y la API ya está en `lumen`. Desde la web, `api` no existe. El deploy de siempre pasa solo lo que nombra y lo que eso necesita, y la web no entra.',
);
const SPLIT_SEEN = 'prod-split-seen';
/** Lucía already said the split line (either way it fired). */
const splitSaid = (ctx: LumenCtx): boolean => fired(ctx, SPLIT) || fired(ctx, SPLIT_SEEN);

/** The trap (D211): prod split across two networks for 20 s, the time since that `up` ended… */
const splitHeld: LumenReaction = {
  id: SPLIT,
  holds: (ctx) => !fired(ctx, SPLIT_SEEN) && prodSplit(ctx.world),
  for: 20_000,
  say: [SPLIT_LINE],
};

/** …or the store failed to load its products in the Browser meanwhile. */
const splitSeen: LumenReaction = {
  id: SPLIT_SEEN,
  when: (e, ctx) =>
    !fired(ctx, SPLIT) &&
    prodSplit(ctx.world) &&
    ((e.type === 'browser.visit' && e.url.includes('lumen.example')) ||
      (e.type === 'store.product' && e.status !== 200)),
  say: [SPLIT_LINE],
};

const NOT_MOVED = 'prod-not-moved';
const NOT_MOVED_REMOVED = 'prod-not-moved-removed';

/** What is left on `lumen_default`: `migrations` alone (case 1), or anything else, by name. */
const notMovedLine = (ctx: LumenCtx) => {
  const left = leftOnOld(ctx.world).map((c) => c.name);
  if (left.length === 1 && left[0] === MIGRATIONS) {
    return [
      lucia(
        '`migrations` quedó en la red vieja: Compose pasa solo los que están corriendo, y a uno parado lo arranca donde estaba. Ahí `db` no existe, así que no pudo migrar. Ese recrealo vos: `up` tiene una opción que recrea aunque nada haya cambiado.',
      ),
    ];
  }
  // script gap: how `<names>` is written is not given: each name in code, separated by commas.
  const names = left.map((n) => `\`${n}\``).join(', ');
  return [
    lucia(
      `Todavía quedan contenedores de prod en \`lumen_default\`: ${names}. Desde ahí no ven a los que pasaron a \`lumen\`.`,
    ),
  ];
};

/** Prod not fully moved, and not split (D211): something still configured on `lumen_default`. */
const notMoved = (ctx: LumenCtx): boolean =>
  !prodSplit(ctx.world) &&
  networkExists(ctx.world, NEW_NETWORK) &&
  leftOnOld(ctx.world).length > 0 &&
  // `migrations` still retrying has not failed yet: the line says it could not migrate.
  !leftOnOld(ctx.world).some((c) => c.name === MIGRATIONS && c.state.status === 'running');
/** …for 5 s with the store up (for `migrations`, once it has given up)… */
const notMovedHeld: LumenReaction = {
  id: NOT_MOVED,
  holds: (ctx) => !fired(ctx, NOT_MOVED_REMOVED) && notMoved(ctx) && storeUp(ctx.world),
  for: 5_000,
  say: notMovedLine,
};

/** …or once `lumen_default` was removed with it still configured there. */
const notMovedRemoved: LumenReaction = {
  id: NOT_MOVED_REMOVED,
  holds: (ctx) => !fired(ctx, NOT_MOVED) && notMoved(ctx) && !networkExists(ctx.world, OLD_NETWORK),
  say: notMovedLine,
};

/** An `up` could not start `migrations`: its network was removed while it was stopped there. */
const startAfterRemoval: LumenReaction = {
  id: 'start-after-removal',
  when: (e) => e.type === 'network.missing' && e.name === MIGRATIONS,
  say: [
    lucia(
      'Borraste la red con `migrations` todavía configurado ahí: como estaba parado, Docker te dejó, pero ahora no lo puede arrancar. Recrealo, así nace en `lumen`.',
    ),
  ],
};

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

/** `up -d --no-recreate`: nothing moves, the version neither. */
const noRecreate: LumenReaction = {
  id: 'no-recreate',
  when: (e, ctx) => prodUp(e, ctx, (args) => args.includes('--no-recreate')),
  say: [
    lucia(
      'Con `--no-recreate` Compose no recrea nada: ni la versión nueva ni la red nueva. Acá hace falta lo contrario.',
    ),
  ],
};

/** A plain `up -d --wait` failed on `migrations`, which ends and exits 0 (cases 2 and 3). */
const waitedForMigrations: LumenReaction = {
  id: 'wait-migrations',
  when: (e) =>
    e.type === 'terminal.output' && printed(e).includes(`container ${MIGRATIONS} exited (0)`),
  say: [
    lucia(
      'Ese error es el de `migrations`, que termina y sale: con `--wait` sin nombres pasa siempre. Lo demás quedó bien.',
    ),
  ],
};

/** `docker network rm lumen_default` with something running on it: the order's feedback. */
const networkInUseChallenge: LumenReaction = {
  id: 'network-in-use-challenge',
  when: refusedOldNetwork,
  say: [
    lucia(
      'Todavía tiene contenedores enchufados: fijate cuáles lista. Se borra cuando quede vacía.',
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
      'Ah, lo probaste vos 😅 Ves que desde ahí `api` no existe. Bajalo con `docker compose down` ahí mismo.',
    ),
  ],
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
  trigger: [
    lucia(
      '¡Ya llegué! 🙂 Agregué recos a nuestro `compose.yaml`, con su `container_name`, y arreglé `RECOS_URL`; el `.env` dice `7b3e5a0`. Deployá la v2.1 vos: sin `down`, y que no quede nada de la prueba de Nico enchufado a prod. Después mirá en la tienda que salgan las recomendaciones.',
    ),
    lucia(
      'Ojo con una cosa: como la red cambió de nombre, cada contenedor tiene que recrearse para pasar a `lumen`, la base incluida. El que no se recree se queda en `lumen_default`, y desde ahí no ve a los que se pasaron. Y Compose pasa por su cuenta solo a los que están corriendo. Cuando no quede ninguno en `lumen_default`, borrala: Compose no borra una red que ya no está en el archivo.',
    ),
    lucia(
      'Lo normal sería recrear la base de noche, pero hoy los clientes ya tuvieron su caída y Ventas espera recos: mejor medio minuto de tienda a los saltos ahora, con Caro avisada, que prod a medio pasar.',
    ),
    // In «Tickets», where Caro is (D211).
    inTickets(
      lucia(
        'Caro, en un rato la tienda se va a cortar medio minuto: es a propósito, por lo de recos.',
      ),
    ),
    caro('¡Dale, gracias por avisar! 👍'),
  ],
  goal: 'Deployá la v2.1 con recos y fijate en la tienda que se vean las recomendaciones. Sin `down`, con todo prod en la red nueva, y sin nada ajeno enchufado: ni el contenedor de Nico ni la red vieja.',
  questions: [
    {
      id: 'ch7-caro',
      ask: [caro('Me dicen de Ventas que hoy salen las recomendaciones 🎉 ¿Ya se ven?')],
      askWhen: (ctx) => v21Healthy(ctx.world),
      gate: sawRecommendations,
      // script gap: the script gives this question a hint; the engine has no per-question hints,
      // so it is the reply area's text while it waits.
      disabledText: 'Caro no pregunta cómo anda por dentro: pregunta qué ve un cliente.',
      // In Caro's terms (D211, as D209); the technical side is Lucía's, in «Devs».
      options: [
        {
          id: 'running',
          text: 'Sí: el servicio de recomendaciones está andando',
          reply: [
            caro('¿Y eso quiere decir que se ven? 😅'),
            lucia('Que recos ande no dice que la tienda lo muestre. Entrá a un producto y fijate.'),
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
            lucia(
              'Que la API llegue a recos es la mitad. Caro pregunta si un cliente las ve: entrá a un producto.',
            ),
          ],
        },
      ],
    },
    {
      id: 'ch7-nico',
      ask: [
        nico(
          'Una duda antes de volver a probar: si levanto mi compose de prueba ahora, con `name: lumen-dev` y `API_URL: http://api:3000`, ¿le habla a la API de prod?',
        ),
      ],
      // Once the stray is gone, by either route; options at once (D211: no gate).
      askWhen: (ctx) => straysOf(ctx.world).length === 0,
      options: [
        {
          id: 'everywhere',
          text: 'Sí: `api` es un nombre de servicio, y Docker lo resuelve en todo el server',
          reply: [
            lucia(
              'No: `api` sí es un nombre de servicio, pero Docker lo resuelve solo adentro de su red. La nuestra ahora es `lumen`, la que nombramos en el `compose.yaml`; tu recos va a estar en la de tu proyecto, `lumen-dev_default`, y desde ahí `api` no existe.',
            ),
          ],
        },
        {
          id: 'own-network',
          text: 'No: queda en la red `lumen-dev_default`, y ahí `api` no existe',
          correct: true,
          reply: [
            nico(
              'Ah, claro: en mi proyecto no hay ninguna `api` 😅 Mejor así: si quiero una, la levanto en el mío.',
            ),
            lucia(
              'Eso. Tu archivo no nombra ninguna red, así que Compose le crea la de siempre, `<proyecto>_default`. A la nuestra entraría solo si tu archivo también declarara una red llamada `lumen`: un nombre de red fijo lo comparte cualquier proyecto que lo use.',
            ),
          ],
        },
        {
          id: 'joins',
          text: 'Sí: la red `lumen` ya existe y se engancha a esa',
          reply: [
            lucia(
              'No: que una red exista no hace que nadie se enganche. Con `name: lumen-dev`, Compose crea la red de ese proyecto, `lumen-dev_default`, y los servicios que declara solo se ven desde ahí. Tu recos entraría a `lumen` solo si tu archivo declarara una red con ese nombre.',
            ),
          ],
        },
        {
          id: 'one-project',
          text: 'No: Compose no deja levantar dos proyectos en el mismo server',
          reply: [
            lucia(
              'Es cierto que no le habla, pero no por eso: Compose te deja levantar todos los proyectos que quieras en un server, cada uno con su nombre, sus contenedores y su red. Lo que los separa es justamente eso, que cada uno está en su red.',
            ),
          ],
        },
      ],
    },
  ],
  complete: challengeState,
  hints: [
    'Cuatro cosas: que no quede nada de la carpeta de Nico, deployar desde `/srv/lumen` de forma que **todo** prod pase a la red `lumen`, borrar la red vieja, y mirar la tienda como la mira un cliente.',
    'El contenedor de Nico se puede sacar por su nombre, o dejar que el deploy lo reemplace: es del mismo proyecto y del mismo servicio. El deploy de siempre nombra solo `api` y `worker`, y Compose recrea esos y lo que necesitan: la web no entra. Esta vez, sin nombres. Y fijate con `docker ps -a` y `docker network inspect lumen_default` si quedó alguno parado en la red vieja: a esos Compose no los pasa solo.',
    '`docker rm -f lumen-recos-1` (o directamente el deploy), después `docker compose up -d` desde `/srv/lumen`, y `docker compose up -d --force-recreate migrations` para el que estaba parado. Cuando ninguno quede en la red vieja, `docker network rm lumen_default`. Y entrá a un producto en el Browser. Para Nico: con `name: lumen-dev`, su red es `lumen-dev_default`, y la nuestra, `lumen`.',
  ],
  reactions: [
    renamedDown,
    splitHeld,
    splitSeen,
    notMovedHeld,
    notMovedRemoved,
    startAfterRemoval,
    noRecreate,
    waitedForMigrations,
    networkInUseChallenge,
    nicoTest,
    nicoCleansUp,
  ],
  // From the trigger on Lucía is back and stops guarded commands (D211; guard 2 stays Nico's).
  guards: LUCIA_GUARDS,
  closing: (ctx) => [
    lucia('Ahora sí 👌 v2.1 con recomendaciones, prod en su red, y cada proyecto en lo suyo.'),
    // Whoever avoided the trap still hears why (D211).
    ...(splitSaid(ctx)
      ? []
      : [
          lucia(
            'Y bien que fue sin nombres: el deploy de siempre pasa solo `api`, `worker` y lo que necesitan; la web se habría quedado en `lumen_default`, sin ver a la API.',
          ),
        ]),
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
      'La tienda está caída y Lucía no está. Primero la levantás; después descubrís cómo un proyecto ajeno terminó enchufado a la red de producción.',
    topics: [
      'down y up: qué baja y qué vuelve',
      'Redes y nombres entre contenedores',
      'El nombre de proyecto de Compose',
    ],
    commands: [
      'docker compose ps',
      'docker network inspect',
      'docker compose ls',
      'docker inspect',
    ],
  },
  intro: 'El lunes',
  premise:
    'Lunes. Un deploy dejó la tienda caída, y Lucía no está. Primero, que vuelva; después, entender cómo un proyecto ajeno terminó metido en el de prod.',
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
  // M7.1–M7.3 and the challenge are talks with Caro and Nico: they happen in the team's channel
  // (the challenge too: Uri's playtest, 2026-12-15, Lucía's corrections went to her private chat).
  missions: [teamMission(m71), teamMission(m72), teamMission(m73)],
  challenge: teamMission(challenge),
  epilogue: wikiClose,
  closing: [
    lucia(
      'Y una mala noticia chiquita: cuando bajó todo, en la cola de redis había 4 mails de compra esperando. El redis nuevo arrancó con un volumen nuevo, vacío, y esos 4 quedaron en el viejo, que ya no usa nadie 😕 Se podrían rescatar, pero son 4: Caro ya les escribió a esos clientes. El volumen lo limpiamos otro día.',
    ),
    inTeam(lucia('Buen trabajo hoy. Y Nico invita las medialunas 🥐')),
    inTeam(nico('Merecido 😅')),
  ],
  estimatedMinutes: 25,
};
