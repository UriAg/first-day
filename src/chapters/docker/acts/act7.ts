/**
 * Act 7 — "El deploy que tiró prod". Source of truth: chapters/docker/script.md, section 10:
 * "Act 7 conventions (engine)" (guards 1–8, act-wide reactions), the "Executable detail" of
 * M7.1–M7.3, the challenge and the act close (W12).
 *
 * Two servers, as in Act 6 (see `servers.ts`): the conditions read prod-01 unless they say
 * otherwise. Lucía is remote until the challenge; Nico is on site and speaks every guard (D157).
 */
import { answered, type Act, type Guard, type Mission, type Reaction } from '../../../engine';
import { normalizeProjectName, type Container, type DockerWorld } from '../../../simulators/docker';
import { normalizePath, simulatorMessage, type VirtualFS } from '../../../simulators/shell';
import { LUMEN } from '../../../companies/lumen';
import { caro, inTeam, lucia, nico, teamMission, type LumenEvent } from '../events';
import { MANUAL } from '../manual';
import { nestLine } from '../apps/format';
import { readFile } from '../world/effects';
import { CLONE } from '../world/clone';
import { act7World } from '../world/act7';
import { W12_EFFECTS } from '../wiki';
import { composeCalls } from './act2';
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

/** "Store up": `lumen-web` running with prod's labels (it serves `https://lumen.example`). */
export function storeUp(world: DockerWorld): boolean {
  const web = byName(world, WEB);
  return web?.state.status === 'running' && isProd(web);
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

const nicoGuard = (guard: LumenGuard, id: string, text: string): LumenGuard => ({
  ...guard,
  id,
  say: [nico(text)],
  notice: NICO_STOPPED,
});

const DOWN_TEXT =
  '¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉';

/** 1. `down` of prod's project: from `/srv/lumen`, naming that file, or with `-p lumen`. */
const composeDown: LumenGuard = {
  id: 'compose-down',
  matches: (line, ctx) =>
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        call.sub === 'down' &&
        target.project === PROJECT &&
        (target.dir === PROD_DIR || target.byFlag),
    ),
  say: [nico(DOWN_TEXT), nico('Justo eso fue lo de hoy 😅')],
  notice: NICO_STOPPED,
};

const fromClone = (target: ComposeTarget) => target.dir === CLONE;

/** 6. The evidence (until M7.3's question): stop, kill or rm of the stray, plain or with Compose. */
const theEvidence: LumenGuard = {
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
  say: [nico('¡Esperá! Ese contenedor es la pista de lo que pasó: primero entendamos.')],
  notice: NICO_STOPPED,
};

/**
 * 2. The monorepo still on project `lumen` (D157): `down` or `up` from `/srv/build/lumen` while its
 * file resolves to `lumen`, once prod's file has a `recos` service.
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
const removeOrphans: LumenGuard = {
  id: 'remove-orphans',
  matches: (line) =>
    composeCalls(line).some((c) =>
      c.args.some((a) => a === '--remove-orphans' || a.startsWith('--remove-orphans=')),
    ),
  say: [
    nico(
      '¡Pará! Con dos carpetas en el mismo proyecto, los «huérfanos» son los del otro: desde acá borrarías mi recos, y desde mi carpeta, nuestra API y nuestra base.',
    ),
  ],
  notice: NICO_STOPPED,
};

/** 1, from the renamed monorepo: `down -v` (it runs without `-v`). */
const downVolumes: LumenGuard = {
  id: 'down-volumes-monorepo',
  matches: (line, ctx) =>
    composeTargets(line, ctx).some(
      ({ call, target }) =>
        call.sub === 'down' && fromClone(target) && hasShort(call.args, 'v', 'volumes'),
    ),
  say: [nico('`-v` en prod, no.')],
  notice: NICO_STOPPED,
};

/** 3. `up` without `-d` (Act 2's text). */
const upAttached: LumenGuard = {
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
    nico(
      '¡Ojo! Sin `-d`, `up` se queda pegado a tu terminal mostrando los logs de todos los contenedores, y si lo cortás con Ctrl+C, los frena a todos. En el server, siempre con `-d`.',
    ),
  ],
  notice: NICO_STOPPED,
};

/** 4, images: Act 4's rollback tags, plus today's two versions and recos's. */
const ROLLBACK_TAGS = [
  'lumen-api:7b3e5a0',
  'lumen-api:d2f6b18',
  'lumen-api:4f2a91c',
  'lumen-api:latest',
  'lumen-recos:7b3e5a0',
];
const isRollbackTag = (tag: string) => ROLLBACK_TAGS.includes(tag) || tag.startsWith('lumen-web:');

const rollbackImages: LumenGuard = {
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
  say: [nico('¡Epa! Esas son las versiones para volver atrás. Hoy no se borran 😉')],
  notice: NICO_STOPPED,
};

const DATA = [DB, 'lumen-redis'];
const DATA_SERVICES = ['db', 'redis'];

/**
 * 4. Act 6's rule: stopping or removing the data, pruning (but `volume prune`), removing a
 * `lumen-*`, `mysql` or `redis` image, plus `network prune`. `network rm` runs (Docker refuses).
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
      if (call.sub === 'rmi') return call.operands.some((ref) => protectedImage(ctx, ref));
      return (
        call.group === '' &&
        ['rm', 'stop', 'kill', 'pause'].includes(call.sub) &&
        call.operands.some((ref) => DATA.includes(resolveContainer(ctx.world, ref)?.name ?? ''))
      );
    }),
  say: [
    nico(
      '¡Epa! Eso frena o borra cosas que no tienen nada que ver con este incidente, y algunas después cuesta recuperarlas. Hoy no hace falta 😉',
    ),
  ],
  notice: NICO_STOPPED,
};

/** 4. `docker network connect`/`disconnect`: the fix goes in the files. */
const networkByHand: LumenGuard = {
  id: 'network-by-hand',
  matches: (line) =>
    dockerCalls(line).some((words) => {
      const call = dockerCall(words);
      return call?.group === 'network' && (call.sub === 'connect' || call.sub === 'disconnect');
    }),
  // script gap: the script gives this line to Lucía, but D157 has Nico speak every guard of the
  // act (and the notice says he stopped it): his conversation, the script's words.
  say: [
    nico(
      'Eso enchufa y desenchufa a mano, y el próximo `up` lo deshace. El arreglo va en los archivos.',
    ),
  ],
  notice: NICO_STOPPED,
};

const STORE_BACK = 'store-back';

/** 5. The store, from the moment it is back (Act 3's guard 4), on prod-01. */
const theStore: LumenGuard = {
  id: 'the-store',
  matches: (line, ctx) =>
    fired(ctx, STORE_BACK) && targetHost(line, ctx) !== 'staging' && touchesStore(line, ctx),
  say: [
    nico(
      '¡Epa! Eso es la tienda: si lo frenás, los clientes se quedan sin tienda. Hoy no hace falta tocarla 😉',
    ),
  ],
  notice: NICO_STOPPED,
};

const GUARDS: LumenGuard[] = [
  removeOrphans,
  composeDown,
  theEvidence,
  monorepoAsLumen,
  downVolumes,
  upAttached,
  rollbackImages,
  nicoGuard(
    pruneAll,
    'volume-prune-all',
    'Hoy no borraría la base, porque `lumen-db` la está usando. Pero el día que la base esté parada, `-a` se lleva su volumen. En prod, `-a` no.',
  ),
  outsideIncident,
  networkByHand,
  theStore,
  // script gap: Act 6's guard 6 says "los toco yo" in Lucía's voice; Nico does not edit prod's
  // files, so in his voice they are Lucía's.
  nicoGuard(
    dumpIntoSeed,
    'dump-into-seed',
    '¡Ojo! Lo que hay en `seed` se carga solo cada vez que la base arranca vacía: un backup ahí se mezcla con el catálogo de prueba en el próximo `down -v`, sin que nadie lo decida. Los backups van en `/srv/backups`.',
  ),
  nicoGuard(
    overwritesProjectFile,
    'overwrites-project-file',
    '¡Epa! Eso pisa el archivo. El `.env` y el `compose.yaml` los toca Lucía 🙂',
  ),
];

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
    webQuestionDone(ctx),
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
    webQuestionDone(ctx) &&
    !fired(ctx, `${ctx.mission}:${PRODUCTS_FAILING}`),
  say: (ctx) => [caroSays(ctx, PRODUCT_LINE)],
};

/** `lumen-web` or `lumen-api` not running for 30 s (Act 2's), after M7.1, where Caro opens it. */
const storeDown: LumenReaction = {
  id: 'store-down',
  once: 'mission',
  holds: (ctx) =>
    ctx.mission !== M71 &&
    (byName(ctx.world, WEB)?.state.status !== 'running' ||
      byName(ctx.world, API)?.state.status !== 'running'),
  for: 30_000,
  say: [caro('¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬')],
};

/** `docker network rm lumen_default`: Docker lists its endpoints and refuses. */
const networkInUse: LumenReaction = {
  id: 'network-in-use',
  when: (e) =>
    e.type === 'terminal.output' && /network lumen_default has active endpoints/.test(printed(e)),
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

/** The current IP of the container that answers to `recos` on `lumen_default` (from state). */
export function recosIp(world: DockerWorld): string | undefined {
  return world.containers.find(
    (c) =>
      c.state.status === 'running' &&
      c.config.networks.some((n) => n.name === 'lumen_default' && n.aliases.includes('recos')),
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

/** A name of the other folder resolved from inside a container on `lumen_default` (or back). */
function resolvedAcross(ctx: LumenCtx): boolean {
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type !== 'dns.lookup' || !e.ok || e.network !== 'lumen_default') continue;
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
          reply: [
            lucia(
              'Eso: sin `name:`, Compose saca el nombre de la carpeta, y `/srv/lumen` y `/srv/build/lumen` terminan las dos en `lumen`. Mismo proyecto, misma red, y cada lado ve los contenedores del otro como «huérfanos».',
            ),
            nico('😳 Entonces el «huérfano» del viernes era nuestra API, y el de hoy, mi recos…'),
            lucia(
              'El arreglo: un `name:` propio en cada `compose.yaml`, así no depende de la carpeta. Nico, ¿subís el tuyo?',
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
    '`docker compose ps` desde `/srv/lumen`: fijate qué servicio aparece que nuestro archivo no tiene. Las labels de `lumen-recos-1` (`docker inspect lumen-recos-1`) dicen de qué proyecto y de qué carpeta es. `docker compose ls` también.',
    '`lumen-recos-1` tiene la label `com.docker.compose.project=lumen`, pero su carpeta es `/srv/build/lumen`. Sin `name:`, Compose usa el nombre de la carpeta, y las dos se llaman `lumen`: mismo proyecto, misma red. Respuesta: «Las dos carpetas se llaman `lumen`: para Compose son el mismo proyecto».',
  ],
  closing: [
    nico('Listo, ya subí el mío con `name: lumen-dev`.'),
    lucia(
      'Y yo le puse `name: lumen` al nuestro. No cambia nada de lo que corre: ya se llamaba así, ahora no depende de la carpeta.',
    ),
  ],
  reactions: [inspectedImage],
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

/** During the challenge, the stray's labels or a `docker network inspect`. */
const sawProjectOrNetwork = (ctx: LumenCtx): boolean => {
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    if (sawStrayLabels(ctx, i)) return true;
    const s = prodScreen(ctx, i);
    if (
      s &&
      dockerCalls(s.line).some((w) => {
        const call = dockerCall(w);
        return call?.group === 'network' && call.sub === 'inspect';
      }) &&
      s.text.includes('"Containers"')
    )
      return true;
  }
  return false;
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
    lucia(
      'Esa carpeta ahora es `lumen-dev`, y el contenedor viejo dice `lumen` en sus labels: para ese proyecto, no existe. Sacalo por su nombre.',
    ),
  ],
};

const challenge: LumenMission = {
  id: CHALLENGE7,
  title: 'Recos, ahora sí',
  type: 'challenge',
  // Lucía's edits: recos in prod's compose.yaml, RECOS_URL by its name, the v2.1 tag in `.env`.
  effects: ['compose.recos-service', 'env.api-tag-7b3e5a0'],
  trigger: [
    lucia(
      '¡Ya llegué! 🙂 Agregué recos a nuestro `compose.yaml`, con su nombre y su `container_name`, y arreglé `RECOS_URL`. El `.env` dice `7b3e5a0`.',
    ),
    lucia(
      'Deployá la v2.1 vos. Sin `down`, y que no quede nada de la prueba de Nico enchufado a prod. Después mirá en la tienda que salgan las recomendaciones.',
    ),
  ],
  goal: 'Deployá la v2.1 con recos y fijate en la tienda que se vean las recomendaciones. Sin `down`, y sin nada ajeno enchufado.',
  questions: [
    {
      id: 'ch7-caro',
      ask: [caro('Me dicen de Ventas que hoy salen las recomendaciones 🎉 ¿Ya se ven?')],
      askWhen: (ctx) => v21Healthy(ctx.world),
      gate: sawRecommendations,
      // script gap: the script gives this question a hint ("Caro no pregunta por contenedores…");
      // the engine has no per-question hints, so it is the reply area's text while it waits.
      disabledText: 'Caro no pregunta por contenedores: pregunta qué ve un cliente.',
      options: [
        {
          id: 'up',
          text: 'Sí: `lumen-recos` está `Up`',
          reply: [caro('No sé qué es eso 😅 ¿Pero se ven?')],
        },
        {
          id: 'seen',
          text: 'Sí: entré a un producto y aparecen abajo',
          correct: true,
          reply: [caro('¡Les aviso! 🙌')],
        },
        {
          id: 'resolves',
          text: 'Sí: la API ya resuelve `recos`',
          reply: [caro('🤔 ¿Eso es que sí?')],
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
      askWhen: (ctx) => straysOf(ctx.world).length === 0,
      gate: sawProjectOrNetwork,
      disabledText:
        'Vas a poder responder cuando hayas mirado de qué proyecto y de qué red era ese contenedor.',
      options: [
        {
          id: 'everywhere',
          text: 'Sí: `api` es un nombre de servicio, y Docker lo resuelve en todo el server',
          reply: [lucia('Solo adentro de cada red. Tu recos va a estar en otra.')],
        },
        {
          id: 'own-network',
          text: 'No: queda en la red `lumen-dev_default`, y ahí `api` no existe',
          correct: true,
          reply: [
            nico(
              'Ah, claro: mi `api` ni siquiera está levantada 😅 Mejor así, que pruebe contra lo mío.',
            ),
          ],
        },
        {
          id: 'joins',
          text: 'Sí: la red `lumen_default` ya existe y se engancha a esa',
          reply: [lucia('Se engancha a la de su proyecto. Con `lumen-dev`, la suya es otra.')],
        },
        {
          id: 'one-project',
          text: 'No: Compose no deja levantar dos proyectos en el mismo server',
          reply: [lucia('Deja, y tranquilo: cada uno con su red y sus contenedores.')],
        },
      ],
    },
  ],
  complete: (ctx) =>
    straysOf(ctx.world).length === 0 &&
    recosInProd(ctx.world) &&
    v21Healthy(ctx.world) &&
    sawRecommendations(ctx),
  hints: [
    'Tres cosas: que no quede nada de la carpeta de Nico enchufado a prod, deployar con `up -d` desde `/srv/lumen`, y mirar la tienda como la mira un cliente.',
    'El contenedor de Nico se puede sacar por su nombre, o dejar que el deploy lo reemplace: es del mismo proyecto y del mismo servicio. El deploy es el de siempre, desde `/srv/lumen`.',
    '`docker rm -f lumen-recos-1` (o directamente el deploy), después `docker compose up -d --wait api worker` desde `/srv/lumen`, y entrá a un producto en el Browser. Para Nico: `docker inspect` de su contenedor muestra su proyecto; con `name: lumen-dev`, su red es `lumen-dev_default`.',
  ],
  reactions: [renamedDown],
  closing: [lucia('Ahora sí 👌 v2.1 con recomendaciones, y cada proyecto en lo suyo.')],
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
          text: 'Borrar `lumen_default` y que Compose la cree de nuevo',
          reply: [
            lucia(
              'La red no tiene la culpa: el próximo `up` de otra carpeta `lumen` se engancha de nuevo.',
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
  estimatedMinutes: 23,
};
