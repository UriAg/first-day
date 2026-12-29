/**
 * The three ways a value is printed: `inspectShort`, the one inside Vitest's messages (chai's, cut
 * at 40 characters); `pretty`, the one of its diffs; and `inspectLine`, for the console. The rules
 * follow loupe and pretty-format (MIT), checked against the real ones in `expect.test.ts`.
 */

const tagOf = (value: unknown) => Object.prototype.toString.call(value).slice(8, -1);

// --- inside a message ---

const CUT = '…';
const MESSAGE_LIMIT = 40;

interface Budget {
  left: number;
  parents: unknown[];
}

function cut(text: string, length: number): string {
  if (text.length <= length || text.length <= 1) return text;
  return length < 1 ? CUT : `${text.slice(0, length - 1)}${CUT}`;
}

/** chai's `objDisplay`. */
export function inspectShort(value: unknown): string {
  const text = short(value, { left: MESSAGE_LIMIT, parents: [] });
  if (text.length < MESSAGE_LIMIT) return text;
  switch (tagOf(value)) {
    case 'Function': {
      const { name } = value as { name: string };
      return name ? `[Function: ${name}]` : '[Function]';
    }
    case 'Array':
      return `[ Array(${(value as unknown[]).length}) ]`;
    case 'Object': {
      const keys = Object.keys(value as object);
      const shown = keys.length > 2 ? `${keys.slice(0, 2).join(', ')}, ...` : keys.join(', ');
      return `{ Object (${shown}) }`;
    }
    default:
      return text;
  }
}

function short(value: unknown, budget: Budget): string {
  switch (typeof value) {
    case 'string':
      return `'${cut(escapeText(value), budget.left - 2)}'`;
    case 'number':
      if (value === 0) return Object.is(value, -0) ? '-0' : '+0';
      return cut(String(value), budget.left);
    case 'bigint':
      return `${cut(String(value), budget.left - 1)}n`;
    case 'function': {
      const kind = tagOf(value);
      return value.name ? `[${kind} ${cut(value.name, budget.left - 11)}]` : `[${kind}]`;
    }
    case 'object':
      return value === null ? 'null' : shortObject(value, budget);
    default:
      return String(value);
  }
}

function shortObject(value: object, budget: Budget): string {
  if (budget.parents.includes(value)) return '[Circular]';
  budget.parents.push(value);
  try {
    if (Array.isArray(value)) {
      if (value.length === 0) return '[]';
      budget.left -= 4;
      return `[ ${shortList(value, budget, short)} ]`;
    }
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
    }
    if (value instanceof RegExp) return String(value);
    if (value instanceof Map) {
      if (value.size === 0) return 'Map{}';
      budget.left -= 7;
      return `Map{ ${shortList([...value], budget, shortMapEntry)} }`;
    }
    if (value instanceof Set) {
      if (value.size === 0) return 'Set{}';
      budget.left -= 7;
      return `Set{ ${shortList([...value], budget, short)} }`;
    }
    if (value instanceof Promise) return `Promise{${CUT}}`;
    if (value instanceof Error) return shortError(value, budget);
    const name = classNameOf(value);
    budget.left -= name.length;
    const entries = Object.getOwnPropertyNames(value).map((key): [string, unknown] => [
      key,
      (value as Record<string, unknown>)[key],
    ]);
    if (entries.length === 0) return `${name}{}`;
    budget.left -= 4;
    return `${name}{ ${shortList(entries, budget, shortProperty)} }`;
  } finally {
    budget.parents.pop();
  }
}

function classNameOf(value: object): string {
  const proto = Object.getPrototypeOf(value) as object | null;
  if (proto === null || proto === Object.prototype) return '';
  const tag = (value as { [Symbol.toStringTag]?: string })[Symbol.toStringTag];
  return tag ?? (value.constructor.name || '<Anonymous Class>');
}

function shortError(error: Error, budget: Budget): string {
  budget.left -= error.name.length;
  const message = error.message ? `: ${cut(error.message, budget.left)}` : '';
  budget.left -= message.length + 5;
  const hidden = ['stack', 'name', 'message', 'cause'];
  const entries = Object.getOwnPropertyNames(error)
    .filter((key) => !hidden.includes(key))
    .map((key): [string, unknown] => [key, (error as unknown as Record<string, unknown>)[key]]);
  const rest = entries.length ? ` { ${shortList(entries, budget, shortProperty)} }` : '';
  return `${error.name}${message}${rest}`;
}

function shortProperty([key, value]: [string, unknown], budget: Budget): string {
  const name = /^[a-zA-Z_]\w*$/.test(key) ? key : `'${key.replace(/'/g, "\\'")}'`;
  budget.left -= 2 + name.length;
  return `${name}: ${short(value, budget)}`;
}

function shortMapEntry([key, value]: [unknown, unknown], budget: Budget): string {
  budget.left -= 4;
  const name = short(key, budget);
  budget.left -= name.length;
  return `${name} => ${short(value, budget)}`;
}

/** loupe's `inspectList`: as many items as fit, then `…(how many are missing)`. */
function shortList<T>(
  items: readonly T[],
  budget: Budget,
  print: (item: T, budget: Budget) => string,
): string {
  const limit = budget.left;
  let output = '';
  let peek = '';
  let missing = '';
  for (const [i, item] of items.entries()) {
    const last = i + 1 === items.length;
    const nextIsLast = i + 2 === items.length;
    missing = `${CUT}(${items.length - i})`;
    budget.left = limit - output.length - (last ? 0 : 2);
    const text = peek || print(item, budget) + (last ? '' : ', ');
    const length = output.length + text.length;
    const lengthCut = length + missing.length;
    if (last && length > limit && output.length + missing.length <= limit) break;
    if (!last && !nextIsLast && lengthCut > limit) break;
    peek = last ? '' : print(items[i + 1] as T, budget) + (nextIsLast ? '' : ', ');
    if (!last && nextIsLast && lengthCut > limit && length + peek.length > limit) break;
    output += text;
    if (!last && !nextIsLast && length + peek.length >= limit) {
      missing = `${CUT}(${items.length - i - 1})`;
      break;
    }
    missing = '';
  }
  budget.left = limit - output.length - missing.length;
  return output + missing;
}

const ESCAPES: Record<string, string> = {
  '\b': '\\b',
  '\t': '\\t',
  '\n': '\\n',
  '\f': '\\f',
  '\r': '\\r',
  "'": "\\'",
};

function escapeText(text: string): string {
  return text.replace(
    // eslint-disable-next-line no-control-regex -- control characters are what it looks for
    /['\u0000-\u001f\u007f-\u009f\u00ad\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g,
    (char) => ESCAPES[char] ?? `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

// --- in a diff ---

export interface PrettyOptions {
  /** One line, single quotes, keys in their own order. */
  line?: boolean;
  /** `Array [` and `Object {`. */
  basicNames?: boolean;
  /** Escapes `"` and `\` in texts. */
  escape?: boolean;
  callToJSON?: boolean;
  maxDepth?: number;
}

export function pretty(value: unknown, options: PrettyOptions = {}): string {
  const { line = false, basicNames = false, escape = false, maxDepth = 20 } = options;
  const quote = line ? "'" : '"';
  const edge = line ? ' ' : '\n';
  const step = line ? '' : '  ';

  const wrap = (items: string[], indent: string, open: string, close: string) =>
    items.length === 0
      ? open + close
      : open +
        edge +
        items.map((item) => indent + step + item).join(`,${edge}`) +
        (line ? '' : ',') +
        edge +
        indent +
        close;

  const print = (item: unknown, indent: string, parents: unknown[], fromJSON = false): string => {
    switch (typeof item) {
      case 'string': {
        const text = escape ? item.replaceAll(line ? /['\\]/g : /["\\]/g, '\\$&') : item;
        return quote + text + quote;
      }
      case 'number':
        return Object.is(item, -0) ? '-0' : String(item);
      case 'bigint':
        return `${item}n`;
      case 'function':
        return `[Function ${item.name || 'anonymous'}]`;
      case 'object':
        return item === null ? 'null' : printObject(item, indent, parents, fromJSON);
      default:
        return String(item);
    }
  };

  const printObject = (
    item: object,
    indent: string,
    above: unknown[],
    fromJSON: boolean,
  ): string => {
    if (item instanceof Date) {
      return Number.isNaN(item.getTime()) ? 'Date { NaN }' : item.toISOString();
    }
    if (item instanceof RegExp) return String(item);
    if (item instanceof WeakMap || item instanceof WeakSet) return `${tagOf(item)} {}`;
    if (above.includes(item)) return '[Circular]';
    const parents = [...above, item];
    const tooDeep = parents.length > maxDepth;
    const inner = indent + step;
    const child = (value: unknown) => print(value, inner, parents);

    if (item instanceof Error) {
      if (line || basicNames) return `[${String(item)}]`;
      const name = item.name !== 'Error' ? item.name : item.constructor.name;
      if (tooDeep) return `[${name}]`;
      const { message, cause, ...rest } = item;
      const fields = { message, ...(cause === undefined ? {} : { cause }), ...rest };
      const props = Object.entries(fields).map(([key, value]) => `${child(key)}: ${child(value)}`);
      return `${name} ${wrap(props, indent, '{', '}')}`;
    }
    const { toJSON } = item as { toJSON?: unknown };
    if (options.callToJSON !== false && !tooDeep && !fromJSON && typeof toJSON === 'function') {
      return print(toJSON.call(item), indent, parents, true);
    }
    if (Array.isArray(item)) {
      const { name } = item.constructor;
      if (tooDeep) return `[${name}]`;
      const prefix = !basicNames && name === 'Array' ? '' : `${name} `;
      const items = Array.from(item, (value: unknown, i) => (i in item ? child(value) : ''));
      return prefix + wrap(items, indent, '[', ']');
    }
    if (item instanceof Map) {
      if (tooDeep) return '[Map]';
      const entries = [...item].map(([key, value]) => `${child(key)} => ${child(value)}`);
      return wrap(entries, indent, 'Map {', '}');
    }
    if (item instanceof Set) {
      return tooDeep ? '[Set]' : wrap([...item].map(child), indent, 'Set {', '}');
    }
    const maker = (item as { constructor?: unknown }).constructor;
    const name = (typeof maker === 'function' && maker.name) || 'Object';
    if (tooDeep) return `[${name}]`;
    const keys = line ? Object.keys(item) : Object.keys(item).sort();
    const props = keys.map((key) => {
      const label = line && /^[a-z_]\w*$/i.test(key) ? key : child(key);
      return `${label}: ${child((item as Record<string, unknown>)[key])}`;
    });
    return `${!basicNames && name === 'Object' ? '' : `${name} `}${wrap(props, indent, '{', '}')}`;
  };

  return print(value, '', []);
}

// --- in the console ---

const inspectLine = (value: unknown) => pretty(value, { line: true, maxDepth: 4 });

/** `console.log`'s arguments as one text, with Node's `%s`, `%d`, `%i`, `%f`, `%j`, `%o`, `%O`. */
export function formatConsole(args: readonly unknown[]): string {
  const rest = [...args];
  const parts: string[] = [];
  if (typeof rest[0] === 'string') {
    const template = rest.shift() as string;
    parts.push(
      args.length === 1
        ? template
        : template.replace(/%([sdifjoOc%])/g, (whole, type: string) => {
            if (type === '%') return '%';
            if (rest.length === 0) return whole;
            const value = rest.shift();
            if (type === 'c') return '';
            if (type === 's') return typeof value === 'object' ? inspectLine(value) : String(value);
            if (type === 'j') return JSON.stringify(value) ?? 'undefined';
            if (type === 'o' || type === 'O') return inspectLine(value);
            if (typeof value === 'symbol') return 'NaN';
            if (type === 'i') return String(parseInt(String(value), 10));
            return String(type === 'f' ? parseFloat(String(value)) : Number(value));
          }),
    );
  }
  parts.push(...rest.map((value) => (typeof value === 'string' ? value : inspectLine(value))));
  return parts.join(' ');
}
