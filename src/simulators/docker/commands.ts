/**
 * Read-only docker commands: `ps`, `images`, `inspect`, `logs` and `compose ps`.
 * Output copies the Docker CLI (Engine 27, Compose v2). See technical design §2.3.
 */
import { imageDiskBytes } from './disk';
import { openLog, readableLogs, writtenBy } from './logs';
import { lookup, normalizePath, simulatorMessage } from '../shell';
import {
  flagBool,
  flagValue,
  flagValues,
  parseFlags,
  type CommandSpec,
  type ParsedFlags,
} from './args';
import {
  ellipsis,
  formatPorts,
  goQuote,
  goTime,
  humanDuration,
  humanSize,
  rfc3339Nano,
  shortId,
  tabwrite,
} from './format';
import { commandHelp } from './help';
import { inspectContainer, inspectImage, inspectNetwork } from './inspect';
import type { CommandEnv, DockerCommand, Out } from './output';
import { TemplateError, compileTemplate, goJson, goMap, unescapeFormat } from './template';
import type { Container, DockerWorld, Image } from './types';
import { findNetwork } from './network-model';
import { asMap, parseYaml, serviceNames } from './yaml';
import { interpolateAll, projectVars } from './compose-vars';
import { composeFileError, modelError } from './compose-validate';
import { composeWarning } from './logrus';
import { commandLine, findContainer, findImage } from './world';

// --- Shared helpers ---

export function parseOrFail(args: string[], spec: CommandSpec, out: Out): ParsedFlags | number {
  const parsed = parseFlags(args, spec);
  if (!parsed.ok) {
    out.err(parsed.stderr);
    return parsed.exitCode;
  }
  if (flagBool(parsed.flags, 'help')) {
    out.out(
      commandHelp(spec.path) ??
        simulatorMessage(
          `la ayuda completa de '${spec.path}' todavía no está disponible. El Manual de Primer Día explica cada comando`,
        ),
    );
    return 0;
  }
  return parsed.flags;
}

/** Cobra's message for a wrong number of arguments. */
/**
 * Wrong number of arguments, worded as the Docker CLI (Engine 29, reference/outputs): "accepts
 * no arguments", "requires 1 argument", "requires at most/at least N". Only the "at least"
 * errors end in "See"; the rest end in "Run".
 */
export function argsError(out: Out, path: string, rule: string, usage: string): number {
  const problem = rule === 'no arguments' ? 'accepts no arguments' : `requires ${rule}`;
  const verb = rule.startsWith('at least') ? 'See' : 'Run';
  out.err(
    `docker: '${path}' ${problem}

Usage:  ${usage}

${verb} '${path} --help' for more information
`,
  );
  return 1;
}

/**
 * Renders rows with a `--format`. `table` adds the header row and aligns with tabwriter, as the
 * CLI does. Returns false (after writing the error) if the template is not supported.
 */
export function renderFormat(
  format: string,
  rows: Record<string, unknown>[],
  headers: Record<string, string>,
  out: Out,
): boolean {
  const isTable = format.startsWith('table');
  const source = unescapeFormat(isTable ? format.slice(5).trim() : format);
  try {
    const template = compileTemplate(source);
    if (!isTable) {
      for (const row of rows) out.out(template(row) + '\n');
      return true;
    }
    const lines = [template(headers), ...rows.map((row) => template(row))];
    out.out(tabwrite(lines.map((line) => line.split('\t'))));
    return true;
  } catch (error) {
    if (error instanceof TemplateError) {
      out.err(simulatorMessage(`la plantilla de --format no se pudo usar: ${error.message}`));
      return false;
    }
    throw error;
  }
}

function statusText(world: DockerWorld, c: Container): string {
  const { state } = c;
  switch (state.status) {
    case 'running': {
      const health =
        state.health === 'starting'
          ? ' (health: starting)'
          : state.health
            ? ` (${state.health})`
            : '';
      return `Up ${humanDuration(world.now - state.startedAt)}${health}`;
    }
    case 'restarting':
      return `Restarting (${state.exitCode}) ${humanDuration(world.now - state.finishedAt)} ago`;
    case 'exited':
      return `Exited (${state.exitCode}) ${humanDuration(world.now - state.finishedAt)} ago`;
    case 'paused':
      return `Up ${humanDuration(world.now - state.startedAt)} (Paused)`;
    case 'created':
      return 'Created';
    case 'dead':
      return 'Dead';
  }
}

function portsText(c: Container): string {
  if (c.state.status !== 'running') return '';
  return formatPorts(c.config.exposedPorts, c.config.ports);
}

function labelsText(labels: Record<string, string>): string {
  return Object.entries(goMap(labels))
    .map(([k, v]) => `${k}=${v}`)
    .join(',');
}

export function discoverContainer(out: Out, c: Container): void {
  out.discovered('container', c.name);
  for (const b of c.config.ports) out.discovered('port', String(b.hostPort));
}

// --- docker ps ---

const PS_SPEC: CommandSpec = {
  path: 'docker ps',
  flags: [
    { long: 'all', short: 'a' },
    { long: 'quiet', short: 'q' },
    { long: 'no-trunc' },
    { long: 'format', value: true },
    { long: 'filter', short: 'f', value: true },
  ],
  unsupported: ['last', 'latest', 'size'],
};

const PS_HEADERS = {
  ID: 'CONTAINER ID',
  Image: 'IMAGE',
  Command: 'COMMAND',
  CreatedAt: 'CREATED AT',
  RunningFor: 'CREATED',
  Ports: 'PORTS',
  State: 'STATE',
  Status: 'STATUS',
  Names: 'NAMES',
  Labels: 'LABELS',
  Networks: 'NETWORKS',
  Mounts: 'MOUNTS',
};

const PS_DEFAULT =
  'table {{.ID}}\t{{.Image}}\t{{.Command}}\t{{.RunningFor}}\t{{.Status}}\t{{.Ports}}\t{{.Names}}';

const STATUSES = ['created', 'restarting', 'running', 'removing', 'paused', 'exited', 'dead'];

/**
 * What a listing without `-a` shows: the daemon counts a `restarting` container as running (its
 * `State.Running` stays true), so `docker ps` lists it (act3-04).
 */
export const LISTED = new Set(['running', 'restarting', 'paused']);

type Filter = (c: Container) => boolean;

function psFilter(world: DockerWorld, spec: string, out: Out): Filter | null {
  const eq = spec.indexOf('=');
  const key = eq === -1 ? spec : spec.slice(0, eq);
  const value = eq === -1 ? '' : spec.slice(eq + 1);
  switch (key) {
    case 'name':
      return (c) => {
        try {
          return new RegExp(value).test(c.name);
        } catch {
          return c.name.includes(value);
        }
      };
    case 'id':
      return (c) => c.id.startsWith(value);
    case 'status':
      if (!STATUSES.includes(value)) {
        out.err(`Error response from daemon: invalid filter 'status=${value}'\n`);
        return null;
      }
      return (c) => c.state.status === value;
    case 'exited':
      return (c) => c.state.status === 'exited' && String(c.state.exitCode) === value;
    case 'health':
      return (c) => (c.state.health ?? 'none') === value;
    case 'label': {
      const [lk = '', lv] = value.split(/=(.*)/s);
      return (c) =>
        Object.hasOwn(c.config.labels, lk) && (lv === undefined || c.config.labels[lk] === lv);
    }
    case 'ancestor': {
      const image = findImage(world, value);
      return (c) => image !== undefined && c.imageId === image.id;
    }
    case 'network':
      return (c) => c.config.networks.some((n) => n.name === value);
    case 'volume':
      return (c) => c.config.mounts.some((m) => m.name === value || m.destination === value);
    default:
      if (['before', 'since', 'publish', 'expose', 'isolation', 'is-task'].includes(key)) {
        out.err(simulatorMessage(`el filtro ${key} todavía no está disponible en este escenario`));
        return null;
      }
      out.err(`Error response from daemon: invalid filter '${key}'\n`);
      return null;
  }
}

/**
 * The CLI marshals this context to JSON as a map, so `{{json .}}` lists the keys sorted and also
 * has LocalVolumes and Size (always 0B without `--size`).
 */
export function psRow(world: DockerWorld, c: Container, noTrunc: boolean): Record<string, unknown> {
  const command = commandLine(c);
  return goMap({
    ID: noTrunc ? c.id : shortId(c.id),
    // The reference while it still names the container's image; once it names another (a new
    // build took the tag), the image's short ID (act8-23).
    Image: findImage(world, c.image)?.id === c.imageId ? c.image : shortId(c.imageId),
    Command: goQuote(noTrunc ? command : ellipsis(command, 20)),
    CreatedAt: goTime(c.created),
    RunningFor: `${humanDuration(world.now - c.created)} ago`,
    Ports: portsText(c),
    State: c.state.status,
    Status: statusText(world, c),
    Names: c.name,
    Labels: labelsText(c.config.labels),
    Networks: c.config.networks.map((n) => n.name).join(','),
    Mounts: c.config.mounts.map((m) => ellipsis(m.name, 15)).join(','),
    LocalVolumes: String(c.config.mounts.filter((m) => m.type === 'volume').length),
    Size: '0B',
  });
}

export const ps: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, PS_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length > 0) {
    return argsError(out, 'docker ps', 'no arguments', 'docker ps [OPTIONS]');
  }
  const { world } = env;
  const filters: Filter[] = [];
  for (const spec of flagValues(flags, 'filter')) {
    const filter = psFilter(world, spec, out);
    if (filter === null) return 1;
    filters.push(filter);
  }
  // A status filter other than running implies --all, as in the daemon.
  const all =
    flagBool(flags, 'all') || flagValues(flags, 'filter').some((f) => /^(status|exited)=/.test(f));
  const containers = world.containers
    .filter((c) => all || LISTED.has(c.state.status))
    .filter((c) => filters.every((f) => f(c)))
    .sort((a, b) => b.created - a.created);

  const noTrunc = flagBool(flags, 'no-trunc');
  if (flagBool(flags, 'quiet')) {
    for (const c of containers) out.out((noTrunc ? c.id : shortId(c.id)) + '\n');
    return 0;
  }
  const rows = containers.map((c) => psRow(world, c, noTrunc));
  if (!renderFormat(flagValue(flags, 'format') ?? PS_DEFAULT, rows, PS_HEADERS, out)) return 1;
  for (const c of containers) discoverContainer(out, c);
  return 0;
};

// --- docker images ---

const IMAGES_SPEC: CommandSpec = {
  path: 'docker images',
  flags: [
    { long: 'all', short: 'a' },
    { long: 'quiet', short: 'q' },
    { long: 'no-trunc' },
    { long: 'format', value: true },
    { long: 'filter', short: 'f', value: true },
  ],
  unsupported: ['digests', 'tree'],
};

const IMAGES_HEADERS = {
  Repository: 'REPOSITORY',
  Tag: 'TAG',
  ID: 'IMAGE ID',
  CreatedSince: 'CREATED',
  CreatedAt: 'CREATED AT',
  Size: 'SIZE',
  Digest: 'DIGEST',
};

/**
 * Engine 29's default `docker images` view (act4-05, act4-07, act4-08): one row per tag sorted by
 * name, then the untagged images as `<untagged>`; sizes right-aligned; `U` when a container
 * (in any state) uses the image.
 */
function imagesView(
  world: DockerWorld,
  rows: { image: Image; repo: string; tag: string }[],
  noTrunc: boolean,
): string {
  const named = rows
    .filter((r) => r.tag !== '<none>')
    .map((r) => ({ ...r, name: `${r.repo}:${r.tag}` }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const untagged = rows
    .filter((r) => r.tag === '<none>')
    .map((r) => ({ ...r, name: '<untagged>' }));
  const list = [...named, ...untagged];
  const width = Math.max(5, ...list.map((r) => r.name.length)) + 3;
  // TODO(reference): the ID column's width with --no-trunc in this view.
  const idWidth = noTrunc ? 74 : 15;
  const used = new Set(world.containers.map((c) => c.imageId));
  const lines = [
    `${'IMAGE'.padEnd(width)}${'ID'.padEnd(idWidth)}DISK USAGE   CONTENT SIZE   EXTRA`,
    ...list.map(({ image, name }) => {
      const id = noTrunc ? `sha256:${image.id}` : shortId(image.id);
      const content = image.contentSize ?? Math.round(image.size / 4);
      const extra = (used.has(image.id) ? 'U' : '').padEnd(5);
      return `${name.padEnd(width)}${id.padEnd(idWidth)}${humanSize(imageDiskBytes(image)).padStart(10)}   ${humanSize(content).padStart(12)}   ${extra}`;
    }),
  ];
  return lines.map((l) => l + '\n').join('');
}

function splitRef(ref: string): [string, string] {
  const colon = ref.lastIndexOf(':');
  return [ref.slice(0, colon), ref.slice(colon + 1)];
}

/** Docker's reference filter: a glob on `repo` or `repo:tag`. */
function refMatches(pattern: string, repo: string, tag: string): boolean {
  const regex = new RegExp(
    '^' +
      pattern
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]') +
      '$',
  );
  return pattern.includes(':') ? regex.test(`${repo}:${tag}`) : regex.test(repo);
}

export const images: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, IMAGES_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length > 1) {
    return argsError(
      out,
      'docker images',
      'at most 1 argument',
      'docker images [OPTIONS] [REPOSITORY[:TAG]]',
    );
  }
  const patterns: string[] = [...flags.operands];
  let dangling: boolean | undefined;
  for (const spec of flagValues(flags, 'filter')) {
    const [key, value = ''] = spec.split(/=(.*)/s);
    if (key === 'reference') patterns.push(value);
    else if (key === 'dangling') dangling = value === 'true';
    else if (['before', 'since', 'label', 'until'].includes(key ?? '')) {
      out.err(simulatorMessage(`el filtro ${key} todavía no está disponible en este escenario`));
      return 1;
    } else {
      out.err(`Error response from daemon: invalid filter '${key}'\n`);
      return 1;
    }
  }

  const noTrunc = flagBool(flags, 'no-trunc');
  const all = flagBool(flags, 'all');
  const rows: { image: Image; repo: string; tag: string }[] = [];
  const sorted = [...env.world.images].sort((a, b) => b.created - a.created);
  for (const image of sorted) {
    const untagged = image.tags.length === 0;
    // Engine 29 hides untagged images unless asked for (`-a`, `dangling=true`; act4-07).
    if (untagged && !all && dangling !== true) continue;
    const refs = image.tags.length
      ? image.tags.map(splitRef)
      : [['<none>', '<none>'] as [string, string]];
    for (const [repo, tag] of refs) {
      if (dangling !== undefined && dangling !== untagged) continue;
      if (patterns.length && !patterns.every((p) => refMatches(p, repo, tag))) continue;
      rows.push({ image, repo, tag });
    }
  }

  const id = (image: Image) => (noTrunc ? `sha256:${image.id}` : shortId(image.id));
  if (flagBool(flags, 'quiet')) {
    for (const row of rows) out.out(id(row.image) + '\n');
    return 0;
  }
  const format = flagValue(flags, 'format');
  if (format === undefined) {
    out.out(imagesView(env.world, rows, noTrunc));
    for (const row of rows)
      out.discovered('image', row.tag === '<none>' ? row.image.id : `${row.repo}:${row.tag}`);
    return 0;
  }
  const data = rows.map(({ image, repo, tag }) => ({
    Repository: repo,
    Tag: tag,
    ID: id(image),
    CreatedSince: `${humanDuration(env.world.now - image.created)} ago`,
    CreatedAt: goTime(image.created),
    Size: humanSize(imageDiskBytes(image)),
    Digest: '<none>',
  }));
  if (!renderFormat(format, data, IMAGES_HEADERS, out)) return 1;
  for (const row of rows)
    out.discovered('image', row.tag === '<none>' ? row.image.id : `${row.repo}:${row.tag}`);
  return 0;
};

// --- docker inspect ---

const INSPECT_SPEC: CommandSpec = {
  path: 'docker inspect',
  flags: [
    { long: 'format', short: 'f', value: true },
    { long: 'type', value: true },
  ],
  unsupported: ['size'],
};

const INSPECT_TYPES = ['container', 'image', 'network', 'volume'];

/** `docker container inspect` and `docker image inspect` fix the type. */
export function inspectCommand(fixedType?: string): DockerCommand {
  return (args, env, out) => {
    const spec = fixedType
      ? {
          ...INSPECT_SPEC,
          path: `docker ${fixedType} inspect`,
          flags: INSPECT_SPEC.flags.slice(0, 1),
        }
      : INSPECT_SPEC;
    const flags = parseOrFail(args, spec, out);
    if (typeof flags === 'number') return flags;
    if (flags.operands.length === 0) {
      return argsError(
        out,
        spec.path,
        'at least 1 argument',
        `${spec.path} [OPTIONS] ${fixedType ? fixedType.toUpperCase() : 'NAME|ID'} [${fixedType ? fixedType.toUpperCase() : 'NAME|ID'}...]`,
      );
    }
    const type = fixedType ?? flagValue(flags, 'type');
    if (type !== undefined && !INSPECT_TYPES.includes(type)) {
      out.err(`"${type}" is not a valid value for --type\n`);
      return 1;
    }
    const { world } = env;
    const found: Record<string, unknown>[] = [];
    const missing: string[] = [];
    const format = flagValue(flags, 'format');
    // The full JSON of a container also shows its networks and volumes: they are discovered too.
    const fullJson = format === undefined || format === 'json';
    for (const ref of flags.operands) {
      const object = inspectOne(world, ref, type, out, fullJson);
      if (object) found.push(object);
      else missing.push(ref);
    }

    if (format === undefined || format === 'json') {
      out.out(found.length ? goJson(found, '    ') + '\n' : '[]\n');
    } else {
      try {
        const template = compileTemplate(format);
        for (const object of found) out.out(template(object) + '\n');
      } catch (error) {
        if (!(error instanceof TemplateError)) throw error;
        out.err(simulatorMessage(`la plantilla de -f no se pudo usar: ${error.message}`));
        return 1;
      }
    }
    if (missing.length) {
      const noun = type === 'container' || type === 'image' ? `such ${type}` : 'such object';
      for (const ref of missing) {
        // TODO(reference): capture `docker network inspect` of a missing network on Engine 29.
        out.err(
          type === 'image'
            ? `Error: No such image: ${ref}\n`
            : type === 'network'
              ? `Error response from daemon: network ${ref} not found\n`
              : `Error: No ${noun}: ${ref}\n`,
        );
      }
      return 1;
    }
    return 0;
  };
}

function inspectOne(
  world: DockerWorld,
  ref: string,
  type: string | undefined,
  out: Out,
  fullJson: boolean,
) {
  if (type === undefined || type === 'container') {
    const c = findContainer(world, ref);
    if (c.ok) {
      discoverContainer(out, c.value);
      if (fullJson) {
        for (const n of c.value.config.networks) out.discovered('network', n.name);
        for (const m of c.value.config.mounts) {
          if (m.type === 'volume') out.discovered('volume', m.name);
        }
      }
      return inspectContainer(world, c.value);
    }
  }
  if (type === undefined || type === 'image') {
    const image = findImage(world, ref);
    if (image) {
      out.discovered('image', image.tags[0] ?? image.id);
      return inspectImage(image);
    }
  }
  if (type === undefined || type === 'network') {
    const network = findNetwork(world, ref);
    if (network) {
      out.discovered('network', network.name);
      return inspectNetwork(world, network);
    }
  }
  if (type === undefined || type === 'volume') {
    const volume = world.volumes.find((v) => v.name === ref);
    if (volume) {
      out.discovered('volume', volume.name);
      return {
        CreatedAt: new Date(volume.created).toISOString().replace('.000Z', 'Z'),
        Driver: volume.driver,
        Labels: goMap(volume.labels),
        Mountpoint: `/var/lib/docker/volumes/${volume.name}/_data`,
        Name: volume.name,
        Options: null,
        Scope: 'local',
      };
    }
  }
  return undefined;
}

// --- docker logs ---

export const LOGS_SPEC: CommandSpec = {
  path: 'docker logs',
  flags: [
    { long: 'follow', short: 'f' },
    { long: 'tail', short: 'n', value: true },
    { long: 'since', value: true },
    { long: 'until', value: true },
    { long: 'timestamps', short: 't' },
  ],
  unsupported: ['details'],
};

/** Go `time.ParseDuration` for the usual cases: 10m, 1h30m, 90s, 1.5h. */
function parseDuration(text: string): number | undefined {
  const units: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };
  if (!/^(\d+(\.\d+)?(ms|s|m|h))+$/.test(text)) return undefined;
  let total = 0;
  for (const [, num, , unit] of text.matchAll(/(\d+(\.\d+)?)(ms|s|m|h)/g)) {
    total += Number(num) * (units[unit ?? 's'] ?? 0);
  }
  return total;
}

/** `--since`/`--until`: a relative duration, a Unix timestamp or an RFC 3339 date. */
export function parseTimeArg(text: string, now: number): number | undefined {
  const duration = parseDuration(text);
  if (duration !== undefined) return now - duration;
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text) * 1000;
  if (/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/.test(text)) {
    const ms = Date.parse(
      text.length === 10
        ? `${text}T00:00:00Z`
        : /Z|[+-]\d{2}:\d{2}$/.test(text)
          ? text
          : `${text}Z`,
    );
    return Number.isNaN(ms) ? undefined : ms;
  }
  return undefined;
}

export function formatLogLine(line: { time: number; text: string }, timestamps: boolean): string {
  return (timestamps ? `${rfc3339Nano(line.time, 7)} ` : '') + line.text + '\n';
}

export const logs: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, LOGS_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length !== 1) {
    return argsError(out, 'docker logs', '1 argument', 'docker logs [OPTIONS] CONTAINER');
  }
  const { world } = env;
  const found = findContainer(world, flags.operands[0] ?? '');
  if (!found.ok) {
    out.err(found.error + '\n');
    return 1;
  }
  const container = found.value;

  const sinceArg = flagValue(flags, 'since');
  const untilArg = flagValue(flags, 'until');
  const since = sinceArg === undefined ? -Infinity : parseTimeArg(sinceArg, world.now);
  const until = untilArg === undefined ? Infinity : parseTimeArg(untilArg, world.now);
  if (since === undefined || until === undefined) {
    out.err(
      simulatorMessage(
        `ese formato de fecha para --since/--until todavía no está disponible. Probá con algo como 10m, 1h o 2025-12-08T09:00:00`,
      ),
    );
    return 1;
  }
  const tailArg = flagValue(flags, 'tail') ?? 'all';
  const tail = tailArg === 'all' ? Infinity : Number.parseInt(tailArg, 10);
  if (Number.isNaN(tail)) {
    out.err(simulatorMessage(`--tail espera un número o all`));
    return 1;
  }

  const readable = readableLogs(container, tailArg !== 'all', world.now);
  if (!readable.ok) {
    out.err(readable.error);
    return 1;
  }
  if (container.logFile?.removed === 'closed' && container.state.status !== 'running') {
    // Reading a stopped container's logs opens its file, which creates it again (empty).
    out.world = {
      ...out.world,
      containers: out.world.containers.map((c) =>
        c.id === container.id ? openLog(c, world.now) : c,
      ),
    };
  }
  let lines = readable.lines.filter((l) => l.time >= since && l.time <= until);
  if (tail !== Infinity) lines = tail <= 0 ? [] : lines.slice(-tail);
  const timestamps = flagBool(flags, 'timestamps');
  for (const line of lines) out.write(line.stream, formatLogLine(line, timestamps));
  discoverContainer(out, container);

  const follow = flagBool(flags, 'follow');
  if (follow && container.state.status === 'running' && untilArg === undefined) {
    if (!env.context.stdoutIsTTY) {
      out.err(
        simulatorMessage(
          'seguir los logs (-f) a través de un pipe todavía no está disponible. Probá sin -f, o con -f sin pipe',
        ),
      );
      return 1;
    }
    out.stream = {
      sources: [
        { containerId: container.id, printed: writtenBy(container, world.now).length, prefix: '' },
      ],
      timestamps,
    };
  }
  return 0;
};

// --- docker compose ps ---

const COMPOSE_PS_SPEC: CommandSpec = {
  path: 'docker compose ps',
  flags: [
    { long: 'all', short: 'a' },
    { long: 'quiet', short: 'q' },
    { long: 'services' },
    { long: 'format', value: true },
    { long: 'no-trunc' },
    { long: 'orphans' },
  ],
  unsupported: ['filter', 'status'],
};

const COMPOSE_HEADERS = {
  Name: 'NAME',
  Image: 'IMAGE',
  Command: 'COMMAND',
  Service: 'SERVICE',
  RunningFor: 'CREATED',
  Status: 'STATUS',
  Ports: 'PORTS',
  State: 'STATE',
  ID: 'CONTAINER ID',
};

const COMPOSE_DEFAULT =
  'table {{.Name}}\t{{.Image}}\t{{.Command}}\t{{.Service}}\t{{.RunningFor}}\t{{.Status}}\t{{.Ports}}';

const COMPOSE_FILES = ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'];

/** Global `docker compose` options that come before the subcommand. */
export interface ComposeOptions {
  project?: string;
  files: string[];
  /** `--project-directory`: where Compose looks for the compose file and `.env`. */
  projectDirectory?: string;
  /** `--progress`: `auto` (default), `tty`, `plain` or `quiet`. */
  progress?: 'auto' | 'tty' | 'plain' | 'quiet';
  /** `--env-file`: files read instead of the project's `.env` (relative to the current folder). */
  envFiles?: string[];
}

/**
 * The project and, when there is one, its compose file (absolute path and content). Compose looks
 * for the file in the current directory and its parents.
 */
export function resolveCompose(
  env: CommandEnv,
  options: ComposeOptions,
  out: Out,
): { project: string; dir: string; file?: { path: string; content: string } } | undefined {
  const { shell } = env;
  for (const envFile of options.envFiles ?? []) {
    const found = lookup(shell.fs, shell.cwd, envFile, shell.user);
    if (!found.ok || found.node.kind !== 'file') {
      // act4-37: the absolute path, exit 1.
      out.err(`couldn't find env file: ${normalizePath(envFile, shell.cwd, shell.home)}\n`);
      return undefined;
    }
  }
  const readFile = (path: string) => {
    const found = lookup(shell.fs, shell.cwd, path, shell.user);
    if (!found.ok || found.node.kind !== 'file')
      return { path, ok: false as const, error: found.ok ? 'EISDIR' : found.error };
    return { path: found.path, ok: true as const, content: found.node.content };
  };

  let file: { path: string; content: string } | undefined;
  if (options.files.length) {
    const read = readFile(options.files[0] ?? '');
    if (!read.ok) {
      const abs = normalizePath(options.files[0] ?? '', shell.cwd, shell.home);
      out.err(
        `open ${abs}: ${read.error === 'EACCES' ? 'permission denied' : 'no such file or directory'}\n`,
      );
      return undefined;
    }
    file = read;
  } else if (options.projectDirectory !== undefined) {
    // With --project-directory, Compose looks for the file there (not in the parents).
    const dir = normalizePath(options.projectDirectory, shell.cwd, shell.home);
    for (const name of COMPOSE_FILES) {
      const read = readFile(`${dir === '/' ? '' : dir}/${name}`);
      if (read.ok) {
        file = read;
        break;
      }
    }
  } else {
    let dir = shell.cwd;
    for (;;) {
      for (const name of COMPOSE_FILES) {
        const read = readFile(`${dir === '/' ? '' : dir}/${name}`);
        if (read.ok) {
          file = read;
          break;
        }
      }
      if (file || dir === '/') break;
      dir = dir.slice(0, dir.lastIndexOf('/')) || '/';
    }
  }

  // Compose parses and validates the file before anything else (D247, C9-E2).
  if (file) {
    const invalid = composeFileError(file.path, file.content);
    if (invalid !== undefined) {
      out.err(invalid);
      return undefined;
    }
  }
  const fileDir = file ? file.path.slice(0, file.path.lastIndexOf('/')) || '/' : shell.cwd;
  const dir =
    options.projectDirectory !== undefined
      ? normalizePath(options.projectDirectory, shell.cwd, shell.home)
      : fileDir;
  // Then the project it describes, with its variables in place.
  if (file) {
    const missing = new Set<string>();
    const vars = projectVars(env, dir, options.envFiles);
    const invalid = modelError(asMap(interpolateAll(parseYaml(file.content), vars, missing)));
    if (invalid !== undefined) {
      for (const name of missing)
        composeWarning(
          env,
          out,
          `The "${name}" variable is not set. Defaulting to a blank string.`,
        );
      out.err(invalid);
      return undefined;
    }
  }
  // The project's name, the first that is set: `-p`, `COMPOSE_PROJECT_NAME` (the shell's, or the
  // project's `.env`), the file's top-level `name:`, the folder's name normalized.
  const fromEnv = (): string | undefined => {
    const exported = shell.env.COMPOSE_PROJECT_NAME;
    if (exported) return exported;
    if (options.envFiles?.length) return projectEnv(env, options.envFiles).COMPOSE_PROJECT_NAME;
    return projectEnv(env, [`${dir === '/' ? '' : dir}/.env`]).COMPOSE_PROJECT_NAME;
  };
  const explicit = options.project || fromEnv();
  if (explicit) {
    if (!validProjectName(explicit)) {
      out.err(`${invalidProjectName(explicit)}\n`);
      return undefined;
    }
    return { project: explicit, dir, ...(file ? { file } : {}) };
  }
  if (!file) {
    out.err('no configuration file provided: not found\n');
    return undefined;
  }
  const named = topLevelName(file.content);
  if (named !== undefined) {
    if (!validProjectName(named)) {
      out.err(`${invalidProjectName(named)}\n`);
      return undefined;
    }
    return { project: named, dir, file };
  }
  return { project: normalizeProjectName(dir.slice(dir.lastIndexOf('/') + 1)), dir, file };
}

/** The variables of `.env` files (read from the current folder), for Compose's own settings. */
function projectEnv(env: CommandEnv, paths: string[]): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const path of paths) {
    const found = lookup(env.shell.fs, env.shell.cwd, path, env.shell.user);
    if (found.ok && found.node.kind === 'file') {
      for (const raw of found.node.content.split('\n')) {
        const m = /^\s*(?:export\s+)?COMPOSE_PROJECT_NAME\s*=\s*["']?([^"'#\s]*)["']?/.exec(raw);
        if (m?.[1] !== undefined) vars.COMPOSE_PROJECT_NAME = m[1];
      }
    }
  }
  return vars;
}

/** The file's top-level `name:` (a key at column 0), unquoted. */
function topLevelName(content: string): string | undefined {
  const m = /^name:[ \t]*(?:"([^"]*)"|'([^']*)'|([^#\n]*?))[ \t]*(?:#.*)?$/m.exec(content);
  if (!m) return undefined;
  const value = m[1] ?? m[2] ?? m[3] ?? '';
  return value === '' ? undefined : value;
}

/** Compose's rule for a project name: lowercase letters, digits, `-` and `_`, not first. */
export const validProjectName = (name: string): boolean => /^[a-z0-9][a-z0-9_-]*$/.test(name);

const invalidProjectName = (name: string): string =>
  `invalid project name "${name}": must consist only of lowercase alphanumeric characters, hyphens, and underscores as well as start with a letter or number`;

/**
 * A folder's name as a project name (Compose's `NormalizeProjectName`): lowercased, without the
 * characters a project name cannot have, and without leading `-` or `_`.
 */
export function normalizeProjectName(folder: string): string {
  return folder
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/^[_-]+/, '');
}

export function composePs(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const flags = parseOrFail(args, COMPOSE_PS_SPEC, out);
    if (typeof flags === 'number') return flags;
    const resolved = resolveCompose(env, options, out);
    if (resolved === undefined) return 1;
    const { project } = resolved;
    const { world } = env;
    const services = flags.operands;
    // Orphans (the project's containers whose service the file does not have) are listed unless
    // `--orphans=false` (act7-04/05).
    const declared = resolved.file ? serviceNames(resolved.file.content) : undefined;
    const isOrphan = (c: Container) =>
      declared !== undefined &&
      !declared.includes(c.config.labels['com.docker.compose.service'] ?? '');
    const withOrphans = !flags.values.has('orphans') || flagBool(flags, 'orphans');
    const containers = world.containers
      .filter((c) => c.config.labels['com.docker.compose.project'] === project)
      .filter((c) => withOrphans || !isOrphan(c))
      .filter((c) => flagBool(flags, 'all') || LISTED.has(c.state.status))
      .filter(
        (c) =>
          services.length === 0 ||
          services.includes(c.config.labels['com.docker.compose.service'] ?? ''),
      )
      .sort((a, b) => (a.name < b.name ? -1 : 1));

    for (const service of services) {
      if (
        !world.containers.some(
          (c) =>
            c.config.labels['com.docker.compose.project'] === project &&
            c.config.labels['com.docker.compose.service'] === service,
        )
      ) {
        out.err(`no such service: ${service}\n`);
        return 1;
      }
    }

    if (flagBool(flags, 'services')) {
      const names = [
        ...new Set(containers.map((c) => c.config.labels['com.docker.compose.service'] ?? '')),
      ];
      for (const name of names) out.out(name + '\n');
      return 0;
    }
    if (flagBool(flags, 'quiet')) {
      for (const c of containers) out.out(c.id + '\n');
      return 0;
    }
    const noTrunc = flagBool(flags, 'no-trunc');
    const rows = containers.map((c) => ({
      ...psRow(world, c, noTrunc),
      ID: c.id,
      Name: c.name,
      Service: c.config.labels['com.docker.compose.service'] ?? '',
      Ports: portsText(c),
    }));
    if (!renderFormat(flagValue(flags, 'format') ?? COMPOSE_DEFAULT, rows, COMPOSE_HEADERS, out))
      return 1;
    for (const c of containers) discoverContainer(out, c);
    out.discovered('file', 'compose.yaml');
    const orphans = containers.filter(isOrphan).map((c) => c.name);
    if (orphans.length) {
      out.events.push({ type: 'compose.orphans', project, containers: orphans, action: 'listed' });
    }
    return 0;
  };
}

// --- docker compose ls ---

const COMPOSE_LS_SPEC: CommandSpec = {
  path: 'docker compose ls',
  flags: [
    { long: 'all', short: 'a' },
    { long: 'quiet', short: 'q' },
  ],
  unsupported: ['filter', 'format'],
};

/**
 * `docker compose ls`: the projects the daemon has containers for, read from their labels. Like
 * Compose, without `-a` it only counts running containers (so projects with none are hidden),
 * and the status joins `state(count)` in alphabetical order.
 */
export const composeLs: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, COMPOSE_LS_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length > 0) {
    // Compose's own Cobra message (reference/outputs).
    out.err(`unknown command "${flags.operands[0] ?? ''}" for "docker compose ls"
`);
    return 1;
  }
  const all = flagBool(flags, 'all');
  const projects = new Map<string, { states: Map<string, number>; files: Set<string> }>();
  for (const c of env.world.containers) {
    const name = c.config.labels['com.docker.compose.project'];
    if (!name || (!all && !LISTED.has(c.state.status))) continue;
    const project = projects.get(name) ?? { states: new Map<string, number>(), files: new Set() };
    project.states.set(c.state.status, (project.states.get(c.state.status) ?? 0) + 1);
    // Every config file the project's containers were created from: two folders with the same
    // project name show both (act7-07).
    for (const file of (c.config.labels['com.docker.compose.project.config_files'] ?? '').split(
      ',',
    ))
      if (file) project.files.add(file);
    projects.set(name, project);
  }
  const names = [...projects.keys()].sort();
  if (flagBool(flags, 'quiet')) {
    for (const name of names) out.out(name + '\n');
    return 0;
  }
  const rows = names.map((name) => {
    const project = projects.get(name);
    const states = [...(project?.states ?? new Map<string, number>())]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([state, count]) => `${state}(${count})`)
      .join(', ');
    // Compose joins them in the daemon's order, which varies: sorted here.
    return [name, states, [...(project?.files ?? [])].sort().join(',')];
  });
  // Compose's tabwriter: minimum width 20, padding 3.
  const table = [['NAME', 'STATUS', 'CONFIG FILES'], ...rows];
  const width = (col: number) => Math.max(20, ...table.map((r) => (r[col] ?? '').length + 3));
  const [w0, w1] = [width(0), width(1)];
  for (const [a = '', b = '', c = ''] of table) out.out(a.padEnd(w0) + b.padEnd(w1) + c + '\n');
  return 0;
};
