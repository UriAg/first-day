/**
 * `docker compose logs`, `exec` and `config` (Compose v2). `ps` and `ls` live in commands.ts.
 *
 * `config` reads the project's compose file with the small YAML reader below: compose files use
 * block maps, block lists, flow lists and quoted strings, and nothing else is needed here.
 */
import { lookup, simulatorMessage } from '../shell';
import { flagBool, flagValue, flagValues, parseFlags, type CommandSpec } from './args';
import {
  LOGS_SPEC,
  discoverContainer,
  formatLogLine,
  parseOrFail,
  parseTimeArg,
  resolveCompose,
  type ComposeOptions,
} from './commands';
import { STDIN_NOT_A_TERMINAL, exec } from './exec';
import type { CommandEnv, DockerCommand, Out } from './output';
import type { Container } from './types';

// --- Shared ---

const projectOf = (c: Container) => c.config.labels['com.docker.compose.project'];
const serviceOf = (c: Container) => c.config.labels['com.docker.compose.service'] ?? '';

/** Compose's Cobra message for too few arguments (reference/outputs). */
function tooFewArgs(out: Out, min: number, received: number): number {
  out.err(`requires at least ${min} arg(s), only received ${received}
`);
  return 1;
}

// --- docker compose logs ---

const COMPOSE_LOGS_SPEC: CommandSpec = {
  ...LOGS_SPEC,
  path: 'docker compose logs',
  flags: [...LOGS_SPEC.flags, { long: 'no-log-prefix' }, { long: 'no-color' }],
  unsupported: ['index'],
};

/**
 * Every container of the project (running or not), or only the given services. Each line goes
 * after the container's name, padded to one more than the longest, and a `|`. The existing lines
 * come out container by container, as in reference/outputs/27-compose-logs.txt; with `-f`, new
 * lines come in time order.
 */
export function composeLogs(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const flags = parseOrFail(args, COMPOSE_LOGS_SPEC, out);
    if (typeof flags === 'number') return flags;
    const project = resolveCompose(env, options, out)?.project;
    if (project === undefined) return 1;
    const { world } = env;
    const members = world.containers.filter((c) => projectOf(c) === project);
    for (const service of flags.operands) {
      if (!members.some((c) => serviceOf(c) === service)) {
        out.err(`no such service: ${service}\n`);
        return 1;
      }
    }
    const containers = members
      .filter((c) => flags.operands.length === 0 || flags.operands.includes(serviceOf(c)))
      .sort((a, b) => (a.name < b.name ? -1 : 1));

    const sinceArg = flagValue(flags, 'since');
    const untilArg = flagValue(flags, 'until');
    const since = sinceArg === undefined ? -Infinity : parseTimeArg(sinceArg, world.now);
    const until = untilArg === undefined ? Infinity : parseTimeArg(untilArg, world.now);
    if (since === undefined || until === undefined) {
      out.err(
        simulatorMessage(
          'ese formato de fecha para --since/--until todavía no está disponible. Probá con algo como 10m o 1h',
        ),
      );
      return 1;
    }
    const tailArg = flagValue(flags, 'tail') ?? 'all';
    const tail = tailArg === 'all' ? Infinity : Number.parseInt(tailArg, 10);
    if (Number.isNaN(tail)) {
      out.err(simulatorMessage('--tail espera un número o all'));
      return 1;
    }

    const width = Math.max(0, ...containers.map((c) => c.name.length));
    const prefixOf = (c: Container) =>
      flagBool(flags, 'no-log-prefix') ? '' : `${c.name.padEnd(width + 1)} | `;
    const timestamps = flagBool(flags, 'timestamps');
    const lines = containers.flatMap((c) => {
      let own = c.logs.filter((l) => l.time >= since && l.time <= until);
      if (tail !== Infinity) own = tail <= 0 ? [] : own.slice(-tail);
      return own.map((line) => ({ line, prefix: prefixOf(c) }));
    });
    for (const { line, prefix } of lines)
      out.write(line.stream, prefix + formatLogLine(line, timestamps));
    for (const c of containers) discoverContainer(out, c);

    const running = containers.filter((c) => c.state.status === 'running');
    if (flagBool(flags, 'follow') && running.length && untilArg === undefined) {
      if (!env.context.stdoutIsTTY) {
        out.err(
          simulatorMessage(
            'seguir los logs (-f) a través de un pipe todavía no está disponible. Probá sin -f, o con -f sin pipe',
          ),
        );
        return 1;
      }
      out.stream = {
        sources: running.map((c) => ({
          containerId: c.id,
          printed: c.logs.length,
          prefix: prefixOf(c),
        })),
        timestamps,
      };
    }
    return 0;
  };
}

// --- docker compose exec ---

const COMPOSE_EXEC_SPEC: CommandSpec = {
  path: 'docker compose exec',
  flags: [
    { long: 'no-TTY', short: 'T' },
    { long: 'interactive', short: 'i' },
    { long: 'tty', short: 't' },
    { long: 'user', short: 'u', value: true },
    { long: 'workdir', short: 'w', value: true },
    { long: 'env', short: 'e', value: true },
    { long: 'detach', short: 'd' },
  ],
  unsupported: ['index', 'privileged'],
  interspersed: false,
};

/**
 * Runs a command in the service's container. Unlike `docker exec`, Compose gives it a terminal
 * and the keyboard by default (`-T` turns the terminal off), so `docker compose exec api sh`
 * opens a shell without `-it`.
 */
export function composeExec(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const parsed = parseFlags(args, COMPOSE_EXEC_SPEC);
    if (!parsed.ok) {
      out.err(parsed.stderr);
      return parsed.exitCode;
    }
    const flags = parsed.flags;
    const [service, ...command] = flags.operands;
    if (service === undefined || command.length === 0) {
      return tooFewArgs(out, 2, flags.operands.length);
    }
    const project = resolveCompose(env, options, out)?.project;
    if (project === undefined) return 1;
    const container = env.world.containers.find(
      (c) => projectOf(c) === project && serviceOf(c) === service && c.state.status === 'running',
    );
    if (!container) {
      out.err(`service "${service}" is not running\n`);
      return 1;
    }
    // Compose allocates a TTY unless `-T` or its stdout is not a terminal (D161).
    const tty = !flagBool(flags, 'no-TTY') && env.tty && env.context.stdoutIsTTY;
    if (tty && !flagBool(flags, 'detach') && !env.context.stdinIsTTY) {
      // The same check as `docker exec -it`, but Compose ends with 0 (act6-13).
      out.err(STDIN_NOT_A_TERMINAL);
      return 0;
    }
    const forwarded = [
      ...(flagBool(flags, 'detach') ? ['-d'] : tty ? ['-it'] : ['-i']),
      ...(flagValue(flags, 'user') ? ['-u', flagValue(flags, 'user') ?? ''] : []),
      ...(flagValue(flags, 'workdir') ? ['-w', flagValue(flags, 'workdir') ?? ''] : []),
      ...flagValues(flags, 'env').flatMap((e) => ['-e', e]),
    ];
    return exec([...forwarded, container.name, ...command], env, out);
  };
}

// --- docker compose config ---

export type Yaml = string | number | null | Yaml[] | { [key: string]: Yaml };
export type YamlMap = { [key: string]: Yaml };

interface YamlLine {
  indent: number;
  text: string;
}

function unquote(text: string): string {
  const t = text.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"'))
    return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'"))
    return t.slice(1, -1).replace(/''/g, "'");
  return t;
}

/** A comment starts at a `#` after a space, outside quotes. */
function stripComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#' && (i === 0 || line[i - 1] === ' ')) return line.slice(0, i);
  }
  return line;
}

function scalar(text: string): Yaml {
  const t = text.trim();
  if (t === '' || t === '~' || t === 'null') return null;
  if (t.startsWith('[') && t.endsWith(']')) {
    const inner = t.slice(1, -1).trim();
    if (!inner) return [];
    const items: string[] = [];
    let quote: string | null = null;
    let current = '';
    for (const ch of inner) {
      if (quote) {
        if (ch === quote) quote = null;
        current += ch;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        current += ch;
      } else if (ch === ',') {
        items.push(current);
        current = '';
      } else current += ch;
    }
    items.push(current);
    return items.map(unquote);
  }
  if (t === '{}') return {};
  return unquote(t);
}

/** Splits `key: value` at the first `:` followed by a space or the end, outside quotes. */
function splitKey(text: string): [string, string] | null {
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ':' && (i === text.length - 1 || text[i + 1] === ' '))
      return [unquote(text.slice(0, i)), text.slice(i + 1)];
  }
  return null;
}

function parseBlock(lines: YamlLine[], start: number, indent: number): [Yaml, number] {
  const first = lines[start];
  if (!first) return [null, start];
  if (first.text.startsWith('- ') || first.text === '-') {
    const list: Yaml[] = [];
    let i = start;
    while (i < lines.length && lines[i]?.indent === indent && lines[i]?.text.startsWith('-')) {
      const rest = (lines[i]?.text ?? '').slice(1).trim();
      const pair = splitKey(rest);
      if (pair) {
        // `- key: value` starts a map inside the list.
        const nested: YamlLine[] = [{ indent: indent + 2, text: rest }];
        let j = i + 1;
        while (j < lines.length && (lines[j]?.indent ?? 0) > indent)
          nested.push(lines[j++] as YamlLine);
        const [value] = parseBlock(nested, 0, indent + 2);
        list.push(value);
        i = j;
      } else {
        list.push(scalar(rest));
        i++;
      }
    }
    return [list, i];
  }
  const map: YamlMap = {};
  let i = start;
  while (i < lines.length && lines[i]?.indent === indent) {
    const pair = splitKey(lines[i]?.text ?? '');
    if (!pair) {
      i++;
      continue;
    }
    const [key, rest] = pair;
    const next = lines[i + 1];
    if (rest.trim() === '' && next && next.indent > indent) {
      const [value, after] = parseBlock(lines, i + 1, next.indent);
      map[key] = value;
      i = after;
    } else if (rest.trim() === '' && next && next.indent === indent && next.text.startsWith('-')) {
      // A list at the same indentation as its key.
      const [value, after] = parseBlock(lines, i + 1, indent);
      map[key] = value;
      i = after;
    } else {
      map[key] = scalar(rest);
      i++;
    }
  }
  return [map, i];
}

export function parseYaml(text: string): Yaml {
  const lines: YamlLine[] = [];
  for (const raw of text.split('\n')) {
    const line = stripComment(raw).replace(/\s+$/, '');
    if (!line.trim() || line.trim() === '---') continue;
    lines.push({ indent: line.length - line.trimStart().length, text: line.trim() });
  }
  return parseBlock(lines, 0, lines[0]?.indent ?? 0)[0];
}

/**
 * Variables for interpolation: the project directory's `.env` (or the `--env-file` files, read
 * from the current folder), overridden by the shell's environment.
 */
export function projectVars(
  env: CommandEnv,
  dir: string,
  envFiles?: string[],
): Record<string, string> {
  const { shell } = env;
  const paths = envFiles?.length ? envFiles : [`${dir === '/' ? '' : dir}/.env`];
  const vars: Record<string, string> = {};
  for (const path of paths) {
    const found = lookup(shell.fs, shell.cwd, path, shell.user);
    if (found.ok && found.node.kind === 'file')
      Object.assign(vars, parseDotenv(found.node.content));
  }
  return { ...vars, ...shell.env };
}

/** `KEY=VALUE` lines of a `.env`, as Compose reads them. */
export function parseDotenv(text: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const at = line.indexOf('=');
    if (at <= 0) continue;
    vars[
      line
        .slice(0, at)
        .replace(/^export\s+/, '')
        .trim()
    ] = unquote(line.slice(at + 1));
  }
  return vars;
}

/** `${VAR}`, `${VAR:-default}`, `${VAR-default}`, `$VAR` and `$$`, as Compose interpolates. */
function interpolate(text: string, vars: Record<string, string>, missing: Set<string>): string {
  return text.replace(
    /\$\$|\$\{([A-Za-z_][A-Za-z0-9_]*)(?:(:?-)([^}]*))?\}|\$([A-Za-z_][A-Za-z0-9_]*)/g,
    (match, braced?: string, op?: string, fallback?: string, bare?: string) => {
      if (match === '$$') return '$';
      const name = braced ?? bare ?? '';
      const value = vars[name];
      if (op === ':-') return value ? value : (fallback ?? '');
      if (op === '-') return value ?? fallback ?? '';
      if (value === undefined) missing.add(name);
      return value ?? '';
    },
  );
}

export function interpolateAll(
  value: Yaml,
  vars: Record<string, string>,
  missing: Set<string>,
): Yaml {
  if (typeof value === 'string') return interpolate(value, vars, missing);
  if (Array.isArray(value)) return value.map((v) => interpolateAll(v, vars, missing));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, interpolateAll(v, vars, missing)]),
    );
  return value;
}

export const asMap = (value: Yaml | undefined): YamlMap =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
export const asList = (value: Yaml | undefined): Yaml[] => (Array.isArray(value) ? value : []);

/** `256m` → bytes, as Compose writes `mem_limit`. */
export function bytes(text: string): string {
  const m = /^(\d+(?:\.\d+)?)\s*([bkmg]?)b?$/i.exec(text.trim());
  if (!m) return text;
  const unit =
    { '': 1, b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[(m[2] ?? '').toLowerCase()] ?? 1;
  return String(Math.round(Number(m[1]) * unit));
}

const sorted = (map: YamlMap): YamlMap =>
  Object.fromEntries(Object.entries(map).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/**
 * One service in Compose's canonical form: lists of dependencies, ports and volumes become maps
 * with every default spelled out, and keys are sorted.
 */
export function normalizeService(service: YamlMap, projectDir: string): YamlMap {
  const out: YamlMap = {};
  for (const [key, value] of Object.entries(service)) {
    switch (key) {
      case 'command':
      case 'entrypoint':
        out[key] = typeof value === 'string' ? value.split(/\s+/).filter(Boolean) : value;
        break;
      case 'depends_on': {
        const deps: YamlMap = {};
        if (Array.isArray(value)) {
          for (const d of value)
            deps[String(d)] = { condition: 'service_started', required: 'true' };
        } else {
          for (const [d, spec] of Object.entries(asMap(value))) {
            const s = asMap(spec);
            deps[d] = { condition: s.condition ?? 'service_started', required: 'true' };
          }
        }
        out[key] = deps;
        break;
      }
      case 'environment': {
        const env: YamlMap = {};
        if (Array.isArray(value)) {
          for (const pair of value) {
            const text = String(pair);
            const at = text.indexOf('=');
            env[at < 0 ? text : text.slice(0, at)] = at < 0 ? null : text.slice(at + 1);
          }
        } else Object.assign(env, asMap(value));
        out[key] = sorted(env);
        break;
      }
      case 'healthcheck': {
        const hc = asMap(value);
        const test = typeof hc.test === 'string' ? ['CMD-SHELL', hc.test] : hc.test;
        const ordered: YamlMap = {};
        if (test !== undefined) ordered.test = test;
        for (const k of ['timeout', 'interval', 'retries', 'start_period', 'start_interval']) {
          const v = hc[k];
          if (v !== undefined) ordered[k] = k === 'retries' ? Number(v) : v;
        }
        out[key] = ordered;
        break;
      }
      case 'mem_limit':
        out[key] = bytes(String(value));
        break;
      case 'ports':
        out[key] = asList(value).map((p) => {
          const text = String(p);
          const [published, target = published] = text.split(':').slice(-2);
          const [port = '', protocol = 'tcp'] = (target ?? '').split('/');
          return { mode: 'ingress', target: Number(port), published: published ?? '', protocol };
        });
        break;
      case 'volumes':
        out[key] = asList(value).map((v) => {
          if (typeof v !== 'string') return v;
          const parts = v.split(':');
          // `- /data`: only a path inside, an anonymous volume.
          if (parts.length === 1) return { type: 'volume', target: v, volume: {} };
          const [source = '', target = '', mode = ''] = parts;
          const readOnly = mode.split(',').includes('ro') ? { read_only: 'true' } : {};
          if (source.startsWith('.') || source.startsWith('/')) {
            const abs = source.startsWith('/')
              ? source
              : `${projectDir}/${source.replace(/^\.\/?/, '')}`.replace(/\/$/, '');
            return {
              type: 'bind',
              source: abs,
              target,
              ...readOnly,
              bind: { create_host_path: 'true' },
            };
          }
          return { type: 'volume', source, target, ...readOnly, volume: {} };
        });
        break;
      default:
        out[key] = value;
    }
  }
  out.networks ??= { default: null };
  return inComposeOrder(out);
}

/**
 * Compose v5 writes a service's keys in its own order, not alphabetically (reference/outputs/
 * 26-compose-config.txt). Keys the reference did not show go after, sorted.
 */
const SERVICE_KEY_ORDER = [
  'restart',
  'container_name',
  'command',
  'entrypoint',
  'environment',
  'image',
  'mem_limit',
  'networks',
  'build',
  'depends_on',
  'healthcheck',
  'ports',
  'volumes',
];

function inComposeOrder(service: YamlMap): YamlMap {
  const rank = (key: string) => {
    const i = SERVICE_KEY_ORDER.indexOf(key);
    return i < 0 ? SERVICE_KEY_ORDER.length : i;
  };
  return Object.fromEntries(
    Object.entries(service).sort(([a], [b]) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0)),
  );
}

/** Booleans are kept as the strings `'true'`/`'false'` above and written bare. */
const BARE = new Set(['true', 'false']);

function yamlScalar(value: string | number | null, key?: string): string {
  if (value === null) return 'null';
  if (typeof value === 'number') return String(value);
  if (BARE.has(value) && (key === 'required' || key === 'create_host_path')) return value;
  const needsQuotes =
    value === '' ||
    /^(true|false|yes|no|on|off|y|n|null|~)$/i.test(value) ||
    /^[-+]?(\d[\d_]*(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(value) ||
    /^[\s{}[\]&*!|>'"%@`#,?:]/.test(value) ||
    /: | #|\s$/.test(value);
  return needsQuotes ? JSON.stringify(value) : value;
}

/** Writes YAML the way Compose prints it: two-space indent, lists at the key's indentation + 2. */
function toYaml(value: Yaml, indent = 0): string {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const body = toYaml(item, indent + 2);
          return `${pad}- ${body.slice(indent + 2)}`;
        }
        return `${pad}- ${yamlScalar(item as string | number | null)}\n`;
      })
      .join('');
  }
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .map(([k, v]) => {
        if (Array.isArray(v))
          return v.length ? `${pad}${k}:\n${toYaml(v, indent + 2)}` : `${pad}${k}: []\n`;
        if (v && typeof v === 'object')
          return Object.keys(v).length
            ? `${pad}${k}:\n${toYaml(v, indent + 2)}`
            : `${pad}${k}: {}\n`;
        return `${pad}${k}: ${yamlScalar(v, k)}\n`;
      })
      .join('');
  }
  return `${pad}${yamlScalar(value)}\n`;
}

const COMPOSE_CONFIG_SPEC: CommandSpec = {
  path: 'docker compose config',
  flags: [
    { long: 'services' },
    { long: 'volumes' },
    { long: 'images' },
    { long: 'quiet', short: 'q' },
    { long: 'format', value: true },
  ],
  unsupported: [
    'no-interpolate',
    'no-normalize',
    'resolve-image-digests',
    'hash',
    'output',
    'profiles',
  ],
};

/**
 * Prints the project as Compose understands it: the file with `.env` already interpolated and
 * every default spelled out. Secrets in `.env` show up in clear, as in the real command.
 */
export function composeConfig(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const flags = parseOrFail(args, COMPOSE_CONFIG_SPEC, out);
    if (typeof flags === 'number') return flags;
    const format = flagValue(flags, 'format') ?? 'yaml';
    if (format !== 'yaml') {
      out.err(
        simulatorMessage(`--format ${format} todavía no está disponible: probá sin --format`),
      );
      return 1;
    }
    const resolved = resolveCompose(env, options, out);
    if (!resolved) return 1;
    if (!resolved.file) {
      out.err('no configuration file provided: not found\n');
      return 1;
    }
    const { project, file, dir } = resolved;
    const vars = projectVars(env, dir, options.envFiles);
    const missing = new Set<string>();
    const raw = asMap(interpolateAll(parseYaml(file.content), vars, missing));
    for (const name of missing)
      out.err(`WARN[0000] The "${name}" variable is not set. Defaulting to a blank string.\n`);

    const services = asMap(raw.services);
    const volumes = asMap(raw.volumes);
    if (flagBool(flags, 'services')) {
      for (const name of Object.keys(services)) out.out(name + '\n');
      return 0;
    }
    if (flagBool(flags, 'volumes')) {
      for (const name of Object.keys(volumes)) out.out(name + '\n');
      return 0;
    }
    if (flagBool(flags, 'images')) {
      for (const s of Object.values(services)) {
        const image = asMap(s).image;
        if (typeof image === 'string') out.out(image + '\n');
      }
      return 0;
    }
    if (flagBool(flags, 'quiet')) return 0;

    const model: YamlMap = {
      name: project,
      services: Object.fromEntries(
        Object.entries(services)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([name, s]) => [name, normalizeService(asMap(s), dir)]),
      ),
      networks: { default: { name: `${project}_default` } },
    };
    if (Object.keys(volumes).length) {
      model.volumes = Object.fromEntries(
        Object.keys(volumes).map((v) => [v, { name: `${project}_${v}` }]),
      );
    }
    out.out(toYaml(model));
    out.discovered('file', 'compose.yaml');
    return 0;
  };
}
