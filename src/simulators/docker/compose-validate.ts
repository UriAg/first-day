/**
 * What Compose checks before it uses a compose file (script D247, section 7's "Compose validation
 * errors", C9-E2): the YAML must parse, then it must fit the Compose schema. Every Compose
 * command that reads the file runs these checks first and stops with exit 1 on the first error.
 *
 * - **YAML** (go-yaml v3, as compose-go reads it): `failed to parse <path>: yaml: line <N>:
 *   <message>`. The parser here is strict about what a nano-edited compose file gets wrong
 *   (indentation that matches no level, a value that continues on a deeper line with a `:`, a key
 *   without `:`, a tab in the indentation, an unclosed quote, a key written twice), and the line
 *   number follows go-yaml's rule: scanner errors name the problem's line; parser errors name the
 *   line **before** the block that could not go on (its 0-based start line). YAML it does not model
 *   (anchors, tags, block scalars, multi-line flow collections, several documents) answers the
 *   simulator's honest message instead of a guess.
 * - **Schema** (compose-go's JSON schema and its error formatter): `validating <path>: <path in the
 *   file> <message>`, the most specific error first. Modeled: the root keys, each service's keys,
 *   `environment` (a mapping of scalars or a list of strings), `mem_limit` (a number or a
 *   string), `logging` (`driver`, and `options` of scalars that are not booleans), `deploy` and
 *   `deploy.resources` (`limits`/`reservations`, `memory` only as a string).
 * - **After the schema** (compose-go's transform, on the interpolated file; see `sizeErrors`): sizes
 *   that do not parse, and `mem_limit` against `deploy.resources.limits.memory`.
 *
 * TODO(reference): C9-E2, the inner go-yaml messages and their line numbers, the spacing after
 * `validating <path>:` for a root-level error, and the forms marked below.
 */
import { simulatorMessage } from '../shell';
import { asMap, type YamlMap } from './yaml';

// --- YAML ---

type ScalarType = 'str' | 'int' | 'float' | 'bool' | 'null';

type YNode =
  | { kind: 'map'; line: number; entries: { key: string; line: number; value: YNode }[] }
  | { kind: 'seq'; line: number; items: YNode[] }
  | { kind: 'scalar'; line: number; value: string; type: ScalarType; plain: boolean };

interface Line {
  /** 1-based line number in the file. */
  n: number;
  indent: number;
  text: string;
}

/** A YAML error, as go-yaml writes it after `yaml: `. */
class YamlError extends Error {}
/** YAML the simulator does not model: the honest message. */
class Unsupported extends Error {}

/** A scanner error names the problem's line (go-yaml adds one to its 0-based mark). */
const scannerError = (line: number, message: string) => new YamlError(`line ${line}: ${message}`);

/**
 * A parser error names its context's 0-based line (the start of the block that could not go on),
 * or, when that is the file's first line, the problem's 0-based line; no line if both are 0.
 */
function parserError(contextLine: number, problemLine: number, message: string): YamlError {
  const line = contextLine - 1 || problemLine - 1;
  return new YamlError(line > 0 ? `line ${line}: ${message}` : message);
}

const unsupported = (what: string) =>
  new Unsupported(
    `${what} todavía no está disponible en este escenario: acá Compose lee mapas, listas y textos simples`,
  );

/** A comment starts at a `#` at the line's start or after a space, outside quotes. */
function stripComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if ((ch === '"' || ch === "'") && (i === 0 || /[\s:[{,-]/.test(line[i - 1] ?? '')))
      quote = ch;
    else if (ch === '#' && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t'))
      return line.slice(0, i);
  }
  return line;
}

const isSeqItem = (text: string) => text === '-' || text.startsWith('- ');

/** YAML 1.2's core schema for a plain scalar (what go-yaml v3 decodes into an interface). */
function resolve(text: string): ScalarType {
  if (/^(~|null|Null|NULL)?$/.test(text)) return 'null';
  if (/^(true|True|TRUE|false|False|FALSE)$/.test(text)) return 'bool';
  if (/^[-+]?(0|[1-9][0-9_]*|0x[0-9a-fA-F_]+|0o?[0-7_]+)$/.test(text)) return 'int';
  if (/^[-+]?(\.[0-9]+|[0-9][0-9_]*(\.[0-9_]*)?)([eE][-+]?[0-9]+)?$/.test(text)) return 'float';
  if (/^[-+]?\.(inf|Inf|INF)$|^\.(nan|NaN|NAN)$/.test(text)) return 'float';
  return 'str';
}

/** The end of a quoted scalar that starts at `text[0]`, or -1 if it does not close on the line. */
function quoteEnd(text: string): number {
  const q = text[0];
  for (let i = 1; i < text.length; i++) {
    if (q === '"' && text[i] === '\\') {
      i++;
      continue;
    }
    if (text[i] === q) {
      if (q === "'" && text[i + 1] === "'") {
        i++;
        continue;
      }
      return i;
    }
  }
  return -1;
}

const unquoteText = (text: string): string =>
  text[0] === '"'
    ? text.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    : text.slice(1, -1).replace(/''/g, "'");

/** Splits `key: value` at the first `:` followed by a space or the end, outside quotes. */
function splitKey(text: string): [string, string] | null {
  if (text.startsWith('"') || text.startsWith("'")) {
    const end = quoteEnd(text);
    if (end < 0) return null;
    const after = text.slice(end + 1);
    const m = /^\s*:(\s|$)/.exec(after);
    if (!m) return null;
    return [unquoteText(text.slice(0, end + 1)), after.slice(after.indexOf(':') + 1)];
  }
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ':' && (i === text.length - 1 || text[i + 1] === ' '))
      return [text.slice(0, i).trimEnd(), text.slice(i + 1)];
  }
  return null;
}

/** Items of a one-line flow list (`["CMD", "curl"]`), quotes kept per item. */
function flowItems(inner: string): string[] {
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
      items.push(current.trim());
      current = '';
    } else if (ch === '[' || ch === ']' || ch === '{' || ch === '}') {
      throw unsupported('una lista o un mapa adentro de [ … ]');
    } else current += ch;
  }
  if (current.trim() || items.length) items.push(current.trim());
  return items;
}

function scalarNode(text: string, line: number): YNode {
  if (text.startsWith('"') || text.startsWith("'")) {
    const end = quoteEnd(text);
    if (end < 0) throw scannerError(line, 'found unexpected end of stream');
    if (text.slice(end + 1).trim() !== '')
      throw parserError(line, line, 'did not find expected key');
    return { kind: 'scalar', line, value: unquoteText(text), type: 'str', plain: false };
  }
  return { kind: 'scalar', line, value: text, type: resolve(text), plain: true };
}

/** A value written on its key's (or its `-`'s) line. */
function inlineValue(text: string, line: number): YNode {
  const t = text.trim();
  if (/^[|>]/.test(t)) throw unsupported('un bloque de texto con | o >');
  if (/^[&*!]/.test(t)) throw unsupported('anclas, alias y etiquetas de YAML (&, *, !)');
  if (t.startsWith('[')) {
    if (!t.endsWith(']')) throw unsupported('una lista [ … ] en varias líneas');
    const items = flowItems(t.slice(1, -1));
    return { kind: 'seq', line, items: items.map((i) => scalarNode(i, line)) };
  }
  if (t.startsWith('{')) {
    if (!t.endsWith('}')) throw unsupported('un mapa { … } en varias líneas');
    const entries = flowItems(t.slice(1, -1)).map((pair) => {
      const kv = splitKey(pair);
      if (!kv) throw unsupported('esa forma de mapa { … }');
      return { key: kv[0], line, value: scalarNode(kv[1].trim(), line) };
    });
    return { kind: 'map', line, entries };
  }
  if (!t.startsWith('"') && !t.startsWith("'") && splitKey(t))
    throw scannerError(line, 'mapping values are not allowed in this context');
  return scalarNode(t, line);
}

class Parser {
  private i = 0;
  readonly duplicates: { line: number; key: string; first: number }[] = [];

  constructor(private readonly lines: Line[]) {}

  parse(): YNode | undefined {
    const first = this.lines[0];
    if (!first) return undefined;
    if (this.lines.length === 1 && !isSeqItem(first.text) && !splitKey(first.text))
      throw unsupported('un archivo que es un solo valor');
    const root = this.block(first.indent, false);
    const left = this.lines[this.i];
    if (left) throw parserError(0, left.n, 'did not find expected <document start>');
    return root;
  }

  private block(indent: number, compact: boolean): YNode {
    const line = this.lines[this.i] as Line;
    return isSeqItem(line.text) ? this.seq(indent, line.n, compact) : this.map(indent, line.n);
  }

  /** What comes after a key or a `-` with nothing on its line. */
  private nested(indent: number, line: number, sameIndentSeq: boolean): YNode {
    const next = this.lines[this.i];
    if (next && next.indent > indent) return this.block(next.indent, false);
    if (sameIndentSeq && next && next.indent === indent && isSeqItem(next.text))
      return this.seq(indent, next.n, true);
    return { kind: 'scalar', line, value: '', type: 'null', plain: true };
  }

  /** Deeper lines after a value on its own line: a plain one goes on, anything else is an error. */
  private continuation(value: YNode, indent: number, context: number): YNode {
    let current = value;
    for (let next = this.lines[this.i]; next && next.indent > indent; next = this.lines[this.i]) {
      if (current.kind !== 'scalar' || !current.plain)
        throw parserError(context, next.n, 'did not find expected key');
      if (splitKey(next.text))
        throw scannerError(next.n, 'mapping values are not allowed in this context');
      const text = `${current.value} ${next.text}`;
      current = { ...current, value: text, type: resolve(text) };
      this.i++;
    }
    return current;
  }

  private map(indent: number, start: number): YNode {
    const entries: { key: string; line: number; value: YNode }[] = [];
    const seen = new Map<string, number>();
    for (let line = this.lines[this.i]; line; line = this.lines[this.i]) {
      if (line.indent < indent) break;
      if (line.indent > indent) throw parserError(start, line.n, 'did not find expected key');
      if (isSeqItem(line.text)) throw parserError(start, line.n, 'did not find expected key');
      if (line.text.startsWith('? ')) throw unsupported('las claves complejas de YAML (?)');
      const pair = splitKey(line.text);
      if (!pair) {
        if (/^["']/.test(line.text) && quoteEnd(line.text) < 0)
          throw scannerError(line.n, 'found unexpected end of stream');
        throw scannerError(line.n, "could not find expected ':'");
      }
      const [key, rest] = pair;
      const first = seen.get(key);
      if (first !== undefined) this.duplicates.push({ line: line.n, key, first });
      else seen.set(key, line.n);
      this.i++;
      const value =
        rest.trim() === ''
          ? this.nested(indent, line.n, true)
          : this.continuation(inlineValue(rest, line.n), indent, start);
      entries.push({ key, line: line.n, value });
    }
    return { kind: 'map', line: start, entries };
  }

  private seq(indent: number, start: number, compact: boolean): YNode {
    const items: YNode[] = [];
    for (let line = this.lines[this.i]; line; line = this.lines[this.i]) {
      if (line.indent < indent) break;
      if (line.indent > indent || !isSeqItem(line.text)) {
        // A compact list (at its key's indentation) ends where the next key starts.
        if (compact && line.indent === indent) break;
        throw parserError(start, line.n, "did not find expected '-' indicator");
      }
      const rest = line.text.slice(1).trimStart();
      const column = indent + (line.text.length - rest.length);
      if (rest === '') {
        this.i++;
        items.push(this.nested(indent, line.n, false));
      } else if (isSeqItem(rest)) {
        throw unsupported('una lista adentro de otra en la misma línea (- -)');
      } else if (splitKey(rest)) {
        // `- key: value` starts a map at the key's column.
        this.lines[this.i] = { n: line.n, indent: column, text: rest };
        items.push(this.map(column, line.n));
      } else {
        this.i++;
        items.push(this.continuation(inlineValue(rest, line.n), indent, start));
      }
    }
    return { kind: 'seq', line: start, items };
  }
}

/** The file as go-yaml reads it, or its error after `yaml: `. */
function parseStrict(
  content: string,
):
  { ok: true; root: YNode | undefined } | { ok: false; yaml: string } | { ok: false; sim: string } {
  const lines: Line[] = [];
  try {
    const raw = content.split('\n');
    for (let n = 0; n < raw.length; n++) {
      const text = stripComment((raw[n] ?? '').replace(/\r$/, '')).replace(/\s+$/, '');
      if (!text.trim()) continue;
      const lead = /^[ \t]*/.exec(text)?.[0] ?? '';
      // A tab can never indent YAML (go-yaml's scanner stops on it).
      if (lead.includes('\t'))
        throw scannerError(n + 1, 'found character that cannot start any token');
      const trimmed = text.trim();
      if (trimmed === '---' && lines.length === 0) continue;
      if (trimmed === '---' || trimmed === '...') throw unsupported('varios documentos YAML');
      lines.push({ n: n + 1, indent: lead.length, text: trimmed });
    }
    const parser = new Parser(lines);
    const root = parser.parse();
    if (parser.duplicates.length) {
      // A key twice is a decoding error, reported after the whole file parsed.
      // TODO(reference): C9-E2, compose-go's form of go-yaml's unmarshal errors.
      return {
        ok: false,
        yaml:
          'unmarshal errors:\n' +
          parser.duplicates
            .map(
              (d) => `  line ${d.line}: mapping key "${d.key}" already defined at line ${d.first}`,
            )
            .join('\n'),
      };
    }
    return { ok: true, root };
  } catch (e) {
    if (e instanceof YamlError) return { ok: false, yaml: e.message };
    if (e instanceof Unsupported) return { ok: false, sim: e.message };
    throw e;
  }
}

// --- Schema ---

const ROOT_KEYS = [
  'version',
  'name',
  'include',
  'services',
  'networks',
  'volumes',
  'secrets',
  'configs',
  'models',
];

/** compose-spec's service properties. */
const SERVICE_KEYS = new Set([
  'annotations',
  'attach',
  'build',
  'blkio_config',
  'cap_add',
  'cap_drop',
  'cgroup',
  'cgroup_parent',
  'command',
  'configs',
  'container_name',
  'cpu_count',
  'cpu_percent',
  'cpu_shares',
  'cpu_quota',
  'cpu_period',
  'cpu_rt_period',
  'cpu_rt_runtime',
  'cpus',
  'cpuset',
  'credential_spec',
  'depends_on',
  'deploy',
  'develop',
  'device_cgroup_rules',
  'devices',
  'dns',
  'dns_opt',
  'dns_search',
  'domainname',
  'entrypoint',
  'env_file',
  'label_file',
  'environment',
  'expose',
  'extends',
  'external_links',
  'extra_hosts',
  'gpus',
  'group_add',
  'healthcheck',
  'hostname',
  'image',
  'init',
  'ipc',
  'isolation',
  'labels',
  'links',
  'logging',
  'mac_address',
  'mem_limit',
  'mem_reservation',
  'mem_swappiness',
  'memswap_limit',
  'models',
  'network_mode',
  'networks',
  'oom_kill_disable',
  'oom_score_adj',
  'pid',
  'pids_limit',
  'platform',
  'ports',
  'post_start',
  'pre_stop',
  'privileged',
  'profiles',
  'provider',
  'pull_policy',
  'pull_refresh_after',
  'read_only',
  'restart',
  'runtime',
  'scale',
  'security_opt',
  'shm_size',
  'secrets',
  'sysctls',
  'stdin_open',
  'stop_grace_period',
  'stop_signal',
  'storage_opt',
  'tmpfs',
  'tty',
  'ulimits',
  'use_api_socket',
  'user',
  'uts',
  'userns_mode',
  'volumes',
  'volumes_from',
  'working_dir',
]);

const DEPLOY_KEYS = [
  'mode',
  'replicas',
  'labels',
  'rollback_config',
  'update_config',
  'resources',
  'restart_policy',
  'placement',
  'endpoint_mode',
];

interface SchemaError {
  path: string[];
  message: string;
  /** compose-go reports the deepest error; an unknown key counts one level deeper. */
  specificity: number;
}

type JsonType = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';

function typeOf(node: YNode): JsonType {
  if (node.kind === 'map') return 'object';
  if (node.kind === 'seq') return 'array';
  return { str: 'string', int: 'number', float: 'number', bool: 'boolean', null: 'null' }[
    node.type
  ] as JsonType;
}

/** compose-go's `humanReadableType`: `object` is a mapping; several are sorted and joined. */
function humanType(want: JsonType[]): string {
  const names = want.map((w) => (w === 'object' ? 'mapping' : w));
  if (names.length === 1) return names[0] ?? '';
  names.sort();
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1] ?? ''}`;
}

class Validator {
  readonly errors: SchemaError[] = [];

  private type(node: YNode, path: string[], want: JsonType[]): boolean {
    if (want.includes(typeOf(node))) return true;
    this.errors.push({
      path,
      message: `must be a ${humanType(want)}`,
      specificity: path.length,
    });
    return false;
  }

  /** Keys the schema does not have (`x-` extensions are always allowed). */
  private keys(node: YNode, path: string[], allowed: (key: string) => boolean): void {
    if (node.kind !== 'map') return;
    const extra = node.entries.map((e) => e.key).filter((k) => !k.startsWith('x-') && !allowed(k));
    if (!extra.length) return;
    this.errors.push({
      path,
      message: `additional properties ${extra.map((k) => `'${k}'`).join(', ')} not allowed`,
      specificity: path.length + 1,
    });
  }

  private entry(node: YNode, key: string): YNode | undefined {
    return node.kind === 'map' ? node.entries.find((e) => e.key === key)?.value : undefined;
  }

  root(node: YNode): void {
    if (!this.type(node, [], ['object'])) return;
    this.keys(node, [], (k) => ROOT_KEYS.includes(k));
    const services = this.entry(node, 'services');
    if (!services || !this.type(services, ['services'], ['object'])) return;
    if (services.kind !== 'map') return;
    this.keys(services, ['services'], (k) => /^[a-zA-Z0-9._-]+$/.test(k));
    for (const { key, value } of services.entries) this.service(value, ['services', key]);
  }

  private service(node: YNode, path: string[]): void {
    if (!this.type(node, path, ['object'])) return;
    this.keys(node, path, (k) => SERVICE_KEYS.has(k));
    const env = this.entry(node, 'environment');
    if (env) this.environment(env, [...path, 'environment']);
    const mem = this.entry(node, 'mem_limit');
    if (mem) this.type(mem, [...path, 'mem_limit'], ['number', 'string']);
    const logging = this.entry(node, 'logging');
    if (logging) this.logging(logging, [...path, 'logging']);
    const deploy = this.entry(node, 'deploy');
    if (deploy) this.deploy(deploy, [...path, 'deploy']);
  }

  /** `list_or_dict`: a mapping of scalars, or a list of strings. */
  private environment(node: YNode, path: string[]): void {
    if (node.kind === 'map') {
      for (const { key, value } of node.entries)
        this.type(value, [...path, key], ['string', 'number', 'boolean', 'null']);
    } else if (node.kind === 'seq') {
      // TODO(reference): C9-E2, the error for an environment list.
      node.items.forEach((item, i) => this.type(item, [...path, String(i)], ['string']));
    } else this.type(node, path, ['object', 'array']);
  }

  private logging(node: YNode, path: string[]): void {
    if (!this.type(node, path, ['object'])) return;
    this.keys(node, path, (k) => k === 'driver' || k === 'options');
    const driver = this.entry(node, 'driver');
    if (driver) this.type(driver, [...path, 'driver'], ['string']);
    const options = this.entry(node, 'options');
    if (!options || !this.type(options, [...path, 'options'], ['object', 'null'])) return;
    if (options.kind !== 'map') return;
    // TODO(reference): C9-E2, an unquoted `compress: true` refused by the schema.
    for (const { key, value } of options.entries)
      this.type(value, [...path, 'options', key], ['string', 'number', 'null']);
  }

  private deploy(node: YNode, path: string[]): void {
    if (!this.type(node, path, ['object', 'null']) || node.kind !== 'map') return;
    this.keys(node, path, (k) => DEPLOY_KEYS.includes(k));
    const resources = this.entry(node, 'resources');
    if (!resources || !this.type(resources, [...path, 'resources'], ['object'])) return;
    const at = [...path, 'resources'];
    this.keys(resources, at, (k) => k === 'limits' || k === 'reservations');
    const limits = this.entry(resources, 'limits');
    if (limits && this.type(limits, [...at, 'limits'], ['object'])) {
      this.keys(limits, [...at, 'limits'], (k) => ['cpus', 'memory', 'pids'].includes(k));
      const memory = this.entry(limits, 'memory');
      if (memory) this.type(memory, [...at, 'limits', 'memory'], ['string']);
    }
    const reservations = this.entry(resources, 'reservations');
    if (reservations && this.type(reservations, [...at, 'reservations'], ['object'])) {
      this.keys(reservations, [...at, 'reservations'], (k) =>
        ['cpus', 'memory', 'generic_resources', 'devices'].includes(k),
      );
      const memory = this.entry(reservations, 'memory');
      if (memory) this.type(memory, [...at, 'reservations', 'memory'], ['string']);
    }
  }
}

/**
 * Why Compose would refuse this file before doing anything (the text to print on stderr, with
 * its newline), or undefined when it parses and fits the schema.
 */
export function composeFileError(path: string, content: string): string | undefined {
  const parsed = parseStrict(content);
  if (!parsed.ok) {
    if ('sim' in parsed) return simulatorMessage(parsed.sim);
    return `failed to parse ${path}: yaml: ${parsed.yaml}\n`;
  }
  if (!parsed.root) {
    return simulatorMessage(
      `${path} está vacío, y lo que responde Compose a un archivo vacío todavía no está disponible en este escenario`,
    );
  }
  const validator = new Validator();
  validator.root(parsed.root);
  let worst: SchemaError | undefined;
  for (const e of validator.errors) if (!worst || e.specificity > worst.specificity) worst = e;
  if (!worst) return undefined;
  // TODO(reference): C9-E2, compose-go joins an empty (root) path and the message with a space,
  // which may print two spaces after the colon; the script's verified form has one.
  const where = worst.path.length ? `${worst.path.join('.')} ` : '';
  return `validating ${path}: ${where}${worst.message}\n`;
}

// --- After the schema: sizes ---

/**
 * docker/go-units `RAMInBytes`, which Compose uses for `mem_limit` and
 * `deploy.resources.limits.memory`: binary units, an optional `i` and `b` (`1g`, `1G`, `1gb`,
 * `1GiB`, `1024m`, `1073741824`). Undefined for what it refuses.
 */
export function ramInBytes(text: string): number | undefined {
  const m = /^(\d+(?:\.\d+)?) ?([kmgtp])?i?b?$/i.exec(text.trim());
  if (!m) return undefined;
  const power = ' kmgtp'.indexOf((m[2] ?? ' ').toLowerCase());
  return Math.round(Number(m[1]) * 1024 ** Math.max(0, power));
}

/**
 * Compose's checks on sizes, after interpolation (the file already fits the schema): each
 * `mem_limit` and `deploy.resources.limits.memory` must be a size, and both, when set, must agree.
 */
export function sizeErrors(raw: YamlMap): string | undefined {
  for (const [name, value] of Object.entries(asMap(raw.services))) {
    const service = asMap(value);
    const sizes: Record<string, number | undefined> = {};
    const memory = asMap(asMap(asMap(service.deploy).resources).limits).memory;
    for (const [key, v] of [
      ['mem_limit', service.mem_limit],
      ['deploy.resources.limits.memory', memory],
    ] as const) {
      if (v === undefined || v === null) continue;
      const parsed = ramInBytes(String(v));
      if (parsed === undefined) {
        // TODO(reference): compose-go's wrapping of go-units' `invalid size: '<value>'`.
        return simulatorMessage(
          `Compose no acepta '${String(v)}' como tamaño en ${key} de ${name} (probá con algo como 512m o 1g); su mensaje exacto todavía no está disponible en este escenario`,
        );
      }
      sizes[key] = parsed;
    }
    const a = sizes.mem_limit;
    const b = sizes['deploy.resources.limits.memory'];
    if (a !== undefined && b !== undefined && a !== 0 && b !== 0 && a !== b) {
      // compose-go's consistency check. TODO(reference): capture it on Compose 5.8.
      return `services.${name}: can't set distinct values on 'mem_limit' and 'deploy.resources.limits.memory': invalid compose project\n`;
    }
  }
  return undefined;
}
