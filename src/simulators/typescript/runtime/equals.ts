/** The deep equality of `toEqual`: same rules as Vitest's, `undefined` properties do not count. */
export function equals(a: unknown, b: unknown, strict = false): boolean {
  return compare(a, b, [], [], strict);
}

function compare(a: unknown, b: unknown, aAbove: unknown[], bAbove: unknown[], strict: boolean) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const tag = Object.prototype.toString.call(a);
  if (tag !== Object.prototype.toString.call(b)) return false;
  if (strict && a.constructor !== b.constructor) return false;
  if (a instanceof Date && b instanceof Date) return Object.is(a.getTime(), b.getTime());
  if (a instanceof RegExp && b instanceof RegExp) return String(a) === String(b);
  if (a instanceof Number || a instanceof String || a instanceof Boolean) {
    return Object.is(a.valueOf(), b.valueOf());
  }
  // A value inside itself is equal to another one that repeats at the same depth.
  const seen = aAbove.indexOf(a);
  if (seen >= 0) return bAbove[seen] === b;
  if (bAbove.includes(b)) return false;

  const aNext = [...aAbove, a];
  const bNext = [...bAbove, b];
  const same = (x: unknown, y: unknown): boolean => compare(x, y, aNext, bNext, strict);

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    if (strict && !sameKeys(Object.keys(a), Object.keys(b))) return false;
  } else if (a instanceof Error && b instanceof Error) {
    if (a.name !== b.name || a.message !== b.message) return false;
    if (b.cause !== undefined && !same(a.cause, b.cause)) return false;
  } else if (a instanceof Set && b instanceof Set) {
    return a.size === b.size && [...a].every((x) => b.has(x) || [...b].some((y) => same(x, y)));
  } else if (a instanceof Map && b instanceof Map) {
    return (
      a.size === b.size &&
      [...a].every(
        ([key, value]) =>
          (b.has(key) && same(value, b.get(key))) ||
          [...b].some(([otherKey, other]) => same(key, otherKey) && same(value, other)),
      )
    );
  } else if (Symbol.iterator in a && Symbol.iterator in b) {
    if (a.constructor !== b.constructor) return false;
    if (!same([...(a as Iterable<unknown>)], [...(b as Iterable<unknown>)])) return false;
  }

  const aKeys = keysOf(a, strict);
  const bKeys = keysOf(b, strict);
  return (
    aKeys.length === bKeys.length &&
    aKeys.every((key) => bKeys.includes(key) && same(Reflect.get(a, key), Reflect.get(b, key)))
  );
}

const sameKeys = (a: string[], b: string[]) => a.join() === b.join();

function keysOf(value: object, strict: boolean): (string | symbol)[] {
  const symbols = Object.getOwnPropertySymbols(value).filter(
    (key) => Object.getOwnPropertyDescriptor(value, key)?.enumerable,
  );
  const names = Object.keys(value).filter((key) => strict || Reflect.get(value, key) !== undefined);
  return [...names, ...symbols];
}
