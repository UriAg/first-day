/**
 * What the reactions and the closings read in the text of the player's code. A text can be written
 * in many ways, so these only choose what somebody says, and never block.
 */
import type { Judgement } from './judge/types';
import { costOf } from '../../../reference/solid/harness/cost.ts';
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

/** Also the tests that providers share: `provider-tests.ts`. */
const isTestFile = (path: string) => /(?:\.test|-tests)\.ts$/.test(path);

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
  testCode(files).some(({ code }) =>
    /\bsetSystemTime\(|\bglobalThis\b[^;\n]*\bDate\b[^;\n]*=/.test(code),
  );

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

/** The rule takes the three hours away by itself, and `storeDay` was already there for that. */
export const ruleHasItsOwnZone = (files: Project): boolean =>
  rulePlaces(files).some((path) => {
    const code = withoutComments(files[path] ?? '');
    return !/\bstoreDay\b/.test(code) && /\b3\s*\*\s*60\b|\b10_?800_?000\b|-03:00/.test(code);
  });

/** The project itself, and not a test, puts another clock for everybody. */
export const codeSwapsTheClock = (files: Project): boolean =>
  Object.entries(files).some(
    ([path, code]) =>
      !isTestFile(path) &&
      /\bglobalThis\b[^;\n]*\bDate\b|^\s*Date(?:\.now)?\s*=[^=]/m.test(withoutComments(code)),
  );

/** A test puts another network for the whole program. */
export const testsSwapTheNetwork = (files: Project): boolean =>
  testCode(files).some(({ code }) => /\bhttpPost\b/.test(code));

/** `payOrder` takes something else than the order: who to charge with. */
export const payTakesTheProvider = (files: Project): boolean =>
  /\bpayOrder\s*(?:=\s*)?\([^()]*,/.test(withoutComments(files['src/checkout/pay-order.ts'] ?? ''));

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

/** The rest of Lumen can call this function of `src/orders-api.ts`. */
export const hasEntry = (files: Project, name: string): boolean =>
  entriesOf(files['src/orders-api.ts'] ?? '').has(name);

// --- Shipping types ---

/** The code already names this shipping type. */
export const knowsShipping = (files: Project, kind: string): boolean =>
  Object.values(files).some((code) => new RegExp(`\\b${kind}\\b`).test(withoutComments(code)));

/** The price has a `default` for whatever comes. One that only takes `never` answers nobody. */
export const priceAnswersForAll = (files: Project): boolean =>
  /\bdefault\s*:(?![^}]*never)/i.test(
    withoutComments(files['src/shipping/shipping-price.ts'] ?? ''),
  );

/** The delivery times that Caro asked for are somewhere in the code. */
export const saysTheTimes = (files: Project): boolean =>
  Object.values(files).some((code) => /3 a 5 días|2 a 4 días|En el día/.test(code));

/**
 * Where the delivery times went: a column in the table that was there (it changes at every row), or
 * something new that leaves the rest alone. Null when it is neither.
 */
export function timesWent({ before, files }: SolidWorld): 'column' | 'apart' | null {
  const changed = Object.keys(before)
    .filter((path) => path !== 'src/orders-api.ts' && files[path] !== before[path])
    .map((path) => costOf({ [path]: before[path] ?? '' }, { [path]: files[path] ?? '' }));
  if (changed.some(({ places }) => places >= 4)) return 'column';
  return changed.every(({ touched }) => touched === 0) ? 'apart' : null;
}

// --- Payments ---

/** Every provider has to have a `refund` that promises to work: the QR's cannot keep it. */
export function refundIsPromised(files: Project): boolean {
  const contract = /(?:interface PaymentProvider\b|type PaymentProvider\s*=)[^{]*\{([^}]*)\}/;
  return Object.values(files).some((code) =>
    /\brefund\s*(?:\([^)]*\)\s*:|:\s*\([^)]*\)\s*=>)\s*void\b/.test(
      contract.exec(withoutComments(code))?.[1] ?? '',
    ),
  );
}

/** The call that gives the money back is written in the button, and not with its provider. */
export const refundIsInTheButton = (files: Project): boolean =>
  /cards\.example\/refunds/.test(withoutComments(files['src/checkout/cancel-order.ts'] ?? ''));

// --- Documents ---

/** How many options the function that the documents share has now. */
export function documentOptions(files: Project): number {
  const code = withoutComments(files['src/documents/render-document.ts'] ?? '');
  const [, fields = ''] = /\bDocumentOptions\b[^{]*\{([^}]*)\}/.exec(code) ?? [];
  return [...fields.matchAll(/\w+\??\s*:/g)].length;
}

const PACKING_SLIP = 'src/warehouse/packing-slip.ts';
const inInvoices = (files: Project) =>
  Object.keys(files).filter((path) => path.startsWith('src/invoices/'));

const usesRenderDocument = (files: Project, path: string): boolean =>
  /\brenderDocument\b/.test(withoutComments(files[path] ?? ''));

/** The packing slip still comes out of the function that the documents share. */
export const slipIsShared = (files: Project): boolean => usesRenderDocument(files, PACKING_SLIP);

export const invoiceIsShared = (files: Project): boolean =>
  inInvoices(files).some((path) => usesRenderDocument(files, path));

/** The invoice takes off, or writes over, the last line of the shared function, whatever it is. */
export const invoiceCutsTheLastLine = (files: Project): boolean =>
  invoiceIsShared(files) &&
  inInvoices(files).some((path) =>
    /\.slice\(\s*0\s*,\s*-1\s*\)|\.pop\(\)|\.splice\(\s*-1|\.length\s*-\s*1\s*\]\s*=[^=]/.test(
      withoutComments(files[path] ?? ''),
    ),
  );

// --- Wholesale customers ---

const COUPON_RULE = 'src/coupons/discount.ts';

/** The files that know the 15 %, tests apart. */
export const wholesalePlaces = (files: Project): string[] =>
  Object.keys(files).filter(
    (path) =>
      !isTestFile(path) &&
      /\b0?\.(?:15|85)\b|\b(?:15|85)\b/.test(withoutComments(files[path] ?? '')),
  );

/**
 * Where the wholesale discount went: `inside` the function of the coupon, in a file `apart` that this
 * function asks, or `above` both rules. Null when it is none of these.
 */
export function wholesaleWent(files: Project): 'inside' | 'apart' | 'above' | null {
  const code = Object.entries(files).flatMap(([path, text]) =>
    isTestFile(path) ? [] : [{ path, text: withoutComments(text) }],
  );
  const percent = code.filter(({ text }) => /\b0?\.(?:15|85)\b|\b(?:15|85)\b/.test(text));
  const [only] = percent;
  if (!only || percent.length > 1) return null;
  const [coupon = ''] =
    /\bcouponDiscount\b[^]*?\n\}/.exec(withoutComments(files[COUPON_RULE] ?? '')) ?? [];
  if (/wholesale/i.test(coupon)) return only.path === COUPON_RULE ? 'inside' : 'apart';
  // Who chooses between the two rules. An invoice only names the discount.
  const choosers = code.filter(
    ({ path, text }) => /\.wholesale\b/.test(text) && !/^src\/(?:invoices|documents)\//.test(path),
  );
  return choosers.length === 1 ? 'above' : null;
}
