import { describeCall, describeDifference } from './diff-message';
import { equals } from './equals';
import { honest, notAvailable } from './honest';
import { inspectShort, pretty } from './inspect';
import { isMock, MOCK_NAME, type AnyMock } from './mock';

/** Vitest's (chai's) error. `diff` is what the reporter prints under the message. */
export class AssertionError extends Error {
  override readonly name = 'AssertionError';
  readonly diff: string | undefined;
  constructor(message: string, values?: { expected: unknown; actual: unknown }) {
    super(message);
    const nothing = values?.expected === undefined && values?.actual === undefined;
    this.diff =
      (values && !nothing && describeDifference(values.expected, values.actual)) || undefined;
  }
}

/** Shown in the message with `#{this}`, `#{exp}` and `#{act}`, as in chai. */
interface Check {
  pass: boolean;
  message: string;
  negated: string;
  expected?: unknown;
  /** By default, the received value. */
  actual?: unknown;
  diff?: boolean;
}

export interface Matchers {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toContain(item: unknown): void;
  toMatch(expected: string | RegExp): void;
  toThrow(expected?: unknown): void;
  toBeUndefined(): void;
  toBeGreaterThan(expected: number | bigint): void;
  toHaveLength(expected: number): void;
  toHaveBeenCalled(): void;
  toHaveBeenCalledTimes(expected: number): void;
  toHaveBeenCalledWith(...expected: unknown[]): void;
}

export type Assertion = Matchers & { readonly not: Matchers };

export function expect(received: unknown, note?: string): Assertion {
  const positive = matchersFor(received, false, note);
  Object.defineProperty(positive, 'not', {
    get: () => named(matchersFor(received, true, note), 'expect(...).not.'),
  });
  return named(positive as Assertion, 'expect(...).');
}

const named = <T extends object>(target: T, prefix: string) =>
  honest(target, (property) => prefix + property);

function matchersFor(received: unknown, not: boolean, note: string | undefined): Matchers {
  const prefix = note ? `${note}: ` : '';

  const assert = (check: Check, shown: unknown = received) => {
    if (check.pass !== not) return;
    const actual = 'actual' in check ? check.actual : received;
    const values: Record<string, unknown> = { this: shown, exp: check.expected, act: actual };
    const message = (not ? check.negated : check.message).replace(
      /#\{(this|exp|act)\}/g,
      (_, tag: string) => inspectShort(values[tag]),
    );
    throw new AssertionError(
      prefix + message,
      check.diff === false ? undefined : { expected: check.expected, actual },
    );
  };

  const calls = () => {
    if (!isMock(received)) {
      throw new TypeError(`${inspectShort(received)} is not a spy or a call to a spy!`);
    }
    return (received as AnyMock).mock.calls;
  };

  return {
    toBe(expected) {
      const pass = Object.is(received, expected);
      const twin = pass
        ? undefined
        : equals(received, expected, true)
          ? 'toStrictEqual'
          : equals(received, expected)
            ? 'toEqual'
            : undefined;
      const help = twin
        ? `\n\nIf it should pass with deep equality, replace "toBe" with "${twin}"\n\nExpected: #{this}\nReceived: serializes to the same string\n`
        : '';
      assert({
        pass,
        message: `expected #{this} to be #{exp} // Object.is equality${help}`,
        negated: 'expected #{this} not to be #{exp} // Object.is equality',
        expected,
      });
    },

    toEqual(expected) {
      assert({
        pass: equals(received, expected),
        message: 'expected #{this} to deeply equal #{exp}',
        negated: 'expected #{this} to not deeply equal #{exp}',
        expected,
      });
    },

    toContain(item) {
      if (typeof received === 'string' && typeof item === 'string') {
        assert({
          pass: received.includes(item),
          message: 'expected #{this} to contain #{exp}',
          negated: 'expected #{this} not to contain #{exp}',
          expected: item,
        });
        return;
      }
      if (received === null || received === undefined) {
        const kind = item === null ? 'null' : Array.isArray(item) ? 'array' : typeof item;
        const own = received === null ? 'null' : typeof received;
        throw new AssertionError(
          `${prefix}the given combination of arguments (${own} and ${kind}) is invalid for this assertion. You can use an array, a map, an object, a set, a string, or a weakset instead of a ${kind}`,
        );
      }
      const items =
        typeof received === 'string' ? undefined : Array.from(received as Iterable<unknown>);
      const text = inspectShort(item);
      assert(
        {
          pass: items ? items.includes(item) : String(received).includes(String(item)),
          message: `expected #{this} to include ${text}`,
          negated: `expected #{this} to not include ${text}`,
          diff: false,
        },
        items ?? received,
      );
    },

    toMatch(expected) {
      if (typeof received !== 'string') {
        throw new TypeError(`.toMatch() expects to receive a string, but got ${typeof received}`);
      }
      assert({
        pass:
          typeof expected === 'string'
            ? received.includes(expected)
            : received.match(expected) !== null,
        message: 'expected #{this} to match #{exp}',
        negated: 'expected #{this} not to match #{exp}',
        expected,
      });
    },

    toThrow(expected) {
      const isText = typeof expected === 'string' || expected instanceof RegExp;
      if ((isText || expected === undefined) && typeof received !== 'function') {
        throw new AssertionError(`${prefix}expected ${inspectShort(received)} to be a function`);
      }
      let thrown: unknown;
      let threw = false;
      try {
        (received as () => unknown)();
      } catch (error) {
        thrown = error;
        threw = true;
      }
      if (isText || expected === undefined) {
        checkThrownText(thrown, threw, expected);
        return;
      }
      if (!threw && !not) {
        throw new AssertionError(`${prefix}expected function to throw an error, but it didn't`);
      }
      if (typeof expected === 'function') {
        const Type = expected as new () => unknown;
        assert({
          pass: threw && thrown instanceof Type,
          message: `expected error to be instance of ${Type.name}`,
          negated: `expected error not to be instance of ${Type.name}`,
          expected,
          actual: thrown,
        });
        return;
      }
      const what = expected instanceof Error ? 'error to be' : 'value to equal';
      const whatNot = expected instanceof Error ? 'error not to be' : 'value not to equal';
      assert({
        pass: equals(thrown, expected),
        message: `expected a thrown ${what} #{exp}`,
        negated: `expected a thrown ${whatNot} #{exp}`,
        expected,
        actual: thrown,
      });
    },

    toBeUndefined() {
      assert({
        pass: received === undefined,
        message: 'expected #{this} to be undefined',
        negated: 'expected #{this} not to be undefined',
        expected: undefined,
      });
    },

    toBeGreaterThan(expected) {
      for (const [name, value] of Object.entries({ actual: received, expected })) {
        if (typeof value !== 'number' && typeof value !== 'bigint') {
          throw new TypeError(`${name} value must be number or bigint, received "${typeof value}"`);
        }
      }
      const actual = received as number | bigint;
      assert({
        pass: actual > expected,
        message: `expected ${actual} to be greater than ${expected}`,
        negated: `expected ${actual} to be not greater than ${expected}`,
        diff: false,
      });
    },

    toHaveLength(expected) {
      if (received === null || received === undefined) {
        throw new AssertionError(`${prefix}Target cannot be null or undefined.`);
      }
      const bySize = received instanceof Map || received instanceof Set;
      const word = bySize ? 'size' : 'length';
      if (!(word in Object(received))) {
        throw new AssertionError(
          `${prefix}expected ${inspectShort(received)} to have property 'length'`,
        );
      }
      const length = (received as Record<string, unknown>)[word];
      assert({
        pass: length === expected,
        message: `expected #{this} to have a ${word} of #{exp} but got #{act}`,
        negated: `expected #{this} to not have a ${word} of #{act}`,
        expected,
        actual: length,
      });
    },

    toHaveBeenCalled() {
      const all = calls();
      const called = all.length > 0;
      if (called !== not) return;
      throw new AssertionError(
        prefix +
          (not
            ? `expected "${MOCK_NAME}" to not be called at all, but actually been called ${all.length} times${callList(all)}`
            : `expected "${MOCK_NAME}" to be called at least once`),
      );
    },

    toHaveBeenCalledTimes(expected) {
      const count = calls().length;
      assert({
        pass: count === expected,
        message: `expected "${MOCK_NAME}" to be called #{exp} times, but got ${count} times`,
        negated: `expected "${MOCK_NAME}" to not be called #{exp} times`,
        expected,
        diff: false,
      });
    },

    toHaveBeenCalledWith(...expected) {
      const all = calls();
      const pass = all.some(
        (args) =>
          args.length === expected.length && args.every((arg, i) => equals(arg, expected[i])),
      );
      if (pass !== not) return;
      throw new AssertionError(
        `${prefix}expected "${MOCK_NAME}" to ${not ? 'not ' : ''}be called with arguments: ${inspectShort(expected)}${callList(all, expected)}`,
      );
    },
  };

  /** chai's `throw`, which Vitest uses for `toThrow()`, a text and a regular expression. */
  function checkThrownText(thrown: unknown, threw: boolean, expected: string | RegExp | undefined) {
    if (expected === undefined || (!threw && !not)) {
      assert({
        pass: threw,
        message: 'expected #{this} to throw an error',
        negated: 'expected #{this} to not throw an error but #{act} was thrown',
        expected: expected === undefined ? undefined : null, // chai's own, seen in the diff
        actual: threw ? (thrown instanceof Error ? String(thrown) : thrown) : undefined,
      });
      return;
    }
    if (!threw) return;
    const text =
      typeof thrown === 'string' ? thrown : (thrown as { message?: unknown } | null)?.message;
    const message = typeof text === 'string' ? text : '';
    const word = typeof expected === 'string' ? 'including' : 'matching';
    assert({
      pass: typeof expected === 'string' ? message.includes(expected) : expected.test(message),
      message: `expected #{this} to throw error ${word} #{exp} but got #{act}`,
      negated: `expected #{this} to throw error not ${word} #{exp}`,
      expected,
      actual: message,
    });
  }
}

/** The calls a mock got, under the message, as Vitest lists them. */
function callList(calls: readonly unknown[][], expected?: unknown[]): string {
  const list = calls.map((args, i) => {
    const body = expected
      ? describeCall(expected, args)
      : pretty(args, { basicNames: true })
          .split('\n')
          .map((line) => `    ${line}`)
          .join('\n');
    return `  ${ordinal(i + 1)} ${MOCK_NAME} call:\n\n${body}\n`;
  });
  const received = list.length ? `\n\nReceived:\n\n${list.join('\n')}` : '';
  return `${received}\n\nNumber of calls: ${calls.length}\n`;
}

function ordinal(n: number): string {
  const suffix = { 1: 'st', 2: 'nd', 3: 'rd' }[n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th';
  return `${n}${suffix}`;
}

export const expectModule = new Proxy(expect, {
  get(target, property, receiver) {
    if (typeof property === 'symbol' || property in target) {
      return Reflect.get(target, property, receiver) as unknown;
    }
    throw notAvailable(`expect.${property}`);
  },
});
