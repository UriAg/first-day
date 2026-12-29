interface Kept {
  object: object;
  prototype: object | null;
  properties: [PropertyKey, PropertyDescriptor][];
}

const { getOwnPropertyDescriptor, getPrototypeOf, isExtensible, ownKeys } = Reflect;
const { defineProperty, deleteProperty, setPrototypeOf } = Reflect;
const { is } = Object;

/**
 * Remembers the language as it is now: every object that can be reached from the global one. The
 * sandbox lives for many runs, and code that writes on `Array.prototype` or on `globalThis` must not
 * be seen by the next one, nor by the compiler that lives with it.
 *
 * `restore` puts everything back. False when it cannot (the code froze something, for example):
 * then the sandbox has to be thrown away.
 */
export function keepPristine(realm: object): { restore(): boolean } {
  const kept: Kept[] = [];
  const seen = new Set<object>();
  const visit = (value: unknown): void => {
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return;
    if (seen.has(value)) return;
    seen.add(value);
    const prototype = getPrototypeOf(value);
    const properties = ownKeys(value).map((key): [PropertyKey, PropertyDescriptor] => [
      key,
      getOwnPropertyDescriptor(value, key) as PropertyDescriptor,
    ]);
    // A few are closed from the start, such as the function that `arguments.callee` throws with.
    if (isExtensible(value)) kept.push({ object: value, prototype, properties });
    visit(prototype);
    for (const [, { value: inside, get, set }] of properties) {
      visit(inside);
      visit(get);
      visit(set);
    }
  };
  visit(realm);
  // Not reachable by name: the prototypes behind iterators, generators and async functions.
  for (const hidden of [
    [][Symbol.iterator](),
    new Map().entries(),
    new Set().values(),
    ''[Symbol.iterator](),
    ''.matchAll(/./g),
    function* () {},
    async function () {},
    async function* () {},
  ]) {
    visit(getPrototypeOf(hidden));
  }

  // Plain loops: nothing here may go through a method that the code could have replaced.
  const restoreOne = ({ object, prototype, properties }: Kept): boolean => {
    let ok = true;
    if (getPrototypeOf(object) !== prototype) ok = setPrototypeOf(object, prototype);
    if (!isExtensible(object)) return false;
    for (let index = 0; index < properties.length; index++) {
      const property = properties[index] as [PropertyKey, PropertyDescriptor];
      const now = getOwnPropertyDescriptor(object, property[0]);
      if (!now || !same(now, property[1])) {
        ok = defineProperty(object, property[0], property[1]) && ok;
      }
    }
    const keys = ownKeys(object);
    if (keys.length === properties.length) return ok;
    for (let index = 0; index < keys.length; index++) {
      const key = keys[index] as PropertyKey;
      let known = false;
      for (let other = 0; other < properties.length && !known; other++) {
        known = (properties[other] as [PropertyKey, PropertyDescriptor])[0] === key;
      }
      if (!known) ok = deleteProperty(object, key) && ok;
    }
    return ok;
  };

  return {
    restore() {
      let ok = true;
      for (let index = 0; index < kept.length; index++) {
        ok = restoreOne(kept[index] as Kept) && ok;
      }
      return ok;
    },
  };
}

function same(a: PropertyDescriptor, b: PropertyDescriptor): boolean {
  return (
    is(a.value, b.value) &&
    a.get === b.get &&
    a.set === b.set &&
    a.writable === b.writable &&
    a.configurable === b.configurable &&
    a.enumerable === b.enumerable
  );
}
