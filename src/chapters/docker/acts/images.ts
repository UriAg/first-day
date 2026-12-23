/**
 * What Acts 4 and 5 read, by state and by what the Terminal showed (script, section 5, "Act 4
 * conventions (engine)", and section 6, "Act 5 conventions (engine)"): images followed by origin
 * ("built from `<sha>`", D125), looks inside an image ("looked inside"), what Compose would deploy
 * and with which variable, and the API "deployed with `<tag>`".
 */
import type { Container, DockerWorld, Image } from '../../../simulators/docker';
import type { LumenEvent } from '../events';
import { API_DIR, STRAY_ENV, fullSha } from '../world/clone';
import { API, WORKER, composeLogsOf, logsOf, readsFile, shown, type LumenCtx } from './incident';
import { composeCall, dockerCall, dockerCalls, rawWords, type ComposeCall } from './lines';
import { PROJECT, PROJECT_DIR, listingShows, names } from './look';
import { lineLooks, printed } from './resources';

/** The commits of the day, short. */
export const V1 = '4f2a91c';
export const V9C = '9c1d2e0';
export const A_SHA = 'b81e4d7';
export const B_SHA = 'c5a09f3';
export const C_SHA = 'd2f6b18';

export const REPO = 'lumen-api';
export const apiRef = (tag: string): string => `${REPO}:${tag}`;

/** The index of the current event in a reaction (the engine appends it before asking). */
export const current = (ctx: LumenCtx): number => ctx.events.length - 1;

// --- Images by origin ----------------------------------------------------------------------------

/** "Built from `<sha>`": made by a `docker build` of the API's folder while HEAD was `<sha>`. */
export const isBuiltFrom = (image: Image | undefined, short: string): boolean =>
  image?.origin?.context === API_DIR && (image.origin.commit ?? '').startsWith(short);

export const builtFrom = (world: DockerWorld, short: string): Image[] =>
  world.images.filter((i) => isBuiltFrom(i, short));

/** A v1 image: `4f2a91c`'s or `9c1d2e0`'s (the same cached install). */
export const isV1 = (image: Image | undefined): boolean =>
  isBuiltFrom(image, V1) || isBuiltFrom(image, V9C);

/** The image built during the day (Acts 4 and 5), whatever its folder. */
export const builtToday = (image: Image | undefined): boolean =>
  image?.origin !== undefined && image.origin.builtAt >= Date.UTC(2025, 11, 11);

const withTag = (ref: string): string => {
  const name = ref.replace(/^docker\.io\/library\//, '');
  return /:[^/]+$/.test(name) ? name : `${name}:latest`;
};

/** An image as Docker resolves a reference: `repo:tag` (no tag is `latest`) or an ID prefix. */
export function resolveImage(world: DockerWorld, ref: string): Image | undefined {
  const id = ref.replace(/^sha256:/, '');
  if (/^[0-9a-f]{4,64}$/.test(id)) {
    const byId = world.images.filter((i) => i.id.startsWith(id));
    if (byId.length === 1) return byId[0];
  }
  return world.images.find((i) => i.tags.includes(withTag(ref)));
}

/** The image `lumen-api:latest` points to is still the v1's (the snapshot's `4f2a91c` image). */
export function latestOnV1(ctx: LumenCtx): boolean {
  const v1 = ctx.initial.images.find((i) => i.tags.includes(apiRef(V1)));
  const latest = ctx.world.images.find((i) => i.tags.includes(apiRef('latest')));
  return v1 !== undefined && latest?.id === v1.id;
}

/** A tag on the image says its commit: the short SHA or the full one. */
export const taggedWithCommit = (image: Image, short: string): boolean =>
  image.tags.includes(apiRef(short)) || image.tags.includes(apiRef(fullSha(short)));

/** An image built from `<sha>` tagged with its commit (short or full) exists. */
export const commitImage = (world: DockerWorld, short: string): Image | undefined =>
  builtFrom(world, short).find((i) => taggedWithCommit(i, short));

/** The clone's HEAD now. */
export const headOf = (world: DockerWorld): string | undefined => world.git?.repos[0]?.head;

/**
 * The commits of the clone's history (reachable from `HEAD`), full SHAs. A commit pushed but not
 * pulled is not in it yet: building before the pull is the challenge's "built without pulling".
 */
export function history(world: DockerWorld): string[] {
  const git = world.git;
  const out: string[] = [];
  let sha = headOf(world);
  while (sha !== undefined && git?.commits[sha] && !out.includes(sha)) {
    out.push(sha);
    sha = git.commits[sha]?.parent;
  }
  return out;
}

/** "Anyone who already wrote in Charla": a person's conversation is not empty (jump variants). */
export const wrote = (ctx: LumenCtx, person: string): boolean =>
  (ctx.transcript ?? []).some((e) => e.kind === 'message' && e.from === person);

/** A reference with its tag (`lumen-api` is `lumen-api:latest`), without Docker Hub's prefix. */
export const normalizeRef = (ref: string): string => withTag(ref);

// --- Lines -----------------------------------------------------------------------------------------

/** The events of the line whose `terminal.output` is at `index` (from its `shell.line`). */
export function lineEvents(ctx: LumenCtx, index: number): LumenEvent[] {
  const out: LumenEvent[] = [];
  for (let i = index - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (!e || e.type === 'terminal.output') break;
    out.unshift(e);
    if (e.type === 'shell.line') break;
  }
  return out;
}

/** The `shell.line` before the event at `index` (the line that ran it). */
export function lineOf(
  ctx: LumenCtx,
  index: number,
): Extract<LumenEvent, { type: 'shell.line' }> | undefined {
  for (let i = index; i >= 0; i--) {
    const e = ctx.events[i];
    if (e?.type === 'shell.line') return e;
    if (e?.type === 'terminal.output' && i !== index) return undefined;
  }
  return undefined;
}

/** Leading `NAME=value` words of a command: the variables set for that command only. */
function prefixVars(words: string[]): { vars: Record<string, string>; rest: string[] } {
  const vars: Record<string, string> = {};
  let i = 0;
  for (; i < words.length; i++) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(words[i] ?? '');
    if (!m) break;
    vars[m[1] ?? ''] = m[2] ?? '';
  }
  return { vars, rest: words.slice(i) };
}

/** Every `docker compose` call of a line, with the `API_TAG` set in front of it, if any. */
export function composeRuns(line: string): { call: ComposeCall; prefix?: string }[] {
  return rawWords(line).flatMap((words) => {
    const { vars, rest } = prefixVars(words);
    const call = composeCall(rest);
    if (!call) return [];
    return [{ call, ...('API_TAG' in vars ? { prefix: vars.API_TAG ?? '' } : {}) }];
  });
}

/** Every `docker …` call of a line, also after variables set in front (`A=b docker …`). */
export const dockerWords = dockerCalls;

/**
 * `API_TAG` exported in the SSH session before event `upTo` (`export API_TAG=…` on the server,
 * undone by `unset API_TAG` or a new `ssh` session): undefined if none.
 */
export function exportedTag(ctx: LumenCtx, upTo = ctx.events.length): string | undefined {
  let tag: string | undefined;
  for (const e of ctx.events.slice(0, upTo)) {
    if (e.type === 'ssh.connected') tag = undefined;
    if (e.type !== 'shell.line' || e.place !== 'server' || e.exitCode !== 0) continue;
    for (const words of rawWords(e.line)) {
      if (words[0] === 'unset' && words.includes('API_TAG')) tag = undefined;
      if (words[0] !== 'export') continue;
      for (const w of words.slice(1)) {
        const m = /^API_TAG=(.*)$/s.exec(w);
        if (m) tag = m[1] ?? '';
      }
    }
  }
  return tag;
}

/** `${API_TAG:-latest}`: the default also for an empty value. */
export const interpolated = (value: string | undefined): string =>
  value === undefined || value === '' ? 'latest' : value;

/** The services a Compose `up` touches among the API's image (named, or all of them). */
const API_SERVICES = ['api', 'worker', 'migrations'];
export const upTouchesApi = (call: ComposeCall): boolean =>
  call.sub === 'up' &&
  (call.services.length === 0 || call.services.some((s) => [...API_SERVICES, 'web'].includes(s)));

/**
 * The `lumen-api` reference a Compose call of the line would use: the variable in front, or the
 * one exported in the session, or what `.env` says (`envTag`).
 */
export const resolvedRef = (
  ctx: LumenCtx,
  run: { prefix?: string },
  envTag: string,
  upTo = ctx.events.length,
): string => apiRef(interpolated(run.prefix ?? exportedTag(ctx, upTo) ?? envTag));

// --- docker run, build, tag -------------------------------------------------------------------------

const RUN_VALUE_FLAGS = new Set([
  '--name',
  '-e',
  '--env',
  '--env-file',
  '--entrypoint',
  '-p',
  '--publish',
  '-v',
  '--volume',
  '-w',
  '--workdir',
  '-u',
  '--user',
  '--network',
  '--net',
  '-m',
  '--memory',
  '--memory-swap',
  '--restart',
  '-l',
  '--label',
  '-h',
  '--hostname',
  '--cpus',
  '--mount',
  '--platform',
  '--pull',
  '--add-host',
  '--stop-signal',
  '--stop-timeout',
]);

export interface RunCall {
  image: string;
  /** The command after the image. */
  command: string[];
  entrypoint?: string;
  rm: boolean;
  detach: boolean;
  interactive: boolean;
}

/** A `docker run` (or `docker container run`) read by meaning. */
export function runCall(argv: string[]): RunCall | null {
  const call = dockerCall(argv);
  if (!call || call.group !== '' || call.sub !== 'run') return null;
  const args = call.args;
  const out: RunCall = { image: '', command: [], rm: false, detach: false, interactive: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (a === '--') continue;
    if (!a.startsWith('-')) {
      out.image = a;
      out.command = args.slice(i + 1);
      break;
    }
    const [name = '', inline] = a.split(/=(.*)/s);
    if (name === '--rm') out.rm = true;
    else if (name === '--detach') out.detach = true;
    else if (name === '--interactive' || name === '--tty') out.interactive = true;
    else if (name === '--entrypoint') out.entrypoint = inline ?? args[++i] ?? '';
    else if (RUN_VALUE_FLAGS.has(name)) {
      if (inline === undefined) i++;
    } else if (/^-[a-zA-Z]+$/.test(a)) {
      if (a.includes('d')) out.detach = true;
      if (a.includes('i') || a.includes('t')) out.interactive = true;
    }
  }
  return out.image ? out : null;
}

/** `docker exec` options that take a value. */
const EXEC_VALUE_FLAGS = new Set(['-e', '--env', '--env-file', '-u', '--user', '-w', '--workdir']);

/**
 * A `docker exec` read as a look inside the container's image: the container runs from it, so
 * its `/app` and its libraries are the image's. Undefined for a container that is not there.
 */
export function execCall(world: DockerWorld, argv: string[]): RunCall | null {
  const call = dockerCall(argv);
  if (!call || call.group !== '' || call.sub !== 'exec') return null;
  const args = call.args;
  let interactive = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (!a.startsWith('-')) {
      const container = world.containers.find((c) => c.name === a || c.id.startsWith(a));
      if (!container) return null;
      return {
        image: container.image,
        command: args.slice(i + 1),
        rm: false,
        detach: false,
        interactive,
      };
    }
    const [name = '', inline] = a.split(/=(.*)/s);
    if (name === '--interactive' || name === '--tty') interactive = true;
    else if (EXEC_VALUE_FLAGS.has(name)) {
      if (inline === undefined) i++;
    } else if (/^-[a-zA-Z]+$/.test(a) && (a.includes('i') || a.includes('t'))) interactive = true;
  }
  return null;
}

/** A `docker run`, or a `docker exec` into a container (its image), read by meaning. */
const lookCall = (world: DockerWorld, argv: string[]): RunCall | null =>
  runCall(argv) ?? execCall(world, argv);

export interface BuildCall {
  tags: string[];
  noCache: boolean;
  /** The context operand as typed (`.`, `/srv/build/lumen/api`). */
  context?: string;
}

/** `docker build`, `docker buildx build`, `docker image build`, read by meaning. */
export function buildCall(argv: string[]): BuildCall | null {
  if (argv[0] !== 'docker') return null;
  let rest = argv.slice(1);
  if (rest[0] === 'buildx' || rest[0] === 'image') rest = rest.slice(1);
  if (rest[0] !== 'build' && rest[0] !== 'b') return null;
  const args = rest.slice(1);
  // `docker build -h` prints the help and builds nothing.
  if (args.some((a) => a === '-h' || a === '--help')) return null;
  const out: BuildCall = { tags: [], noCache: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    const [name = '', inline] = a.split(/=(.*)/s);
    if (name === '-t' || name === '--tag') out.tags.push(inline ?? args[++i] ?? '');
    else if (/^-t.+/.test(a)) out.tags.push(a.slice(2));
    else if (name === '--no-cache') out.noCache = inline !== 'false';
    else if (
      ['-f', '--file', '--progress', '--build-arg', '--target', '--platform'].includes(name)
    ) {
      if (inline === undefined) i++;
    } else if (!a.startsWith('-')) out.context = a;
  }
  return out;
}

/** `docker tag SRC TARGET` (or `docker image tag`). */
export function tagCall(argv: string[]): { source: string; target: string } | null {
  const call = dockerCall(argv);
  if (!call || call.sub !== 'tag' || (call.group !== '' && call.group !== 'image')) return null;
  const [source, target] = call.operands;
  return source !== undefined && target !== undefined ? { source, target } : null;
}

/** `lumen-api:<sha>` with `<sha>` a commit of the clone's history (short or full): its full SHA. */
export function commitTag(world: DockerWorld, ref: string): string | undefined {
  const m = /^(?:docker\.io\/library\/)?lumen-api:([0-9a-f]{7,40})$/.exec(ref);
  if (!m) return undefined;
  const sha = m[1] ?? '';
  return history(world).find((full) => full.startsWith(sha));
}

/** A tag that moves `lumen-api:latest` (`-t lumen-api`, `-t lumen-api:latest`). */
export const movesLatest = (ref: string): boolean =>
  /^(?:docker\.io\/library\/)?lumen-api(?::latest)?$/.test(ref);

// --- Looks inside an image ---------------------------------------------------------------------

export interface Inside {
  index: number;
  /** The reference the run named. */
  ref: string;
  /** The image it resolves to now (undefined once removed). */
  image: Image | undefined;
  /** The output listed `/app` (an `ls` of it, or of the working directory, which is `/app`). */
  listed: boolean;
  /** That `ls` showed dotfiles (`-a`/`-A`). */
  all: boolean;
  /** `.env` was on screen: in the listing, or its content printed. */
  env: boolean;
  /** The content of Lucía's August `.env` was printed (a line with a value). */
  envRead: boolean;
  /** The words of what ran inside. */
  words: string[];
  /** `dbpool-lite`'s version on screen (`npm ls`, or its `package.json`). */
  dbpool?: string;
  /** `npm ls` without a package name, or with one. */
  text: string;
}

/** The words of what ran inside: the entrypoint and the command, through `sh -c '…'`. */
function innerWords(words: string[]): string[] {
  if ((words[0] === 'sh' || words[0] === 'ash' || words[0] === 'bash') && words[1] === '-c') {
    return rawWords(words[2] ?? '').flat();
  }
  return words;
}

/** An `ls` in the words lists `/app` (the run's working directory, `cwd`). */
function lsOfApp(words: string[], cwd: string): { listed: boolean; all: boolean } {
  const at = words.indexOf('ls');
  if (at === -1) return { listed: false, all: false };
  const args = words.slice(at + 1);
  const flags = args.filter((a) => a.startsWith('-'));
  const paths = args.filter((a) => !a.startsWith('-'));
  const all = flags.some((f) => /^-[a-zA-Z]*[aA]/.test(f) || f === '--all' || f === '--almost-all');
  const isApp = (p: string) =>
    ['/app', '/app/'].includes(p) || (cwd === '/app' && ['.', './'].includes(p));
  return { listed: paths.length === 0 ? cwd === '/app' : paths.some(isApp), all };
}

/** The interactive `docker run` or `docker exec` whose shell a container line at `index` ran in. */
function sessionRun(ctx: LumenCtx, index: number): RunCall | undefined {
  for (let i = index - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (e?.type !== 'command.executed') continue;
    const run = lookCall(ctx.world, e.argv);
    if (run?.interactive) return run;
    if (dockerCall(e.argv)?.sub === 'exec') return undefined;
  }
  return undefined;
}

/** A line with a value of Lucía's August `.env` (`DB_PASSWORD=…`) is on screen. */
export const showsStrayEnv = (text: string): boolean =>
  STRAY_ENV.split('\n').some((l) => l.includes('=demo-') && text.includes(l));

/** What a `terminal.output` at `index` showed of an image's inside, if it was a look inside. */
export function insideAt(ctx: LumenCtx, index: number): Inside | null {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output' || e.line === null) return null;
  const events = lineEvents(ctx, index);
  const line = events.find((x) => x.type === 'shell.line');
  let run: RunCall | undefined;
  let words: string[];
  let cwd = '/app';
  const command = events.find(
    (x): x is Extract<LumenEvent, { type: 'command.executed' }> =>
      x.type === 'command.executed' && lookCall(ctx.world, x.argv) !== null,
  );
  if (command) {
    run = lookCall(ctx.world, command.argv) ?? undefined;
    words = innerWords([...(run?.entrypoint ? [run.entrypoint] : []), ...(run?.command ?? [])]);
  } else if (line?.type === 'shell.line' && line.place === 'container') {
    run = sessionRun(ctx, index);
    words = rawWords(line.line).flat();
    cwd = line.cwd;
  } else return null;
  if (!run) return null;
  const text = printed(e);
  const ls = lsOfApp(words, cwd);
  const listedEnv = ls.listed && /(^|\s)\.env(\s|$)/m.test(text);
  const envRead = showsStrayEnv(text);
  const printedEnv = envRead || text.includes(STRAY_ENV.split('\n')[0] ?? '\u0000');
  const version =
    /dbpool-lite@(\d+\.\d+\.\d+)/.exec(text)?.[1] ??
    (words.some((w) => w.includes('dbpool-lite/package.json'))
      ? /"version":\s*"(\d+\.\d+\.\d+)"/.exec(text)?.[1]
      : undefined);
  return {
    index,
    ref: run.image,
    image: resolveImage(ctx.world, run.image),
    listed: ls.listed,
    all: ls.all,
    env: listedEnv || printedEnv,
    envRead,
    words,
    ...(version !== undefined ? { dbpool: version } : {}),
    text,
  };
}

/** Every look inside an image from event `from` on. */
export function looksInside(ctx: LumenCtx, from = 0): Inside[] {
  const out: Inside[] = [];
  for (let i = from; i < ctx.events.length; i++) {
    const found = insideAt(ctx, i);
    if (found) out.push(found);
  }
  return out;
}

/** The repository a run named is `lumen-api` (any tag, or an ID of one of its images). */
export const isApiRun = (inside: Inside): boolean =>
  inside.ref.replace(/^docker\.io\/library\//, '').split(':')[0] === REPO ||
  (inside.image?.tags.some((t) => t.startsWith(`${REPO}:`)) ?? false) ||
  inside.image?.origin?.context === API_DIR;

/** The `.env` was seen inside an image built from b81e4d7 (only those have it). */
export const sawEnvInside = (ctx: LumenCtx, from = 0): boolean =>
  looksInside(ctx, from).some(
    (l) => l.env && isApiRun(l) && (l.image === undefined || isBuiltFrom(l.image, A_SHA)),
  );

/** "Looked inside" an image built from `short` since `from`: a listing of `/app` on screen. */
export const lookedInsideOf = (ctx: LumenCtx, short: string, from = 0): boolean =>
  looksInside(ctx, from).some((l) => (l.listed || l.env) && isBuiltFrom(l.image, short));

/**
 * "Seen without the `.env`" (v0.19): a listing of `/app` with its dotfiles and no `.env`, or a
 * read of `/app/.env` that failed, inside an image built from `short`, since `from`.
 */
export const seenWithoutEnv = (ctx: LumenCtx, short: string, from = 0): boolean =>
  looksInside(ctx, from).some(
    (l) =>
      isBuiltFrom(l.image, short) &&
      !l.env &&
      ((l.listed && l.all) ||
        (l.words.some((w) => /^((\/app|\.)\/)?\.env$/.test(w)) &&
          l.text.includes('No such file or directory'))),
  );

/** `dbpool-lite`'s version seen inside an image matching `which` since `from`. */
export const sawDbpool = (
  ctx: LumenCtx,
  which: (image: Image | undefined) => boolean,
  from = 0,
): string | undefined => looksInside(ctx, from).find((l) => l.dbpool && which(l.image))?.dbpool;

// --- docker history -------------------------------------------------------------------------------

/** A successful `docker history` of an image matching `which`, in the act or the mission. */
export function ranHistory(
  ctx: LumenCtx,
  which: (image: Image | undefined) => boolean,
  from = 0,
): boolean {
  return ctx.events.slice(from).some((e) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
    const call = dockerCall(e.argv);
    if (!call || call.sub !== 'history' || (call.group !== '' && call.group !== 'image'))
      return false;
    const ref = call.operands[0];
    return ref !== undefined && which(resolveImage(ctx.world, ref));
  });
}

// --- Compose and the API in production --------------------------------------------------------------

const serviceOf = (c: Container) => c.config.labels['com.docker.compose.service'];
const projectOf = (c: Container) => c.config.labels['com.docker.compose.project'];

/**
 * "API deployed with `<tag>`": `lumen-api` and `lumen-worker` running, created by Compose for
 * project `lumen` (services `api` and `worker`), from `lumen-api:<tag>`.
 */
export function deployedWith(world: DockerWorld, tag: string): boolean {
  return [
    [API, 'api'],
    [WORKER, 'worker'],
  ].every(([name, service]) => {
    const c = world.containers.find((x) => x.name === name);
    return (
      c !== undefined &&
      c.state.status === 'running' &&
      projectOf(c) === PROJECT &&
      serviceOf(c) === service &&
      c.image === apiRef(tag)
    );
  });
}

/** The tag the API's container runs (its `Config.Image`), if it is a `lumen-api` one. */
export const apiTagOf = (world: DockerWorld, name = API): string | undefined => {
  const image = world.containers.find((c) => c.name === name)?.image ?? '';
  return image.startsWith(`${REPO}:`) ? image.slice(REPO.length + 1) : undefined;
};

/** The output at `index` showed `lumen-api` as `unhealthy` (Compose's line, a listing, an inspect). */
export function showedUnhealthy(ctx: LumenCtx, index: number): boolean {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output') return false;
  const text = printed(e);
  if (text.includes(`container ${API} is unhealthy`)) return true;
  if (e.line === null) return false;
  return lineLooks(ctx, index).some((l) => {
    if (listingShows(l, '.Status')) {
      return text.split('\n').some((row) => row.includes(API) && row.includes('(unhealthy)'));
    }
    return l.kind === 'inspect' && names(l, API) && /unhealthy/.test(text);
  });
}

/** The output at `index` is the API's logs (a `docker logs`, `compose logs api`, a follow). */
export function isApiLogs(ctx: LumenCtx, index: number): boolean {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output') return false;
  if (e.line === null) return true;
  return dockerWords(e.line).some((w) => logsOf(w, ctx.world, API) || composeLogsOf(w, 'api'));
}

export const ECONNREFUSED = 'connect ECONNREFUSED 127.0.0.1:3306';

/** The API's logs showed v2's `ECONNREFUSED` at `index`. */
export const showedRefused = (ctx: LumenCtx, index: number): boolean =>
  isApiLogs(ctx, index) && printed(ctx.events[index] as LumenEvent).includes(ECONNREFUSED);

/** A read of `/srv/lumen/.env` (`cat`, `grep`…) at `index`. */
export const readEnvAt = (e: LumenEvent): boolean => readsFile(e, `${PROJECT_DIR}/.env`);

/** All the text a `terminal.output` showed, raw (for callers that need the colors). */
export { shown };
