/**
 * Subset of Go's text/template for `--format` / `-f`: fields (`{{.A.B}}`), `json`, `index`,
 * `join`, `upper`, `lower`, `len`, `println`, `range … end` (also `range $k, $v := …`, with `$k`,
 * `$v.Field` and `$` inside) and `if … else … end`, with `{{-` / `-}}`.
 * Values come from plain objects built in Go's field order. Objects that are Go maps are tagged
 * with `goMap`, because Go prints maps (`map[k:v]`) and structs (`{v1 v2}`) differently.
 * Anything outside the subset fails with an honest simulator message, never a made-up output.
 */

const GO_MAP = Symbol('goMap');

/** Marks an object as a Go map (keys sorted, as Go prints and marshals them). */
export function goMap<T extends Record<string, unknown>>(obj: T): T {
  const sorted = Object.fromEntries(
    Object.entries(obj).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  Object.defineProperty(sorted, GO_MAP, { value: true, enumerable: false });
  return sorted as T;
}

const NIL_FIELDS = Symbol('nilFields');

/**
 * Struct fields that exist but are nil and `omitempty` (`State.Health` without a healthcheck):
 * JSON leaves them out, but a template reaches them and Go prints `<nil>`.
 */
export function goNilFields<T extends Record<string, unknown>>(obj: T, names: string[]): T {
  Object.defineProperty(obj, NIL_FIELDS, { value: names, enumerable: false });
  return obj;
}

const isNilField = (obj: Record<string, unknown>, name: string): boolean =>
  ((obj as Record<symbol, unknown>)[NIL_FIELDS] as string[] | undefined)?.includes(name) ?? false;

const isGoMap = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  (value as Record<symbol, unknown>)[GO_MAP] === true;

export class TemplateError extends Error {}

/**
 * A Go value whose JSON and printed forms differ. Engine 29's `IPAddress` is a `netip.Addr`: an
 * unset one marshals to `""` but prints `invalid IP` in a template (reference act2-01).
 */
export class GoStringer {
  constructor(
    readonly json: unknown,
    readonly text: string,
  ) {}

  toJSON(): unknown {
    return this.json;
  }
}

/** Go's `%v`. */
export function goPrint(value: unknown): string {
  if (value === null || value === undefined) return '<nil>';
  if (value instanceof GoStringer) return value.text;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return '[' + value.map(goPrint).join(' ') + ']';
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (isGoMap(value))
      return 'map[' + entries.map(([k, v]) => `${k}:${goPrint(v)}`).join(' ') + ']';
    return '{' + entries.map(([, v]) => goPrint(v)).join(' ') + '}';
  }
  return String(value);
}

/** Go's `json.Marshal` (escapes <, > and &, like Go does). */
export function goJson(value: unknown, indent?: string): string {
  const text = indent === undefined ? JSON.stringify(value) : JSON.stringify(value, null, indent);
  return (text ?? 'null')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

type Node =
  | { kind: 'text'; text: string }
  | { kind: 'action'; pipe: string }
  | { kind: 'range'; pipe: string; body: Node[]; vars: string[] }
  | { kind: 'if'; pipe: string; then: Node[]; otherwise: Node[] };

function lex(source: string): { text?: string; action?: string }[] {
  const parts: { text?: string; action?: string }[] = [];
  let rest = source;
  while (rest.length > 0) {
    const open = rest.indexOf('{{');
    if (open === -1) {
      parts.push({ text: rest });
      break;
    }
    let text = rest.slice(0, open);
    const close = rest.indexOf('}}', open);
    if (close === -1) throw new TemplateError('falta cerrar una acción con }}');
    let action = rest.slice(open + 2, close);
    rest = rest.slice(close + 2);
    if (action.startsWith('-') && /^-\s/.test(action)) {
      text = text.trimEnd();
      action = action.slice(1);
    }
    if (/\s-$/.test(action)) {
      action = action.slice(0, -1);
      rest = rest.trimStart();
    }
    if (text !== '') parts.push({ text });
    parts.push({ action: action.trim() });
  }
  return parts;
}

function parse(source: string): Node[] {
  const parts = lex(source);
  let i = 0;
  const block = (enders: string[]): { nodes: Node[]; ender: string } => {
    const nodes: Node[] = [];
    while (i < parts.length) {
      const part = parts[i++];
      if (part === undefined) break;
      if (part.text !== undefined) {
        nodes.push({ kind: 'text', text: part.text });
        continue;
      }
      const action = part.action ?? '';
      const [word = '', ...rest] = action.split(/\s+/);
      if (enders.includes(word)) return { nodes, ender: word };
      if (word === 'range') {
        const body = block(['end']);
        if (body.ender !== 'end') throw new TemplateError('falta {{end}} para {{range}}');
        const declared = /^(\$\w+)(?:\s*,\s*(\$\w+))?\s*:=\s*(.+)$/.exec(rest.join(' '));
        if (!declared && rest.join(' ').includes(':=')) {
          throw new TemplateError(`la acción {{${action}}} todavía no está disponible`);
        }
        nodes.push({
          kind: 'range',
          pipe: declared ? (declared[3] ?? '') : rest.join(' '),
          body: body.nodes,
          vars: declared ? [declared[1] ?? '', ...(declared[2] ? [declared[2]] : [])] : [],
        });
      } else if (word === 'if') {
        const then = block(['else', 'end']);
        let otherwise: Node[] = [];
        if (then.ender === 'else') {
          const other = block(['end']);
          if (other.ender !== 'end') throw new TemplateError('falta {{end}} para {{if}}');
          otherwise = other.nodes;
        } else if (then.ender !== 'end') throw new TemplateError('falta {{end}} para {{if}}');
        nodes.push({ kind: 'if', pipe: rest.join(' '), then: then.nodes, otherwise });
      } else if (['end', 'else'].includes(word)) {
        throw new TemplateError(`{{${word}}} sin su {{range}} o {{if}}`);
      } else if (
        ['with', 'define', 'template', 'block'].includes(word) ||
        action.includes('|') ||
        action.includes(':=')
      ) {
        throw new TemplateError(`la acción {{${action}}} todavía no está disponible`);
      } else {
        nodes.push({ kind: 'action', pipe: action });
      }
    }
    return { nodes, ender: '' };
  };
  const top = block([]);
  return top.nodes;
}

/** Splits arguments, keeping quoted strings together. */
function words(pipe: string): string[] {
  return pipe.match(/"(?:[^"\\]|\\.)*"|`[^`]*`|\S+/g) ?? [];
}

function field(dot: unknown, path: string): unknown {
  if (path === '.') return dot;
  let value = dot;
  for (const name of path.split('.').slice(1)) {
    if (
      value === null ||
      value === undefined ||
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {
      throw new TemplateError(
        `no se puede leer ${path}: el valor intermedio está vacío o no tiene campos`,
      );
    }
    const obj = value as Record<string, unknown>;
    if (!Object.hasOwn(obj, name)) {
      if (isGoMap(obj)) return undefined; // Go prints <no value> for a missing map key.
      if (isNilField(obj, name)) return null;
      throw new TemplateError(
        `el campo ${name} no existe en ${path} (o el simulador todavía no lo conoce)`,
      );
    }
    value = obj[name];
  }
  return value;
}

/** Variables in scope: `$` (the data) and those a `range` declared. */
type Vars = Record<string, unknown>;

/** `$name` or `$name.A.B`. */
function variable(vars: Vars, word: string): unknown {
  const dot = word.indexOf('.');
  const name = dot < 0 ? word : word.slice(0, dot);
  if (!Object.hasOwn(vars, name)) throw new TemplateError(`la variable ${name} no está definida`);
  return dot < 0 ? vars[name] : field(vars[name], word.slice(dot));
}

function argument(dot: unknown, vars: Vars, word: string): unknown {
  if (word.startsWith('.')) return field(dot, word);
  if (word.startsWith('$')) return variable(vars, word);
  if (/^"(?:[^"\\]|\\.)*"$/.test(word)) return JSON.parse(word) as string;
  if (/^`[^`]*`$/.test(word)) return word.slice(1, -1);
  if (/^-?\d+$/.test(word)) return Number(word);
  throw new TemplateError(`${word} todavía no está disponible en las plantillas`);
}

const MISSING = Symbol('missing');

function evaluate(dot: unknown, vars: Vars, pipe: string): unknown {
  const [fn = '', ...args] = words(pipe);
  if (fn.startsWith('.') || fn.startsWith('$')) {
    if (args.length > 0) throw new TemplateError(`${pipe}: un campo no recibe argumentos`);
    const value = fn.startsWith('$') ? variable(vars, fn) : field(dot, fn);
    return value === undefined ? MISSING : value;
  }
  const values = args.map((a) => argument(dot, vars, a));
  switch (fn) {
    case 'json':
      return goJson(values[0] ?? null);
    case 'index': {
      let value = values[0];
      for (const key of values.slice(1)) {
        if (Array.isArray(value) && typeof key === 'number') value = value[key];
        else if (value !== null && typeof value === 'object' && typeof key === 'string') {
          value = (value as Record<string, unknown>)[key];
        } else throw new TemplateError('index con esos argumentos todavía no está disponible');
      }
      return value === undefined ? MISSING : value;
    }
    case 'join': {
      const [list, sep] = values;
      if (!Array.isArray(list) || typeof sep !== 'string')
        throw new TemplateError('join espera una lista y un separador');
      return list.map(goPrint).join(sep);
    }
    case 'upper':
      return goPrint(values[0]).toUpperCase();
    case 'lower':
      return goPrint(values[0]).toLowerCase();
    case 'len': {
      const v = values[0];
      if (Array.isArray(v)) return v.length;
      if (typeof v === 'string') return v.length;
      if (v !== null && typeof v === 'object') return Object.keys(v).length;
      throw new TemplateError('len espera una lista, un texto o un mapa');
    }
    case 'println':
      return values.map(goPrint).join(' ') + '\n';
    default:
      throw new TemplateError(`la función ${fn} todavía no está disponible en las plantillas`);
  }
}

function truthy(value: unknown): boolean {
  if (value === MISSING || value === null || value === undefined) return false;
  // A nil slice is false; a struct with its own printed form (an IP) is always true.
  if (value instanceof GoStringer) return value.json !== null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return value !== '';
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

function render(nodes: Node[], dot: unknown, vars: Vars): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'text') out += node.text;
    else if (node.kind === 'action') {
      const value = evaluate(dot, vars, node.pipe);
      out += value === MISSING ? '<no value>' : goPrint(value);
    } else if (node.kind === 'range') {
      const value = evaluate(dot, vars, node.pipe);
      // With one variable it gets the element; with two, the key (or index) and the element.
      const each = (key: unknown, item: unknown) => {
        const [first, second] = node.vars;
        const scope =
          first === undefined
            ? vars
            : second === undefined
              ? { ...vars, [first]: item }
              : { ...vars, [first]: key, [second]: item };
        out += render(node.body, item, scope);
      };
      if (Array.isArray(value)) value.forEach((item, i) => each(i, item));
      else if (value instanceof GoStringer) {
        // A nil slice or map: nothing to range over.
      } else if (value !== null && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) each(key, item);
      } else if (truthy(value)) throw new TemplateError('range espera una lista o un mapa');
    } else {
      out += render(truthy(evaluate(dot, vars, node.pipe)) ? node.then : node.otherwise, dot, vars);
    }
  }
  return out;
}

/** Compiles once, renders many times (one per container in `docker ps --format`). */
export function compileTemplate(source: string): (dot: unknown) => string {
  const nodes = parse(source);
  return (dot) => render(nodes, dot, { $: dot });
}

/** The CLI turns the `\t` and `\n` typed in `--format` into real tabs and newlines. */
export function unescapeFormat(format: string): string {
  return format.replace(/\\t/g, '\t').replace(/\\n/g, '\n');
}
