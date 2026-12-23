/**
 * What Compose checks before it uses a compose file (script D247 and D251). Every Compose command
 * that reads the file runs these checks first and stops with exit 1 on the first error. The texts
 * and their line numbers are Compose v5.8.1's (reference/outputs/edit-*.txt).
 *
 * - **YAML**: `failed to parse <path>: yaml: line <N>: <message>`. The parser here is strict about
 *   what a nano-edited compose file gets wrong (indentation that matches no level, a value that
 *   continues on a deeper line with a `:`, a key without `:`, a tab in the indentation, an unclosed
 *   quote, a key written twice). The line is where the reader stopped, not always where the mistake
 *   is: a key without its `:` is noticed on the next line. YAML it does not model (anchors, tags,
 *   block scalars, multi-line flow collections, several documents) answers the simulator's honest
 *   message instead of a guess.
 * - **`services` is a mapping of mappings**: checked before the schema (compose-go's `extends`
 *   step), so without the `validating` prefix.
 * - **Schema**: `validating <path>: <path in the file> <message>`, the most specific error first.
 *   Modeled: the root keys, `networks` and `volumes`, each service's keys, `environment` (a mapping
 *   of scalars or a list of strings), a service's `networks`, `mem_limit` (a number or a string),
 *   `logging` (`driver`, and `options` of scalars that are not booleans), `deploy` and
 *   `deploy.resources` (`limits`/`reservations`, `memory` only as a string).
 * - **After the schema**, on the interpolated file: see `modelError`.
 */
import { simulatorMessage } from '../shell';
import { asList, asMap, type Yaml, type YamlMap } from './yaml';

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

/** A YAML error, as go-yaml writes it after `yaml: `: the line where it stopped reading. */
class YamlError extends Error {
  constructor(
    readonly line: number,
    message: string,
  ) {
    super(`line ${line}: ${message}`);
  }
}
/** YAML the simulator does not model: the honest message. */
class Unsupported extends Error {}
/** A quote that does not close on its line: it swallows the lines up to the next one like it. */
class OpenQuote extends Error {
  constructor(
    readonly line: number,
    readonly quote: string,
  ) {
    super();
  }
}

const EXPECTED_KEY = 'did not find expected key';
const EXPECTED_ITEM = "did not find expected '-' indicator";
const NESTED_MAPPING = 'mapping values are not allowed in this context';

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
    if (text[i] === ':' && (i === text.length - 1 || /[ \t]/.test(text[i + 1] ?? '')))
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
    if (end < 0) throw new OpenQuote(line, text[0] ?? '');
    if (text.slice(end + 1).trim() !== '') throw new YamlError(line, EXPECTED_KEY);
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
    throw new YamlError(line, NESTED_MAPPING);
  if (isSeqItem(t))
    throw new YamlError(line, 'block sequence entries are not allowed in this context');
  return scalarNode(t, line);
}

class Parser {
  private i = 0;
  readonly duplicates: { line: number; key: string; first: number }[] = [];

  constructor(
    private readonly lines: Line[],
    /** The file's lines as written: a key without its `:` is noticed on the next one. */
    private readonly raw: string[],
  ) {}

  parse(): YNode | undefined {
    const first = this.lines[0];
    if (!first) return undefined;
    const root = this.block(first.indent, -1, false);
    const left = this.lines[this.i];
    if (left) throw new YamlError(left.n, 'did not find expected <document start>');
    if (root.kind === 'scalar') throw unsupported('un archivo que es un solo valor');
    return root;
  }

  /** The value that starts on the current line, inside a block at `parent`. */
  private block(indent: number, parent: number, compact: boolean): YNode {
    const line = this.lines[this.i] as Line;
    if (isSeqItem(line.text)) return this.seq(indent, line.n, compact);
    if (splitKey(line.text) || line.text.startsWith('? ')) return this.map(indent, line.n);
    // A plain text on its own line (a first key without its `:` reads as one).
    this.i++;
    return this.continuation(inlineValue(line.text, line.n), parent, EXPECTED_KEY);
  }

  /** What comes after a key or a `-` with nothing on its line. */
  private nested(indent: number, line: number, sameIndentSeq: boolean): YNode {
    const next = this.lines[this.i];
    if (next && next.indent > indent) return this.block(next.indent, indent, false);
    if (sameIndentSeq && next && next.indent === indent && isSeqItem(next.text))
      return this.seq(indent, next.n, true);
    return { kind: 'scalar', line, value: '', type: 'null', plain: true };
  }

  /** Deeper lines after a value on its own line: a plain one goes on, anything else is an error. */
  private continuation(value: YNode, indent: number, expected: string): YNode {
    let current = value;
    for (let next = this.lines[this.i]; next && next.indent > indent; next = this.lines[this.i]) {
      if (current.kind !== 'scalar' || !current.plain) throw new YamlError(next.n, expected);
      if (splitKey(next.text)) throw new YamlError(next.n, NESTED_MAPPING);
      const text = `${current.value} ${next.text}`;
      current = { ...current, value: text, type: resolve(text) };
      this.i++;
    }
    return current;
  }

  /**
   * A text where a key must be, without its `:`. The reader goes on over deeper lines (the text
   * could continue there) and complains where it stops: the next line, or the file's end.
   */
  private missingColon(line: Line): never {
    const quote = line.text[0] ?? '';
    if (/["']/.test(quote) && quoteEnd(line.text) < 0) throw new OpenQuote(line.n, quote);
    let at = line.n;
    for (; at < this.raw.length; at++) {
      const text = stripComment(this.raw[at] ?? '');
      const continues =
        text.length - text.trimStart().length > line.indent && !splitKey(text.trim());
      if ((this.raw[at] ?? '').trim() && !continues) break;
    }
    throw new YamlError(Math.min(at + 1, this.raw.length), "could not find expected ':'");
  }

  private map(indent: number, start: number): YNode {
    const entries: { key: string; line: number; value: YNode }[] = [];
    const seen = new Map<string, number>();
    for (let line = this.lines[this.i]; line; line = this.lines[this.i]) {
      if (line.indent < indent) break;
      if (line.indent > indent || isSeqItem(line.text)) throw new YamlError(line.n, EXPECTED_KEY);
      if (line.text.startsWith('? ')) throw unsupported('las claves complejas de YAML (?)');
      const pair = splitKey(line.text);
      if (!pair) return this.missingColon(line);
      const [key, rest] = pair;
      const first = seen.get(key);
      if (first !== undefined) this.duplicates.push({ line: line.n, key, first });
      else seen.set(key, line.n);
      this.i++;
      const value =
        rest.trim() === ''
          ? this.nested(indent, line.n, true)
          : this.continuation(inlineValue(rest, line.n), indent, EXPECTED_KEY);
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
        if (line.indent === indent && !splitKey(line.text)) return this.missingColon(line);
        throw new YamlError(line.n, EXPECTED_ITEM);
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
        items.push(this.continuation(inlineValue(rest, line.n), indent, EXPECTED_ITEM));
      }
    }
    return { kind: 'seq', line: start, items };
  }
}

/** Whether a line ends in a plain (unquoted) text, which the next line could continue. */
function endsInPlainText(text: string): boolean {
  let rest = text;
  while (isSeqItem(rest)) rest = rest.slice(1).trim();
  const pair = splitKey(rest);
  const value = pair ? pair[1].trim() : rest;
  return value !== '' && !/^["'[{]/.test(value);
}

/** What go-yaml says of a quote that does not close on its line. */
function openQuoteError(raw: string[], open: OpenQuote): YamlError | Unsupported {
  const own = (raw[open.line - 1] ?? '').trim();
  for (let n = open.line; n < raw.length; n++) {
    // The text goes on until the next quote like it, wherever that is.
    const text = raw[n] ?? '';
    const end = quoteEnd(open.quote + text);
    if (end < 0) continue;
    const after = stripComment(text.slice(end)).trim();
    if (!after || own.includes('[') || own.includes('{') || after.startsWith(':'))
      return unsupported('un texto entre comillas en varias líneas');
    return new YamlError(
      n + 1,
      isSeqItem(own) && !splitKey(own.slice(1).trim()) ? EXPECTED_ITEM : EXPECTED_KEY,
    );
  }
  return new YamlError(raw.length, 'found unexpected end of stream');
}

/** The file as go-yaml reads it, or its error after `yaml: `. */
function parseStrict(
  content: string,
):
  { ok: true; root: YNode | undefined } | { ok: false; yaml: string } | { ok: false; sim: string } {
  const raw = content.split('\n').map((l) => l.replace(/\r$/, ''));
  const lines: Line[] = [];
  let tab: YamlError | undefined;
  try {
    // Whether the line before ends in a text the next one could continue (a comment ends it).
    let open = false;
    for (let n = 0; n < raw.length; n++) {
      const whole = raw[n] ?? '';
      const lead = /^[ \t]*/.exec(whole)?.[0] ?? '';
      const spaces = lead.indexOf('\t');
      // A tab can never indent YAML; past the indentation of an open text it is just a space.
      if (spaces >= 0 && !(open && spaces > (lines.at(-1)?.indent ?? 0))) {
        tab = new YamlError(
          n + 1,
          open
            ? 'found a tab character that violates indentation'
            : 'found character that cannot start any token',
        );
        break;
      }
      const text = stripComment(whole).trimEnd();
      const trimmed = text.trim();
      if (trimmed) open = endsInPlainText(trimmed);
      if (text !== whole.trimEnd()) open = false;
      if (!trimmed || (trimmed === '---' && lines.length === 0)) continue;
      if (trimmed === '---' || trimmed === '...') throw unsupported('varios documentos YAML');
      lines.push({ n: n + 1, indent: lead.length, text: trimmed });
    }
    const parser = new Parser(lines, raw);
    const root = parser.parse();
    if (tab) throw tab;
    const twice = parser.duplicates[0];
    if (twice && root) {
      // compose-go stops at the first one, inside an error on the line where the file's mapping
      // starts.
      return {
        ok: false,
        yaml: `construct errors: line ${root.line}: line ${twice.line}: mapping key "${twice.key}" already defined at line ${twice.first}`,
      };
    }
    return { ok: true, root };
  } catch (e) {
    const error = e instanceof OpenQuote ? openQuoteError(raw, e) : e;
    // The tab comes first when the reader would have gone past it.
    if (error instanceof YamlError)
      return { ok: false, yaml: (tab && error.line >= tab.line ? tab : error).message };
    if (error instanceof Unsupported) return { ok: false, sim: error.message };
    throw error;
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

const NETWORK_KEYS = [
  'name',
  'driver',
  'driver_opts',
  'ipam',
  'external',
  'internal',
  'enable_ipv4',
  'enable_ipv6',
  'attachable',
  'labels',
];

const VOLUME_KEYS = ['name', 'driver', 'driver_opts', 'external', 'labels'];

const SERVICE_NETWORK_KEYS = [
  'aliases',
  'interface_name',
  'ipv4_address',
  'ipv6_address',
  'link_local_ips',
  'mac_address',
  'driver_opts',
  'gw_priority',
  'priority',
];

/** compose-go reports the error with the deepest path. */
interface SchemaError {
  path: string[];
  message: string;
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
    this.errors.push({ path, message: `must be a ${humanType(want)}` });
    return false;
  }

  /** Keys the schema does not have (`x-` extensions are always allowed). */
  private extraKeys(node: YNode, allowed: (key: string) => boolean): string[] {
    if (node.kind !== 'map') return [];
    return node.entries.map((e) => e.key).filter((k) => !k.startsWith('x-') && !allowed(k));
  }

  /** Several extra keys come in no fixed order in Compose; here, sorted. */
  private keys(node: YNode, path: string[], allowed: (key: string) => boolean): void {
    const extra = this.extraKeys(node, allowed).sort();
    if (!extra.length) return;
    this.errors.push({
      path,
      message: `additional properties ${extra.map((k) => `'${k}'`).join(', ')} not allowed`,
    });
  }

  private entry(node: YNode, key: string): YNode | undefined {
    return node.kind === 'map' ? node.entries.find((e) => e.key === key)?.value : undefined;
  }

  root(node: YNode): void {
    if (!this.type(node, [], ['object'])) return;
    this.keys(node, [], (k) => ROOT_KEYS.includes(k));
    this.named(node, 'networks', NETWORK_KEYS);
    this.named(node, 'volumes', VOLUME_KEYS);
    const services = this.entry(node, 'services');
    if (!services || !this.type(services, ['services'], ['object'])) return;
    if (services.kind !== 'map') return;
    this.keys(services, ['services'], (k) => /^[a-zA-Z0-9._-]+$/.test(k));
    for (const { key, value } of services.entries) this.service(value, ['services', key]);
  }

  /** The root's `networks` and `volumes`: a mapping of names, each with its keys or nothing. */
  private named(root: YNode, key: string, allowed: string[]): void {
    const node = this.entry(root, key);
    if (!node || !this.type(node, [key], ['object']) || node.kind !== 'map') return;
    for (const { key: name, value } of node.entries) {
      if (this.type(value, [key, name], ['object', 'null']))
        this.keys(value, [key, name], (k) => allowed.includes(k));
    }
  }

  private service(node: YNode, path: string[]): void {
    if (!this.type(node, path, ['object'])) return;
    // The schema refuses a service's unknown keys one by one, each at its own path.
    for (const key of this.extraKeys(node, (k) => SERVICE_KEYS.has(k)))
      this.errors.push({ path: [...path, key], message: 'false schema' });
    const networks = this.entry(node, 'networks');
    if (networks) this.serviceNetworks(networks, [...path, 'networks']);
    const env = this.entry(node, 'environment');
    if (env) this.environment(env, [...path, 'environment']);
    const mem = this.entry(node, 'mem_limit');
    if (mem) this.type(mem, [...path, 'mem_limit'], ['number', 'string']);
    const logging = this.entry(node, 'logging');
    if (logging) this.logging(logging, [...path, 'logging']);
    const deploy = this.entry(node, 'deploy');
    if (deploy) this.deploy(deploy, [...path, 'deploy']);
  }

  /** A list of names, or a mapping of names, each with its options or nothing. */
  private serviceNetworks(node: YNode, path: string[]): void {
    if (node.kind === 'map') {
      for (const { key, value } of node.entries) {
        if (this.type(value, [...path, key], ['object', 'null']))
          this.keys(value, [...path, key], (k) => SERVICE_NETWORK_KEYS.includes(k));
      }
    } else if (node.kind === 'seq') {
      node.items.forEach((item, i) => this.type(item, [...path, String(i)], ['string']));
      // Compose names only the list here (reference/outputs/edit-net-in-service-empty.txt).
    } else this.type(node, path, ['array']);
  }

  /** `list_or_dict`: a mapping of scalars, or a list of strings. */
  private environment(node: YNode, path: string[]): void {
    if (node.kind === 'map') {
      for (const { key, value } of node.entries)
        this.type(value, [...path, key], ['string', 'number', 'boolean', 'null']);
    } else if (node.kind === 'seq') {
      // TODO(reference): the error for an environment list.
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
 * What of `services` is not a mapping (compose-go looks at it for `extends`, before the schema; a
 * service with nothing under it is left to the schema).
 */
function servicesError(root: YNode): string | undefined {
  if (root.kind !== 'map') return undefined;
  const services = root.entries.find((e) => e.key === 'services')?.value;
  if (!services) return undefined;
  if (services.kind !== 'map') return 'services';
  const bad = services.entries.find(
    ({ value }) => value.kind !== 'map' && typeOf(value) !== 'null',
  );
  return bad && `services.${bad.key}`;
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
  const notMapping = servicesError(parsed.root);
  if (notMapping !== undefined) return `${notMapping} must be a mapping\n`;
  const validator = new Validator();
  validator.root(parsed.root);
  let worst: SchemaError | undefined;
  for (const e of validator.errors) if (!worst || e.path.length > worst.path.length) worst = e;
  // At the root the path is empty, and its space stays.
  return worst && `validating ${path}: ${worst.path.join('.')} ${worst.message}\n`;
}

// --- After the schema ---

/** A size's bytes, or go-units' error (`units.RAMInBytes`, step by step). */
function parseSize(text: string): { bytes: number } | { error: string } {
  const invalid = { error: `invalid size: '${text}'` };
  const at = text.search(/[^0-9. ]*$/);
  if (at === 0) return invalid;
  const number = text.slice(0, at).replace(/ $/, '');
  const suffix = text.slice(at);
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(number))
    return { error: `strconv.ParseFloat: parsing ${JSON.stringify(number)}: invalid syntax` };
  if (Number(number) < 0) return invalid;
  if (suffix.length > 3) return { error: `invalid suffix: '${suffix}'` };
  const lower = suffix.toLowerCase();
  if (!/^(b|[kmgtp](i?b)?)?$/.test(lower)) return { error: `invalid suffix: '${lower}'` };
  const power = Math.max(0, ' kmgtp'.indexOf(lower[0] ?? ' '));
  return { bytes: Math.trunc(Number(number) * 1024 ** power) };
}

/**
 * docker/go-units `RAMInBytes`, which Compose uses for `mem_limit` and
 * `deploy.resources.limits.memory`: binary units, an optional `i` and `b` (`1g`, `1G`, `1gb`,
 * `1GiB`, `1024m`, `1073741824`). Undefined for what it refuses.
 */
export function ramInBytes(text: string): number | undefined {
  const size = parseSize(text);
  return 'bytes' in size ? size.bytes : undefined;
}

/** The names under a key that takes a list or a mapping (`depends_on`, `networks`). */
const namesOf = (value: Yaml | undefined): string[] =>
  Array.isArray(value) ? value.map(String) : Object.keys(asMap(value));

/**
 * Compose's checks on the interpolated file, which already fits the schema: first every size must
 * be one (all the bad ones in one error), then the project must be consistent (what a service
 * names exists, and its two memory limits agree).
 */
export function modelError(raw: YamlMap): string | undefined {
  const services = Object.entries(asMap(raw.services)).map(([name, s]) => ({
    name,
    config: asMap(s),
  }));
  const badSizes: string[] = [];
  const limits = new Map<string, number[]>();
  for (const { name, config } of services) {
    for (const [key, value] of [
      ['mem_limit', config.mem_limit],
      [
        'deploy.resources.limits.memory',
        asMap(asMap(asMap(config.deploy).resources).limits).memory,
      ],
    ] as const) {
      if (value === undefined || value === null) continue;
      const size = parseSize(String(value));
      if ('error' in size) badSizes.push(`'services[${name}].${key}' ${size.error}`);
      else if (size.bytes) limits.set(name, [...(limits.get(name) ?? []), size.bytes]);
    }
  }
  if (badSizes.length)
    return `decoding failed due to the following error(s):\n\n${badSizes.join('\n')}\n`;

  const invalid = (text: string) => `${text}: invalid compose project\n`;
  for (const { name, config } of services) {
    if (!config.image && config.build === undefined && config.provider === undefined)
      return invalid(`service "${name}" has neither an image nor a build context specified`);
    const network = namesOf(config.networks).find(
      (n) => n !== 'default' && !(n in asMap(raw.networks)),
    );
    if (network !== undefined)
      return invalid(`service "${name}" refers to undefined network ${network}`);
    const missing = namesOf(config.depends_on).find((d) => !services.some((s) => s.name === d));
    if (missing !== undefined)
      return invalid(`service "${name}" depends on undefined service "${missing}"`);
    const volume = asList(config.volumes)
      .map((v) => (typeof v === 'string' && v.includes(':') ? (v.split(':')[0] ?? '') : ''))
      .find((v) => /^[^./~]/.test(v) && !(v in asMap(raw.volumes)));
    if (volume !== undefined)
      return invalid(`service "${name}" refers to undefined volume ${volume}`);
    const [a, b] = limits.get(name) ?? [];
    if (a !== undefined && b !== undefined && a !== b)
      return invalid(
        `services.${name}: can't set distinct values on 'mem_limit' and 'deploy.resources.limits.memory'`,
      );
  }
  const cycle = dependencyCycle(services);
  return cycle && `dependency cycle detected: ${cycle.join(' -> ')}\n`;
}

/** The first loop of `depends_on`, from a service back to itself. */
function dependencyCycle(
  services: readonly { name: string; config: YamlMap }[],
): string[] | undefined {
  const done = new Set<string>();
  const visit = (name: string, trail: readonly string[]): string[] | undefined => {
    if (trail.includes(name)) return [...trail.slice(trail.indexOf(name)), name];
    if (done.has(name)) return undefined;
    done.add(name);
    const config = services.find((s) => s.name === name)?.config ?? {};
    for (const next of namesOf(config.depends_on).sort()) {
      const found = visit(next, [...trail, name]);
      if (found) return found;
    }
    return undefined;
  };
  for (const name of services.map((s) => s.name).sort()) {
    const found = visit(name, []);
    if (found) return found;
  }
  return undefined;
}
