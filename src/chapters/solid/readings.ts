/**
 * What the reactions and the closings read in the text of the player's code. A text can be written
 * in many ways, so these only choose what somebody says, and never block.
 */
import type { Judgement } from './judge/types';
import { rulePlaces } from './map';
import type { Project } from '../../simulators/typescript/project';
import type { SolidWorld } from './world';

const STRING_OR_COMMENT = /(['"`])(?:\\[^]|(?!\1)[^\\])*\1|\/\/.*|\/\*[^]*?\*\//g;

/** A `//` inside a text is not a comment: `https://…`. */
const withoutComments = (code: string) =>
  code.replace(STRING_OR_COMMENT, (found) => (/^['"`]/.test(found) ? found : ''));

/** Where the parenthesis at `from` closes. The end, if it never does. */
function closing(code: string, from: number): number {
  let depth = 0;
  for (const { 0: found, index } of code
    .slice(from)
    .matchAll(/(['"`])(?:\\[^]|(?!\1)[^\\])*\1|[()]/g)) {
    if (found === '(') depth += 1;
    if (found === ')' && --depth === 0) return from + index + 1;
  }
  return code.length;
}

// --- Tests ---

export interface TestText {
  file: string;
  name: string;
  /** Without comments or spacing. */
  text: string;
}

const isTestFile = (path: string) => path.endsWith('.test.ts');

const testCode = (files: Project) =>
  Object.entries(files).flatMap(([file, code]) =>
    isTestFile(file) ? [{ file, code: withoutComments(code) }] : [],
  );

export const testsOf = (files: Project): TestText[] =>
  testCode(files).flatMap(({ file, code }) =>
    [...code.matchAll(/\b(?:test|it)\(\s*(['"`])((?:\\[^]|(?!\1)[^\\])*)\1/g)].map((match) => ({
      file,
      name: match[2] ?? '',
      text: code
        .slice(match.index, closing(code, code.indexOf('(', match.index)))
        .replace(/\s+/g, ''),
    })),
  );

const same = (one: TestText) => (other: TestText) =>
  one.file === other.file && one.name === other.name && one.text === other.text;

/** The tests that the player added or changed since the mission began. */
export function newTests({ before, files }: SolidWorld): TestText[] {
  const old = testsOf(before);
  return testsOf(files).filter((test) => !old.some(same(test)));
}

export interface FailedTest {
  file: string;
  name: string;
  /** The class of the error: `AssertionError` when an expectation did not hold. */
  error: string;
  message: string;
}

export function failedTests({ judged }: SolidWorld): FailedTest[] {
  if (judged?.status !== 'done') return [];
  const { tests }: Judgement = judged;
  return tests.files.flatMap(({ file, tests }) =>
    tests
      .filter(({ status }) => status === 'failed')
      .map(({ name, error }) => ({
        file,
        name: name.at(-1) ?? '',
        error: error?.name ?? '',
        message: error?.message ?? '',
      })),
  );
}

const isOneOf = (tests: readonly TestText[]) => (failed: FailedTest) =>
  tests.some(({ file, name }) => file === failed.file && name === failed.name);

/** The player's own tests that fail because an expectation does not hold. */
export const newTestsThatFail = (world: SolidWorld): FailedTest[] =>
  failedTests(world).filter(
    (failed) => failed.error === 'AssertionError' && isOneOf(newTests(world))(failed),
  );

/** The ones that were there, that nobody changed, and that fail now. */
export function oldTestsThatFail(world: SolidWorld): FailedTest[] {
  const now = testsOf(world.files);
  const untouched = testsOf(world.before).filter((test) => now.some(same(test)));
  return failedTests(world).filter(isOneOf(untouched));
}

/** A test faked the clock for the whole program: `vi.setSystemTime(…)`. */
export const testsFakeTheClock = (files: Project): boolean =>
  testCode(files).some(({ code }) => /\bsetSystemTime\(/.test(code));

/** A test answers in the place of the network, with the provider's own word. */
export const testsFakeTheNetwork = (files: Project): boolean =>
  testCode(files).some(({ code }) => /\bhttpPost\b/.test(code) && /['"`]declined['"`]/.test(code));

// --- Moments ---

export interface Moment {
  /** As the tests' machine takes it, in ms: with no zone, in UTC. */
  time: number;
  /** The hour that is written, if one is. */
  hour: number | null;
  /** It says of where that hour is: `Z`, `-03:00`. */
  zone: boolean;
}

/** `'2027-01-17T22:00:00-03:00'`. A day alone is a moment only inside a `new Date(…)`. */
const WRITTEN =
  /((?:new Date|setSystemTime)\(\s*)?(['"`])(\d{4}-\d\d-\d\d)(?:[T ](\d\d)(:\d\d(?::\d\d(?:\.\d+)?)?)(Z|[+-]\d\d:\d\d)?)?\2/g;
/** `new Date(2027, 0, 17, 22)`. */
const IN_NUMBERS = /new Date\(\s*(\d{4}\s*,[\d\s,]+)\)/g;

/** The moments that the tests write. */
export const momentsInTests = (files: Project): Moment[] =>
  testCode(files).flatMap(({ code }) => [
    ...[...code.matchAll(WRITTEN)].flatMap(([, inDate, , day = '', hour, rest = '', zone]) => {
      if (hour === undefined && inDate === undefined) return [];
      const written = hour === undefined ? day : `${day}T${hour}${rest}${zone ?? 'Z'}`;
      return [
        {
          time: Date.parse(written),
          hour: hour === undefined ? null : Number(hour),
          zone: zone !== undefined,
        },
      ];
    }),
    ...[...code.matchAll(IN_NUMBERS)].map(([, numbers = '']) => {
      const [year = 0, month = 0, day = 1, hour, minute = 0] = numbers
        .split(',')
        .filter((part) => part.trim() !== '')
        .map(Number);
      return {
        time: Date.UTC(year, month, day, hour ?? 0, minute),
        hour: hour ?? null,
        zone: false,
      };
    }),
  ]);

const HOURS_BEHIND_UTC = 3;

/** An hour in the tests that does not say of where it is: what hour it is for the customers. */
export function hourWithNoZone(files: Project): number | null {
  const found = momentsInTests(files).find(({ hour, zone }) => hour !== null && !zone);
  return found ? (24 + (found.hour ?? 0) - HOURS_BEHIND_UTC) % 24 : null;
}

const THE_BUG_BEGINS = Date.parse('2027-01-17T21:00:00-03:00');

/** Every moment in the tests is from when the coupon still worked. */
export function testsAreTooEarly(files: Project): boolean {
  const moments = momentsInTests(files);
  return moments.length > 0 && moments.every(({ time }) => time < THE_BUG_BEGINS);
}

// --- The rule of the coupon ---

/** The rule takes something else than the cart: the moment, or a clock. */
export const ruleTakesTheMoment = (files: Project): boolean =>
  rulePlaces(files).some((path) =>
    /(?:function \w+|=)\s*\([^()]*,/.test(withoutComments(files[path] ?? '')),
  );

// --- What the rest of Lumen calls ---

const ENTRIES = ['src/orders-api.ts', 'src/sales/price-at.ts'];

/** Its functions, by name, with the types of what it has to receive. */
function entriesOf(code: string): Map<string, string[] | null> {
  const clean = withoutComments(code);
  const found = new Map<string, string[] | null>();
  for (const { 1: name = '', index, 0: start } of clean.matchAll(/export function (\w+)\s*\(/g)) {
    const open = index + start.length - 1;
    found.set(name, required(clean.slice(open + 1, closing(clean, open) - 1)));
  }
  // Written in another way, it is there: what it takes is not read.
  for (const [, name = ''] of clean.matchAll(/export (?:const|let) (\w+)/g)) found.set(name, null);
  for (const [, names = ''] of clean.matchAll(/export \{([^}]*)\}/g)) {
    for (const one of names.split(','))
      found.set(
        one
          .trim()
          .split(/\s+as\s+/)
          .at(-1) ?? '',
        null,
      );
  }
  return found;
}

/** The types of the parameters that whoever calls cannot leave out. */
function required(parameters: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let part = '';
  for (const char of parameters) {
    if ('([{<'.includes(char)) depth += 1;
    if (')]}'.includes(char) || (char === '>' && !part.endsWith('='))) depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(part);
      part = '';
    } else part += char;
  }
  return [...parts, part]
    .filter((one) => one.trim() !== '' && !/^\s*\w+\s*\?/.test(one) && !/[^=]=[^=>]/.test(one))
    .map((one) => one.slice(one.indexOf(':') + 1).replace(/\s+/g, ''));
}

/**
 * The first function of the Wiki that is gone from its file, or that asks for something else.
 * What it takes besides, with a value by default, bothers nobody.
 */
export function movedEntry({ actBase, before, files }: SolidWorld): string | null {
  for (const path of ENTRIES) {
    const now = entriesOf(files[path] ?? '');
    for (const [name, asked] of entriesOf(actBase[path] ?? before[path] ?? '')) {
      const asks = now.get(name);
      if (asks === undefined) return name;
      if (asks !== null && asked !== null && asks.join() !== asked.join()) return name;
    }
  }
  return null;
}
