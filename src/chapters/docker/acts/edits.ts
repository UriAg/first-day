/**
 * The user edits and deploys (script, section 0, "The user edits and deploys; fewer questions",
 * D250–D259): what every act shares to check an edit of `/srv/lumen/.env` or `compose.yaml` by
 * value, on the parsed file, to react to the common mistakes, and to stop an `up` that would take
 * the evidence away.
 *
 * - Files as values: `fileOn`, `composeNow`, `fileServices`, `composeValue`, `sizeOf`, `envNow`,
 *   `envValue`, `composeError`, `resolvedImage`, `matchesFile`.
 * - Saves: `isSave`, `lastSave`, `upSince`.
 * - Reactions: `brokenFile`, `emptyVariable`, `savedNotApplied`, `wrongService`, `wrongLevel`.
 * - Plans: `planOf`, `wouldRecreate`, `evidenceGuard`.
 *
 * A question the user's own work already answers is withdrawn with the engine's `Question.skip`.
 */
import type { Guard, Reaction } from '../../../engine';
import {
  asMap,
  composeFileError,
  composePlan,
  composeServices,
  createMachine,
  parseDotenv,
  parseYaml,
  ramInBytes,
  run,
  serviceContainer,
  type ComposePlanStep,
  type DockerWorld,
  type Machine,
  type ServiceModel,
  type Yaml,
  type YamlMap,
} from '../../../simulators/docker';
import { createShell, normalizePath, parse, simulatorMessage } from '../../../simulators/shell';
import { lumenBuildHooks } from '../apps/build';
import { lumenBehaviors } from '../apps/lumen';
import { lucia, type LumenEvent } from '../events';
import { COMPOSE_PATH, ENV_PATH, readFile } from '../world/effects';
import { missionStart, type LumenCtx } from './incident';
import { composeCall, dockerCalls, rawWords, unwrapSsh, withoutSudo, wordText } from './lines';
import { PROJECT, PROJECT_DIR } from './look';
import {
  hostAt,
  hostKey,
  serverView,
  serversOf,
  targetHost,
  terminalCwd,
  type HostKey,
} from './servers';

type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

const HOME = '/home/dev';
export const EDITORS = ['nano', 'vi', 'vim'];
/** The two files the user edits, in every act and on both servers. */
export const PROJECT_FILES = [ENV_PATH, COMPOSE_PATH];

// --- The files as values --------------------------------------------------------------------------

/** A file's text on a server now (undefined: no such file, or no such server). */
export function fileOn(ctx: LumenCtx, path: string, host: HostKey = 'prod'): string | undefined {
  const fs = serverView(ctx, host)?.fs;
  return fs ? readFile(fs, path) : undefined;
}

/** `/srv/lumen/compose.yaml` now. */
export const composeNow = (ctx: LumenCtx, host: HostKey = 'prod'): string | undefined =>
  fileOn(ctx, COMPOSE_PATH, host);

const servicesCache = new Map<string, YamlMap | null>();
/** A compose file's services as Compose reads them, or null when Compose refuses the file. */
export function fileServices(content: string | undefined): YamlMap | null {
  if (content === undefined) return null;
  let services = servicesCache.get(content);
  if (services === undefined) {
    services =
      composeFileError(COMPOSE_PATH, content) === undefined
        ? asMap(asMap(parseYaml(content)).services)
        : null;
    if (servicesCache.size > 64) servicesCache.clear();
    servicesCache.set(content, services);
  }
  return services;
}

const at = (doc: Yaml | undefined, path: string[]): Yaml | undefined =>
  path.reduce<Yaml | undefined>((node, key) => asMap(node)[key], doc);

/**
 * The value at a path of `compose.yaml` as written (`['services', 'worker', 'mem_limit']`,
 * `['name']`), or undefined: not there, or Compose cannot read the file.
 */
export function composeValue(
  ctx: LumenCtx,
  path: string[],
  host: HostKey = 'prod',
): Yaml | undefined {
  const content = composeNow(ctx, host);
  return content !== undefined && fileServices(content) ? at(parseYaml(content), path) : undefined;
}

/** A size as Compose reads it: `1g`, `1024m`, `1gb` and `1073741824` are the same. */
export const sizeOf = (v: unknown): number | undefined =>
  v === undefined || v === null ? undefined : ramInBytes(String(v));

/** The variables of `/srv/lumen/.env` now, as Compose reads them. */
export const envNow = (ctx: LumenCtx, host: HostKey = 'prod'): Record<string, string> =>
  parseDotenv(fileOn(ctx, ENV_PATH, host) ?? '');

/** A variable of `.env` (undefined: missing; '': empty). */
export const envValue = (ctx: LumenCtx, key: string, host: HostKey = 'prod'): string | undefined =>
  envNow(ctx, host)[key];

/** `API_TAG` in `.env`, if it has a value. */
export const envFileTag = (ctx: LumenCtx, host: HostKey = 'prod'): string | undefined =>
  envValue(ctx, 'API_TAG', host) || undefined;

/** The project's services with `.env` filled in, without the shell's variables. */
export function resolvedServices(ctx: LumenCtx, host: HostKey = 'prod'): ServiceModel[] {
  const content = composeNow(ctx, host);
  if (content === undefined || !fileServices(content)) return [];
  return composeServices(PROJECT, content, envNow(ctx, host), PROJECT_DIR).services;
}

/** The image a service asks for: `compose.yaml` with `.env`, never a shell override. */
export function resolvedImage(
  ctx: LumenCtx,
  service: string,
  host: HostKey = 'prod',
): string | undefined {
  const image = resolvedServices(ctx, host).find((s) => s.name === service)?.config.image;
  return typeof image === 'string' ? image : undefined;
}

/**
 * The service's container runs what the files say: Compose's config hash and the image's ID, as
 * `up` compares them.
 */
export function matchesFile(ctx: LumenCtx, service: string, host: HostKey = 'prod'): boolean {
  const world = serverView(ctx, host)?.world;
  const model = resolvedServices(ctx, host).find((s) => s.name === service);
  const container = world && serviceContainer(world, PROJECT, service);
  if (!world || !model || !container) return false;
  const image = world.images.find((i) => i.tags.includes(String(model.config.image)));
  return (
    container.state.status === 'running' &&
    container.config.labels['com.docker.compose.config-hash'] === model.hash &&
    image?.id === container.imageId
  );
}

// --- The server as a machine ------------------------------------------------------------------------

/** A server as a machine that can run a line without touching anything (every run is pure). */
function machineOn(ctx: LumenCtx, host: HostKey, cwd: string): Machine | undefined {
  const view = serverView(ctx, host);
  if (!view) return undefined;
  const terminal = serversOf(ctx.world)?.terminal;
  const shell = createShell({
    user: 'dev',
    host: host === 'prod' ? 'prod-01' : 'staging-01',
    home: HOME,
    fs: view.fs,
    cwd,
  });
  const env = terminal?.host === host ? terminal.env : undefined;
  return createMachine(
    env ? { ...shell, env: { ...shell.env, ...env } } : shell,
    view.world,
    lumenBehaviors,
    lumenBuildHooks,
  );
}

const errorCache = new Map<string, string | undefined>();
/**
 * What Compose answers when it cannot use the project's files (`docker compose config`'s own
 * error), or undefined when it can. The simulator's «not available» messages are not an error of
 * the file.
 */
export function composeError(ctx: LumenCtx, host: HostKey = 'prod'): string | undefined {
  const key = `${composeNow(ctx, host) ?? '\0'}\0${fileOn(ctx, ENV_PATH, host) ?? '\0'}`;
  if (errorCache.has(key)) return errorCache.get(key);
  const machine = machineOn(ctx, host, PROJECT_DIR);
  if (!machine) return undefined;
  const result = run(machine, 'docker compose config -q', {}, { tty: false });
  const text = result.output
    .filter((c) => c.stream === 'stderr')
    .map((c) => c.text)
    .join('')
    .trim();
  const error = result.exitCode === 0 || text.startsWith('simulador:') ? undefined : text;
  if (errorCache.size > 64) errorCache.clear();
  errorCache.set(key, error);
  return error;
}

// --- Saves ------------------------------------------------------------------------------------------

/** This event saved the file (from the editor or with a redirection), on that server. */
export const isSave = (
  e: LumenEvent,
  path: string | string[] = COMPOSE_PATH,
  host?: HostKey,
): boolean =>
  e.type === 'file.saved' &&
  e.place === 'server' &&
  (typeof path === 'string' ? e.path === path : path.includes(e.path)) &&
  (host === undefined || (hostKey(e.host) ?? 'prod') === host);

/** The index of the last save of the file (default: `compose.yaml`, in this mission), or -1. */
export function lastSave(
  ctx: LumenCtx,
  {
    path = COMPOSE_PATH,
    host = 'prod',
    from = missionStart(ctx),
  }: { path?: string | string[]; host?: HostKey; from?: number } = {},
): number {
  return ctx.events.findLastIndex((e, i) => i >= from && isSave(e, path, host));
}

/** A `docker compose up` ran on that server after the event at `index`. */
export const upSince = (ctx: LumenCtx, index: number, host: HostKey = 'prod'): boolean =>
  ctx.events.some(
    (e, i) =>
      i > index &&
      e.type === 'command.executed' &&
      composeCall(e.argv)?.sub === 'up' &&
      (hostAt(ctx, i) ?? 'prod') === host,
  );

/** The line opens the file in an editor (which counts as reading it). */
export const opensInEditor = (line: string, cwd: string, path: string): boolean =>
  rawWords(line).some((w) => {
    const words = withoutSudo(w);
    return (
      EDITORS.includes(words[0] ?? '') &&
      words.slice(1).some((a) => normalizePath(a, cwd, HOME) === path)
    );
  });

// --- The common reactions (once per mission each) --------------------------------------------------

const hostOfSave = (e: LumenEvent | undefined): HostKey =>
  (e?.type === 'file.saved' ? hostKey(e.host) : undefined) ?? 'prod';

/** Saving a project file Compose cannot use. Act-wide. */
export const brokenFile: LumenReaction = {
  id: 'project-file-broken',
  once: 'mission',
  when: (e, ctx) => isSave(e, PROJECT_FILES) && composeError(ctx, hostOfSave(e)) !== undefined,
  say: [
    lucia(
      'Ese archivo así no lo lee Compose. Desde `/srv/lumen`, `docker compose config` te dice qué no entiende, y dónde.',
    ),
  ],
};

/** The variables `compose.yaml` takes from `.env` without a default that have no value now. */
export function emptyVariables(ctx: LumenCtx, host: HostKey = 'prod'): string[] {
  const services = fileServices(composeNow(ctx, host));
  if (!services) return [];
  const env = envNow(ctx, host);
  const used = [
    ...JSON.stringify(services)
      .replace(/\$\$/g, '')
      .matchAll(/\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)/g),
  ].map((m) => m[1] ?? m[2] ?? '');
  return [...new Set(used)].filter((name) => !env[name]);
}

/**
 * Saving a project file that leaves a variable in use without a value. Act-wide; `except`: the
 * ones the act has its own lines for (`API_TAG` always; Act 2's two secrets).
 */
export function emptyVariable(except: string[] = []): LumenReaction {
  const empty = (ctx: LumenCtx, e: LumenEvent | undefined) =>
    emptyVariables(ctx, hostOfSave(e)).filter((v) => v !== 'API_TAG' && !except.includes(v));
  return {
    id: 'project-variable-empty',
    once: 'mission',
    when: (e, ctx) => isSave(e, PROJECT_FILES) && empty(ctx, e).length > 0,
    say: (ctx, e) => [
      lucia(`Ojo: en el \`.env\` quedó \`${empty(ctx, e)[0] ?? ''}\` sin valor. ¿Quién la usa?`),
    ],
  };
}

/**
 * Saved, not applied: 30 s after a correct save, with no `up` since and the containers different
 * from the file. Another save starts the wait over; the deploy cancels it.
 *
 * `ready`: the saved file is the one the mission wants. `applied`: by default, the services'
 * containers match the file. `from`: where saves count from (default: this mission; 0: the act).
 */
export function savedNotApplied({
  id,
  ready,
  services = [],
  applied = (ctx) => services.every((s) => matchesFile(ctx, s, host)),
  path = PROJECT_FILES,
  host = 'prod',
  from,
  say = [lucia('El archivo ya lo dice. ¿Y el contenedor?')],
}: {
  id: string;
  ready: (ctx: LumenCtx) => boolean;
  services?: string[];
  applied?: (ctx: LumenCtx) => boolean;
  path?: string | string[];
  host?: HostKey;
  from?: number;
  say?: LumenReaction['say'];
}): LumenReaction {
  const saved = (ctx: LumenCtx) =>
    lastSave(ctx, { path, host, ...(from !== undefined ? { from } : {}) });
  return {
    id,
    once: 'mission',
    holds: (ctx) => {
      const index = saved(ctx);
      return index >= 0 && !upSince(ctx, index, host) && ready(ctx) && !applied(ctx);
    },
    since: saved,
    for: 30_000,
    say,
  };
}

/** Wrong service, on save: `which` names the service the edit landed in, when it is not the one. */
export const wrongService = (
  id: string,
  which: (ctx: LumenCtx) => string | undefined,
  { path = COMPOSE_PATH, host = 'prod' }: { path?: string; host?: HostKey } = {},
): LumenReaction => ({
  id,
  once: 'mission',
  when: (e, ctx) => isSave(e, path, host) && which(ctx) !== undefined,
  say: (ctx) => [lucia(`Eso quedó en \`${which(ctx) ?? ''}\`. ¿Es el que tenía que cambiar?`)],
});

/** Every path of a YAML document where `key` is. */
export function pathsOf(node: Yaml | undefined, key: string, prefix: string[] = []): string[][] {
  if (Array.isArray(node)) return node.flatMap((v, i) => pathsOf(v, key, [...prefix, String(i)]));
  return Object.entries(asMap(node)).flatMap(([k, v]) => [
    ...(k === key ? [[...prefix, k]] : []),
    ...pathsOf(v, key, [...prefix, k]),
  ]);
}

/**
 * The service has no `key`, and the file has one that hangs from something that is not a service
 * (the root, `environment`…). Read from the YAML alone: Compose may refuse the file for it.
 */
export function misplacedKey(content: string | undefined, service: string, key: string): boolean {
  let doc: Yaml;
  try {
    doc = parseYaml(content ?? '');
  } catch {
    return false;
  }
  return (
    at(doc, ['services', service, key]) === undefined &&
    pathsOf(doc, key).some((p) => !(p.length === 3 && p[0] === 'services'))
  );
}

const COMPOSE_ERROR = new RegExp(
  `(failed to parse|validating) ${COMPOSE_PATH.replace(/[./]/g, '\\$&')}:`,
);

/** Some of Compose's errors carry no file name (`services.name must be a mapping`). */
const showsError = (text: string, error: string | undefined): boolean =>
  COMPOSE_ERROR.test(text) || (error !== undefined && text.includes(error));

/** The Terminal just showed Compose's error for the server's file. */
export const showsComposeError = (e: LumenEvent, ctx: LumenCtx, host: HostKey = 'prod'): boolean =>
  e.type === 'terminal.output' &&
  (hostAt(ctx, ctx.events.length - 1) ?? 'prod') === host &&
  showsError(e.chunks.map((c) => c.text).join(''), composeError(ctx, host));

/**
 * Wrong level: `misplaced` (see `misplacedKey`) says the line hangs from something else. If the
 * file is still valid, on save; if Compose refuses it, once the user saw Compose's error.
 */
export const wrongLevel = (
  id: string,
  misplaced: (ctx: LumenCtx) => boolean,
  host: HostKey = 'prod',
): LumenReaction => ({
  id,
  once: 'mission',
  when: (e, ctx) =>
    (isSave(e, COMPOSE_PATH, host)
      ? composeError(ctx, host) === undefined
      : showsComposeError(e, ctx, host)) && misplaced(ctx),
  say: [
    lucia(
      'Fijate de qué cuelga esa línea: en YAML, los espacios del principio deciden de quién es.',
    ),
  ],
});

/** Edited before being asked: said instead of the ask. */
export const ALREADY_EDITED = 'Veo que ya lo cambiaste 👌';

// --- What an `up` would do -------------------------------------------------------------------------

/** The line as the server's shell gets it (a one-shot `ssh prod-01 …` sends its arguments). */
function onServer(line: string, ctx: LumenCtx): { line: string; cwd: string } {
  if (serversOf(ctx.world)?.terminal.host !== undefined) return { line, cwd: terminalCwd(ctx) };
  const parsed = parse(line);
  const commands = parsed.ok ? parsed.items.flatMap((i) => i.pipeline.commands) : [];
  const sent = commands.map((c) => c.words.map(wordText)).filter((w) => w[0] === 'ssh');
  if (sent.length === 0) return { line, cwd: HOME };
  return { line: sent.map((w) => unwrapSsh(w).join(' ')).join('; '), cwd: HOME };
}

/**
 * What a line with a `docker compose up` (or `create`) would do to the Compose services of the
 * server it runs on, without running it. Empty for any other line.
 */
export function planOf(line: string, ctx: LumenCtx): ComposePlanStep[] {
  const host = targetHost(line, ctx);
  const sent = onServer(line, ctx);
  const deploys = dockerCalls(sent.line).some((w) =>
    ['up', 'create'].includes(composeCall(w)?.sub ?? ''),
  );
  const machine = host && deploys ? machineOn(ctx, host, sent.cwd) : undefined;
  return machine ? composePlan(machine, sent.line) : [];
}

/** The line would recreate one of these services of project `lumen` on that server. */
export const wouldRecreate = (
  line: string,
  ctx: LumenCtx,
  services: string | string[],
  host: HostKey = 'prod',
): boolean =>
  targetHost(line, ctx) === host &&
  planOf(line, ctx).some(
    (s) =>
      s.project === PROJECT && s.action === 'recreate' && [services].flat().includes(s.service),
  );

/** What Lucía says when the evidence guard stops an `up`. */
export const EVIDENCE_LINE =
  '¡Pará! El cambio puede estar bien, pero si lo recreás ahora se va la evidencia. Primero, qué pasó.';
/** What the Terminal prints when Lucía stops a line (outside the story). */
export const STOPPED = simulatorMessage('Lucía te frenó antes de que corriera: no se ejecutó.');

/**
 * The evidence guard (D250): until the cause is found, an `up` whose plan would recreate the
 * container under investigation does not run. `missions`: where it applies (for an act-wide
 * guard; missing: wherever it is listed). `also`: other lines that would take it away.
 */
export const evidenceGuard = ({
  id,
  service,
  host = 'prod',
  missions,
  also,
}: {
  id: string;
  service: string;
  host?: HostKey;
  missions?: string[];
  also?: (line: string, ctx: LumenCtx) => boolean;
}): LumenGuard => ({
  id,
  matches: (line, ctx) =>
    (!missions || (ctx.mission !== undefined && missions.includes(ctx.mission))) &&
    (wouldRecreate(line, ctx, service, host) || (also?.(line, ctx) ?? false)),
  say: [lucia(EVIDENCE_LINE)],
  notice: STOPPED,
});
