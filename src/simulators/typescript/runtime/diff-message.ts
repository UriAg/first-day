import { pretty, type PrettyOptions } from './inspect';
import { lineDiff, type LineOp } from './line-diff';

const HEADER = '- Expected\n+ Received\n\n';
const CONTEXT = 5;
const NO_DIFFERENCE = 'Compared values have no visual difference.';

/** Vitest's block under a failed assertion, without colors. Empty when there is nothing to show. */
export function describeDifference(expected: unknown, received: unknown): string {
  if (typeof expected === 'string' && typeof received === 'string' && expected !== received) {
    if (expected && received && !`${expected}${received}`.includes('\n')) {
      return `Expected: "${expected}"\nReceived: "${received}"`;
    }
    const lines = (text: string) => (text === '' ? [] : text.split('\n'));
    return HEADER + unified(lineDiff(lines(expected), lines(received)));
  }
  return valueDiff(expected, received, HEADER);
}

/** One recorded call against the expected arguments. */
export function describeCall(expected: unknown[], received: unknown[]): string {
  return valueDiff(expected, received, '');
}

function valueDiff(expected: unknown, received: unknown, header: string): string {
  if (Object.is(expected, received)) return isCloned(expected) ? NO_DIFFERENCE : '';
  if (kindOf(expected) !== kindOf(received)) {
    const print = (value: unknown) =>
      pretty(value, { escape: true, callToJSON: false, maxDepth: 8 });
    return `- Expected:\n${print(expected)}\n\n+ Received:\n${print(received)}`;
  }
  const attempt = (options: PrettyOptions) => {
    const [a, b] = [pretty(sorted(expected), options), pretty(sorted(received), options)];
    return a === b ? undefined : header + unified(lineDiff(a.split('\n'), b.split('\n')));
  };
  const first = attempt({ escape: true });
  if (first !== undefined) return first;
  if (typeof expected !== 'object') return '';
  const inside = attempt({ escape: true, callToJSON: false, maxDepth: 8 });
  if (inside === undefined) return NO_DIFFERENCE;
  return `Compared values serialize to the same structure.\nPrinting internal object structure without calling \`toJSON\` instead.\n\n${inside}`;
}

/** Vitest compares copies of objects and lists, so the same one twice still gets a block. */
const isCloned = (value: unknown) =>
  /^\[object (Object|Array)\]$/.test(Object.prototype.toString.call(value));

/** Sets and maps are compared in order of their text, not in the order they were filled. */
function sorted(value: unknown): unknown {
  if (value instanceof Map) return new Map([...value].sort());
  return value instanceof Set ? new Set([...value].sort()) : value;
}

function kindOf(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value !== 'object') return typeof value;
  if (Array.isArray(value)) return 'array';
  const maker = (value as { constructor?: unknown }).constructor;
  return maker === RegExp || maker === Map || maker === Set || maker === Date
    ? (maker as { name: string }).name
    : 'object';
}

const SIGN = { same: ' ', removed: '-', added: '+' } as const;

function unified(ops: readonly LineOp[]): string {
  const kept = ops.map((_, i) =>
    ops.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some((op) => op.kind !== 'same'),
  );
  const whole = kept.every(Boolean);
  const lines: string[] = [];
  let expected = 0;
  let received = 0;
  ops.forEach((op, i) => {
    if (kept[i]) {
      if (!whole && !kept[i - 1]) lines.push(patchMark(ops, kept, i, expected, received));
      lines.push(
        op.text === '' && op.kind === 'same' ? '' : `${SIGN[op.kind]} ${op.text}`.trimEnd(),
      );
    }
    if (op.kind !== 'added') expected++;
    if (op.kind !== 'removed') received++;
  });
  return lines.join('\n');
}

function patchMark(
  ops: readonly LineOp[],
  kept: readonly boolean[],
  from: number,
  expected: number,
  received: number,
): string {
  const end = kept.indexOf(false, from);
  const patch = ops.slice(from, end === -1 ? undefined : end);
  const a = patch.filter((op) => op.kind !== 'added').length;
  const b = patch.filter((op) => op.kind !== 'removed').length;
  return `@@ -${expected + 1},${a} +${received + 1},${b} @@`;
}
