/**
 * What a docker command looked at, read by meaning (script: "Act 1 conventions (engine)"):
 * aliases count as the short form, containers can be named by name, full ID or a unique ID
 * prefix, flags go in any order, and `docker compose ps|logs|exec <service>` against project
 * `lumen` counts like `docker ps|logs|exec` on that service's container.
 */
import { happened, type Ctx } from '../../../engine';
import {
  dockerArgs,
  parseFlags,
  type CommandEvent,
  type CommandSpec,
  type Container,
  type DockerWorld,
  type ParsedFlags,
} from '../../../simulators/docker';
import { normalizePath } from '../../../simulators/shell';
import type { LumenCondition, LumenEvent } from '../events';

export const PROJECT = 'lumen';
export const PROJECT_DIR = '/srv/lumen';
const HOME = '/home/dev';

export type LookKind =
  | 'ps'
  | 'images'
  | 'inspect'
  | 'logs'
  | 'exec'
  | 'compose ps'
  | 'compose ls'
  | 'compose logs'
  | 'compose exec'
  | 'compose config';

export interface Look {
  /** `docker compose logs` counts as `logs` in `kind`; `compose` says it was Compose. */
  kind: LookKind;
  flags: ParsedFlags;
  operands: string[];
  /** Names of the containers it named (resolved), or every container of the service(s). */
  containers: string[];
  /** For Compose: the project it ran against, if it could be resolved. */
  project?: string | undefined;
  /** For `exec`: the command run inside the container. */
  command: string[];
  event: CommandEvent;
}

const spec = (path: string, flags: CommandSpec['flags'], interspersed = true): CommandSpec => ({
  path,
  flags,
  interspersed,
});

const SPECS: Record<LookKind, CommandSpec> = {
  ps: spec('docker ps', [
    { long: 'all', short: 'a' },
    { long: 'quiet', short: 'q' },
    { long: 'no-trunc' },
    { long: 'format', value: true },
    { long: 'filter', short: 'f', value: true },
    { long: 'last', short: 'n', value: true },
    { long: 'latest', short: 'l' },
    { long: 'size', short: 's' },
  ]),
  images: spec('docker images', [
    { long: 'all', short: 'a' },
    { long: 'quiet', short: 'q' },
    { long: 'no-trunc' },
    { long: 'digests' },
    { long: 'format', value: true },
    { long: 'filter', short: 'f', value: true },
  ]),
  inspect: spec('docker inspect', [
    { long: 'format', short: 'f', value: true },
    { long: 'type', value: true },
    { long: 'size', short: 's' },
  ]),
  logs: spec('docker logs', [
    { long: 'follow', short: 'f' },
    { long: 'tail', short: 'n', value: true },
    { long: 'since', value: true },
    { long: 'until', value: true },
    { long: 'timestamps', short: 't' },
    { long: 'details' },
  ]),
  exec: spec(
    'docker exec',
    [
      { long: 'interactive', short: 'i' },
      { long: 'tty', short: 't' },
      { long: 'user', short: 'u', value: true },
      { long: 'workdir', short: 'w', value: true },
      { long: 'env', short: 'e', value: true },
      { long: 'env-file', value: true },
      { long: 'detach', short: 'd' },
      { long: 'detach-keys', value: true },
      { long: 'privileged' },
    ],
    false,
  ),
  'compose ps': spec('docker compose ps', [
    { long: 'all', short: 'a' },
    { long: 'quiet', short: 'q' },
    { long: 'services' },
    { long: 'format', value: true },
    { long: 'no-trunc' },
    { long: 'filter', value: true },
    { long: 'status', value: true },
    { long: 'orphans' },
  ]),
  'compose ls': spec('docker compose ls', [
    { long: 'all', short: 'a' },
    { long: 'quiet', short: 'q' },
    { long: 'format', value: true },
    { long: 'filter', value: true },
  ]),
  'compose logs': spec('docker compose logs', [
    { long: 'follow', short: 'f' },
    { long: 'tail', short: 'n', value: true },
    { long: 'since', value: true },
    { long: 'until', value: true },
    { long: 'timestamps', short: 't' },
    { long: 'no-color' },
    { long: 'no-log-prefix' },
    { long: 'index', value: true },
  ]),
  'compose exec': spec(
    'docker compose exec',
    [
      { long: 'detach', short: 'd' },
      { long: 'env', short: 'e', value: true },
      { long: 'index', value: true },
      { long: 'privileged' },
      { long: 'user', short: 'u', value: true },
      { long: 'workdir', short: 'w', value: true },
      { long: 'no-TTY', short: 'T' },
      { long: 'interactive', short: 'i' },
      { long: 'tty', short: 't' },
    ],
    false,
  ),
  'compose config': spec('docker compose config', [
    { long: 'quiet', short: 'q' },
    { long: 'services' },
    { long: 'volumes' },
    { long: 'images' },
    { long: 'profiles' },
    { long: 'format', value: true },
    { long: 'output', short: 'o', value: true },
    { long: 'no-interpolate' },
    { long: 'no-normalize' },
    { long: 'resolve-image-digests' },
  ]),
};

/** Global `docker compose` options that take a value. */
const COMPOSE_GLOBAL_VALUES = new Set([
  'p',
  'project-name',
  'f',
  'file',
  'project-directory',
  'env-file',
  'profile',
  'ansi',
  'progress',
  'parallel',
]);

/** A container by name, full ID or unique ID prefix (as Docker resolves it). */
export function resolveContainer(world: DockerWorld, ref: string): Container | undefined {
  const name = ref.replace(/^\//, '');
  const byName = world.containers.find((c) => c.name === name);
  if (byName) return byName;
  if (!/^[0-9a-f]+$/.test(ref)) return undefined;
  const matches = world.containers.filter((c) => c.id.startsWith(ref));
  return matches.length === 1 ? matches[0] : undefined;
}

const inside = (path: string, dir: string) => path === dir || path.startsWith(`${dir}/`);

/** The project a `docker compose` command resolves, from its global options and its cwd. */
function composeProject(globals: Map<string, string[]>, cwd: string): string | undefined {
  const named = globals.get('p') ?? globals.get('project-name');
  if (named?.length) return named.at(-1);
  const file = (globals.get('f') ?? globals.get('file'))?.[0];
  if (file !== undefined) {
    return inside(normalizePath(file, cwd, HOME), PROJECT_DIR) ? PROJECT : undefined;
  }
  const directory = globals.get('project-directory')?.at(-1);
  const base = directory !== undefined ? normalizePath(directory, cwd, HOME) : cwd;
  return inside(base, PROJECT_DIR) ? PROJECT : undefined;
}

/** Containers of the project's services (every service, without names). */
function serviceContainers(world: DockerWorld, project: string, services: string[]): string[] {
  return world.containers
    .filter((c) => c.config.labels['com.docker.compose.project'] === project)
    .filter(
      (c) =>
        services.length === 0 ||
        services.includes(c.config.labels['com.docker.compose.service'] ?? ''),
    )
    .map((c) => c.name);
}

function parse(kind: LookKind, args: string[]) {
  const result = parseFlags(args, SPECS[kind]);
  return result.ok ? result.flags : null;
}

function readCompose(args: string[], event: CommandEvent, world: DockerWorld): Look | null {
  const globals = new Map<string, string[]>();
  let i = 0;
  for (; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (!arg.startsWith('-')) break;
    const [name = '', inline] = arg.replace(/^--?/, '').split(/=(.*)/s);
    if (COMPOSE_GLOBAL_VALUES.has(name)) {
      const value = inline ?? args[++i] ?? '';
      globals.set(name, [...(globals.get(name) ?? []), value]);
    }
  }
  const [sub, ...rest] = args.slice(i);
  const kind = `compose ${sub ?? ''}` as LookKind;
  if (!(kind in SPECS)) return null;
  const flags = parse(kind, rest);
  if (!flags) return null;
  const project = composeProject(globals, event.cwd ?? HOME);
  const takesService = kind === 'compose logs' || kind === 'compose exec';
  const services = kind === 'compose exec' ? flags.operands.slice(0, 1) : flags.operands;
  return {
    kind,
    flags,
    operands: flags.operands,
    containers: project && takesService ? serviceContainers(world, project, services) : [],
    project,
    command: kind === 'compose exec' ? flags.operands.slice(1) : [],
    event,
  };
}

/** What a `docker` command event looked at, or null if it is not one of the looks. */
export function look(event: LumenEvent, world: DockerWorld): Look | null {
  if (event.type !== 'command.executed') return null;
  const args = dockerArgs(event);
  if (!args) return null;
  const [sub, ...rest] = args;
  if (sub === 'compose') return readCompose(rest, event, world);
  if (sub !== 'ps' && sub !== 'images' && sub !== 'inspect' && sub !== 'logs' && sub !== 'exec')
    return null;
  const flags = parse(sub, rest);
  if (!flags) return null;
  const named = sub === 'exec' || sub === 'logs' ? flags.operands.slice(0, 1) : flags.operands;
  const containers =
    sub === 'images' || sub === 'ps'
      ? []
      : named.flatMap((ref) => {
          const c = resolveContainer(world, ref);
          return c ? [c.name] : [];
        });
  return {
    kind: sub,
    flags,
    operands: flags.operands,
    containers,
    command: sub === 'exec' ? flags.operands.slice(1) : [],
    event,
  };
}

export const flag = (l: Look, long: string): boolean => {
  const last = l.flags.values.get(long)?.at(-1);
  return last !== undefined && last !== 'false';
};

export const flagValue = (l: Look, long: string): string | undefined =>
  l.flags.values.get(long)?.at(-1);

/** The look ran against project `lumen` (for Compose) or is not a Compose command. */
export const onLumen = (l: Look): boolean => !l.kind.startsWith('compose') || l.project === PROJECT;

/**
 * The output showed a field: no `--format`, a whole-object format (`table`, `json`,
 * `{{json .}}`), or a template that names it (`.Image`, `.Config.Env`).
 */
export function showsField(l: Look, ...fields: string[]): boolean {
  const format = flagValue(l, 'format');
  if (format === undefined) return true;
  const f = format.trim();
  if (f === 'table' || f === 'json' || /\{\{\s*json\s+\.\s*\}\}/.test(f)) return true;
  // `{{json .State}}` shows every field under `.State` (playtest 2026-12-19: M3.2's `OOMKilled`).
  const jsonPaths = [...f.matchAll(/\{\{\s*json\s+(\.[\w.]*)\s*\}\}/g)].map((m) => m[1] ?? '');
  return fields.some(
    (field) =>
      f.includes(field) ||
      jsonPaths.some((p) => p !== '.' && (field === p || field.startsWith(`${p}.`))),
  );
}

/** A listing (`docker ps`, `docker compose ps` on lumen) whose output has that column. */
export const listingShows = (l: Look, ...fields: string[]): boolean =>
  (l.kind === 'ps' || (l.kind === 'compose ps' && l.project === PROJECT)) &&
  !flag(l, 'quiet') &&
  !flag(l, 'services') &&
  showsField(l, ...fields);

export const names = (l: Look, ...containers: string[]): boolean =>
  l.containers.some((c) => containers.includes(c));

/** A follow stream on the container's logs: `docker logs -f`, `docker compose logs -f`. */
export const follows = (l: Look, container: string): boolean =>
  (l.kind === 'logs' || (l.kind === 'compose logs' && l.project === PROJECT)) &&
  flag(l, 'follow') &&
  l.containers.includes(container);

type LookMatch = (l: Look, ctx: Ctx<DockerWorld, LumenEvent>) => boolean;

/** Reads every command event of the scope as a look. */
const looking =
  (match: LookMatch, successful: boolean) =>
  (e: LumenEvent, ctx: Ctx<DockerWorld, LumenEvent>): boolean => {
    const l = look(e, ctx.world);
    return l !== null && (!successful || l.event.exitCode === 0) && match(l, ctx);
  };

/** A relevant command ran successfully on prod-01 (in the act, or only in this mission). */
export const looked = (match: LookMatch, scope: 'act' | 'mission' = 'act'): LumenCondition =>
  happened(looking(match, true), scope);

/** For reactions: this event is a successful look that matches. */
export const isLook =
  (match: LookMatch, successful = true) =>
  (e: LumenEvent, ctx: Ctx<DockerWorld, LumenEvent>): boolean =>
    looking(match, successful)(e, ctx);
