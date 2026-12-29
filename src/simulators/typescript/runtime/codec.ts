/**
 * Values across the sandbox, as JSON. The realm on the other side builds its own `Date`, `Map`
 * and arrays, so `instanceof` works there. A leaf is itself; anything else is `[tag, ...]`.
 */
const MAX_NODES = 200_000;

export function encodeValue(value: unknown): unknown {
  const parents: unknown[] = [];
  let nodes = 0;

  const encode = (item: unknown): unknown => {
    if (++nodes > MAX_NODES) throw new RangeError('simulador: el valor es demasiado grande.');
    switch (typeof item) {
      case 'string':
      case 'boolean':
        return item;
      case 'number':
        return Number.isFinite(item) && !Object.is(item, -0)
          ? item
          : ['n', Object.is(item, -0) ? '-0' : String(item)];
      case 'bigint':
        return ['b', String(item)];
      case 'symbol':
        return ['x', String(item)];
      case 'function':
        return ['x', item.name ? `[Function ${item.name}]` : '[Function]'];
      case 'object':
        return item === null ? null : encodeObject(item);
      default:
        return ['u'];
    }
  };

  const encodeObject = (item: object): unknown => {
    if (parents.includes(item)) return ['x', '[Circular]'];
    if (item instanceof Date) return ['d', item.getTime()];
    parents.push(item);
    try {
      if (Array.isArray(item)) return ['a', Array.from(item, encode)];
      if (item instanceof Map) return ['m', [...item].map(([k, v]) => [encode(k), encode(v)])];
      if (item instanceof Set) return ['s', [...item].map(encode)];
      const entries = Object.entries(item).map(([key, entry]) => [key, encode(entry)]);
      if (item instanceof Error) {
        entries.unshift(['name', item.name], ['message', item.message]);
      }
      return ['o', entries];
    } finally {
      parents.pop();
    }
  };

  return encode(value);
}

export function decodeValue(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const [tag, body] = value as [string, unknown];
  switch (tag) {
    case 'u':
      return undefined;
    case 'n':
      return Number(body);
    case 'b':
      return BigInt(String(body));
    case 'd':
      return new Date(typeof body === 'number' ? body : NaN);
    case 'a':
      return (body as unknown[]).map(decodeValue);
    case 'm':
      return new Map(
        (body as [unknown, unknown][]).map(([k, v]) => [decodeValue(k), decodeValue(v)]),
      );
    case 's':
      return new Set((body as unknown[]).map(decodeValue));
    case 'o':
      return Object.fromEntries((body as [string, unknown][]).map(([k, v]) => [k, decodeValue(v)]));
    default:
      return { $opaque: String(body) };
  }
}
