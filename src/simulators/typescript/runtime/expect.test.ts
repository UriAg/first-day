import { describe, expect as real, it, vi } from 'vitest';
import { processError } from 'vitest/internal/browser';
import { AssertionError, expect as ours } from './expect';
import { createMock } from './mock';

/**
 * Our `expect` next to the real one: the same use must pass in both, or fail in both with the same
 * message and the same diff.
 */
type Expect = (value: unknown, note?: string) => ReturnType<typeof ours>;
type Fn = (implementation?: (...args: unknown[]) => unknown) => (...args: unknown[]) => unknown;

class Money {
  constructor(
    readonly amount: number,
    readonly currency = 'ARS',
  ) {}
}
class SoldOut extends Error {
  override name = 'SoldOut';
}
const boom = () => {
  throw new Error('No hay stock');
};
const order = (n: number) => ({
  id: `A-${n}`,
  lines: Array.from({ length: n }, (_, i) => ({
    sku: `sku-${i}`,
    price: i * 10,
    notes: undefined,
  })),
  total: n * 10,
});
const loop: Record<string, unknown> = { a: 1 };
loop.self = loop;
const loop2: Record<string, unknown> = { a: 2 };
loop2.self = loop2;

const VALUES: [name: string, received: unknown, expected: unknown][] = [
  ['numbers', 30, 3],
  ['zeros', 0, -0],
  ['zero', 0, 1],
  ['float', 0.1 + 0.2, 0.3],
  ['NaN', NaN, NaN],
  ['texts', 'hola', 'chau'],
  ['texts with quotes', `it's "x"`, 'a\\b'],
  ['long texts', 'x'.repeat(60), 'y'.repeat(60)],
  ['texts with lines', 'uno\ndos\ntres', 'uno\nDOS\ntres'],
  ['empty text', 'a', ''],
  ['trailing spaces', 'a ', 'a'],
  ['bigint', 1n, 2n],
  ['booleans', true, false],
  ['null and undefined', null, undefined],
  ['undefined', undefined, 'x'],
  ['number and text', 1, '1'],
  ['object and null', { a: 1 }, null],
  ['same objects', { a: 1 }, { a: 1 }],
  ['undefined property', { a: 1, b: undefined }, { a: 1 }],
  ['objects', { a: 1, b: [1, 2] }, { a: 1, b: [1, 3] }],
  ['key order', { b: 1, a: 2 }, { a: 2, b: 3 }],
  ['strange keys', { 'a-b': 1, 2: 'x' }, { 'a-b': 2 }],
  ['orders', order(3), order(4)],
  ['big orders', order(12), { ...order(12), total: 5 }],
  ['classes', new Money(1), new Money(2)],
  ['class and object', new Money(1), { amount: 1, currency: 'ARS' }],
  ['class and other object', new Money(1), { x: 2 }],
  ['empty', {}, []],
  ['empty arrays', [], [1]],
  ['arrays', ['a', 'b', 'c'], ['a', 'c']],
  [
    'long arrays',
    Array.from({ length: 30 }, (_, i) => i),
    Array.from({ length: 30 }, (_, i) => i * 2),
  ],
  ['nested', { a: { b: { c: { d: 1 } } } }, { a: { b: { c: { d: 2 } } } }],
  ['dates', new Date(0), new Date(1)],
  ['date and text', new Date(0), '1970-01-01T00:00:00.000Z'],
  ['bad date', new Date(NaN), new Date(0)],
  ['maps', new Map([['a', 1]]), new Map([['a', 2]])],
  ['empty map', new Map(), new Map([['a', 2]])],
  ['sets', new Set([1, 2]), new Set([2, 3])],
  ['equal sets', new Set([1, { a: 1 }]), new Set([{ a: 1 }, 1])],
  ['regexp', /a/g, /b/],
  ['functions', boom, order],
  ['errors', new Error('a'), new Error('b')],
  ['own errors', new SoldOut('a'), new Error('a')],
  ['cycles', loop, loop2],
  ['symbols', Symbol('a'), 'a'],
];

const CASES: [name: string, use: (expect: Expect, fn: Fn) => void][] = [
  ...VALUES.flatMap(([name, received, expected]): typeof CASES => [
    [
      `${name}: toBe`,
      (expect) => {
        expect(received).toBe(expected);
      },
    ],
    [
      `${name}: not.toBe`,
      (expect) => {
        expect(received).not.toBe(received);
      },
    ],
    [
      `${name}: toEqual`,
      (expect) => {
        expect(received).toEqual(expected);
      },
    ],
    [
      `${name}: not.toEqual`,
      (expect) => {
        expect(received).not.toEqual(expected);
      },
    ],
    [
      `${name}: toBeUndefined`,
      (expect) => {
        expect(received).toBeUndefined();
      },
    ],
    [
      `${name}: toContain in an array`,
      (expect) => {
        expect([1, 'b']).toContain(expected);
      },
    ],
    [
      `${name}: toHaveLength`,
      (expect) => {
        expect(received).toHaveLength(2);
      },
    ],
    [
      `${name}: toMatch`,
      (expect) => {
        expect(received).toMatch('zz');
      },
    ],
    [
      `${name}: toBeGreaterThan`,
      (expect) => {
        expect(received).toBeGreaterThan(50);
      },
    ],
    [
      `${name}: called with`,
      (expect, fn) => {
        const f = fn();
        f(received);
        f();
        expect(f).toHaveBeenCalledWith(expected);
      },
    ],
    [
      `${name}: not called`,
      (expect, fn) => {
        const f = fn();
        f(received);
        expect(f).not.toHaveBeenCalled();
      },
    ],
  ]),
  [
    'not.toBeUndefined',
    (expect) => {
      expect(undefined).not.toBeUndefined();
    },
  ],
  [
    'a note',
    (expect) => {
      expect(1, 'el total').toBe(2);
    },
  ],
  [
    'toContain: text',
    (expect) => {
      expect('hola').toContain('z');
    },
  ],
  [
    'not.toContain: text',
    (expect) => {
      expect('hola').not.toContain('o');
    },
  ],
  [
    'toContain: number in text',
    (expect) => {
      expect('hola').toContain(1);
    },
  ],
  [
    'toContain: undefined',
    (expect) => {
      expect(undefined).toContain('a');
    },
  ],
  [
    'toContain: set',
    (expect) => {
      expect(new Set([1])).toContain(2);
    },
  ],
  [
    'not.toContain: array',
    (expect) => {
      expect([1]).not.toContain(1);
    },
  ],
  [
    'toContain: an equal object is not the same',
    (expect) => {
      expect([{ a: 1 }]).toContain({ a: 1 });
    },
  ],
  [
    'toMatch: regexp',
    (expect) => {
      expect('hola').toMatch(/z+/i);
    },
  ],
  [
    'not.toMatch',
    (expect) => {
      expect('hola').not.toMatch(/o/);
    },
  ],
  [
    'toHaveLength: text',
    (expect) => {
      expect('hola').toHaveLength(3);
    },
  ],
  [
    'toHaveLength: null',
    (expect) => {
      expect(null).toHaveLength(3);
    },
  ],
  [
    'not.toHaveLength',
    (expect) => {
      expect([1]).not.toHaveLength(1);
    },
  ],
  [
    'toBeGreaterThan',
    (expect) => {
      expect(2).toBeGreaterThan(2);
    },
  ],
  [
    'not.toBeGreaterThan',
    (expect) => {
      expect(3).not.toBeGreaterThan(2);
    },
  ],
  [
    'toThrow: does not',
    (expect) => {
      expect(() => 1).toThrow();
    },
  ],
  [
    'toThrow: named function does not',
    (expect) => {
      expect(order).toThrow('x');
    },
  ],
  [
    'toThrow: does',
    (expect) => {
      expect(boom).toThrow();
    },
  ],
  [
    'toThrow: text',
    (expect) => {
      expect(boom).toThrow('stock');
    },
  ],
  [
    'toThrow: other text',
    (expect) => {
      expect(boom).toThrow('precio');
    },
  ],
  [
    'toThrow: regexp',
    (expect) => {
      expect(boom).toThrow(/precio/);
    },
  ],
  [
    'toThrow: class',
    (expect) => {
      expect(boom).toThrow(Error);
    },
  ],
  [
    'toThrow: other class',
    (expect) => {
      expect(boom).toThrow(SoldOut);
    },
  ],
  [
    'toThrow: class, does not',
    (expect) => {
      expect(() => 1).toThrow(SoldOut);
    },
  ],
  [
    'toThrow: error',
    (expect) => {
      expect(boom).toThrow(new Error('No hay stock'));
    },
  ],
  [
    'toThrow: other error',
    (expect) => {
      expect(boom).toThrow(new Error('x'));
    },
  ],
  [
    'toThrow: not a function',
    (expect) => {
      expect(3).toThrow();
    },
  ],
  [
    'toThrow: a thrown text',
    (expect) => {
      expect(() => {
        throw 'x';
      }).toThrow('y');
    },
  ],
  [
    'not.toThrow',
    (expect) => {
      expect(boom).not.toThrow();
    },
  ],
  [
    'not.toThrow: does not',
    (expect) => {
      expect(() => 1).not.toThrow();
    },
  ],
  [
    'not.toThrow: text',
    (expect) => {
      expect(boom).not.toThrow('stock');
    },
  ],
  [
    'not.toThrow: other text',
    (expect) => {
      expect(boom).not.toThrow('x');
    },
  ],
  [
    'not.toThrow: class',
    (expect) => {
      expect(boom).not.toThrow(Error);
    },
  ],
  [
    'toHaveBeenCalled',
    (expect, fn) => {
      expect(fn()).toHaveBeenCalled();
    },
  ],
  [
    'toHaveBeenCalled: not a mock',
    (expect) => {
      expect(boom).toHaveBeenCalled();
    },
  ],
  [
    'toHaveBeenCalledTimes',
    (expect, fn) => {
      const f = fn();
      f();
      expect(f).toHaveBeenCalledTimes(2);
    },
  ],
  [
    'not.toHaveBeenCalledTimes',
    (expect, fn) => {
      const f = fn();
      f();
      expect(f).not.toHaveBeenCalledTimes(1);
    },
  ],
  [
    'toHaveBeenCalledWith: no calls',
    (expect, fn) => {
      expect(fn()).toHaveBeenCalledWith('a', { b: 2 });
    },
  ],
  [
    'not.toHaveBeenCalledWith',
    (expect, fn) => {
      const f = fn();
      f(1, 2);
      expect(f).not.toHaveBeenCalledWith(1, 2);
    },
  ],
  [
    'toHaveBeenCalledWith: many calls',
    (expect, fn) => {
      const f = fn();
      for (let i = 0; i < 4; i++) f(i, 'x');
      expect(f).toHaveBeenCalledWith(9, 'x');
    },
  ],
  [
    'the implementation runs',
    (expect, fn) => {
      expect(fn((x) => Number(x) + 1)(1)).toBe(3);
    },
  ],
];

interface Failure {
  name: string;
  message: string;
  diff: string | undefined;
}

// eslint-disable-next-line no-control-regex -- the real messages may carry terminal colors
const plain = (text: string) => text.replace(/\u001b\[\d+m/g, '');

function failureOf(
  attempt: () => void,
  diffOf: (error: Error) => string | undefined,
): Failure | 'passed' {
  try {
    attempt();
    return 'passed';
  } catch (error) {
    const { name, message } = error as Error;
    const diff = diffOf(error as Error);
    return { name, message: plain(message), diff: diff ? plain(diff) : undefined };
  }
}

describe('expect says the same as the real Vitest', () => {
  it.each(CASES)('%s', (_, use) => {
    const expected = failureOf(
      () => {
        use(real as unknown as Expect, vi.fn as unknown as Fn);
      },
      (error) => (processError(error) as { diff?: string }).diff,
    );
    const actual = failureOf(
      () => {
        use(ours, createMock);
      },
      (error) => (error instanceof AssertionError ? error.diff : undefined),
    );
    real(actual).toEqual(expected);
  });
});
