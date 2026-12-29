import { describe, expect, it } from 'vitest';
import type { Project } from '../../../simulators/typescript';
import {
  hourWithNoZone,
  invoiceCutsTheLastLine,
  invoiceIsShared,
  momentsInTests,
  movedEntry,
  newTests,
  priceAnswersForAll,
  refundIsPromised,
  ruleTakesTheMoment,
  slipIsShared,
  testsAreTooEarly,
  testsFakeTheClock,
  testsFakeTheNetwork,
  testsOf,
  timesWent,
  wholesaleWent,
  codeSwapsTheClock,
  documentOptions,
  payTakesTheProvider,
  ruleHasItsOwnZone,
  wholesalePlaces,
} from '../readings';
import { createWorld, testsNameADate, type SolidWorld } from '../world';
import { STATES } from './reference';

const TEST = 'src/coupons/discount.test.ts';
const state = (id: string) => {
  const found = STATES[id];
  if (!found) throw new Error(id);
  return found;
};
const files = (id: string): Project => state(id).files;
const incident = (name: string) => files(`act2/incident/${name}`);
const challenge = (name: string) => files(`act2/challenge/${name}`);
const world = (after: Project, before = files('act2')): SolidWorld => ({
  ...createWorld('act2', { files: before }),
  files: after,
});
const testing = (code: string): Project => ({ [TEST]: code });

describe('the tests of the player', () => {
  it('knows which ones are new or changed, in every solution of Act 2', () => {
    const names = (id: string) =>
      newTests(world(files(id), state(id).before)).map(({ name }) => name);
    expect(names('act2/incident/no-test')).toEqual([]);
    for (const name of ['default-parameter', 'faked-clock', 'test-of-today', 'test-too-early'])
      expect(names(`act2/incident/${name}`)).toEqual(['works until midnight of its last day']);
    expect(names('act2/challenge/hidden-network')).toEqual([
      'a rejected card gets no confirmation',
    ]);
  });

  it('a comment, a blank line or a text with a parenthesis does not make one new', () => {
    const code = files('act2')[TEST] ?? '';
    const spaced = code.replace("test('never", "// mine (one\n\n  const x = ')';\ntest('never");
    expect(spaced).not.toBe(code);
    expect(newTests(world({ ...files('act2'), [TEST]: spaced }))).toEqual([]);
    expect(testsOf(testing("it('says ) and (', () => { ok('https://x'); }); after();"))).toEqual([
      { file: TEST, name: 'says ) and (', text: "it('says)and(',()=>{ok('https://x');})" },
    ]);
  });
});

describe('the moments that the tests name', () => {
  it('reads the ones of the solutions', () => {
    expect(testsNameADate(incident('test-of-today'))).toBe(false);
    for (const name of ['default-parameter', 'clock-function', 'faked-clock', 'test-too-early']) {
      expect(testsNameADate(incident(name)), name).toBe(true);
      expect(hourWithNoZone(incident(name)), name).toBeNull();
      expect(testsAreTooEarly(incident(name)), name).toBe(name === 'test-too-early');
    }
    expect(testsAreTooEarly(files('act2'))).toBe(false);
  });

  it('an hour with no zone is the one of UTC', () => {
    const hour = (moment: string) => hourWithNoZone(testing(`const now = ${moment};`));
    expect(hour("new Date('2027-01-17T22:00:00')")).toBe(19);
    expect(hour("new Date('2027-01-17 23:30')")).toBe(20);
    expect(hour('new Date(2027, 0, 17, 22, 0)')).toBe(19);
    expect(hour("new Date('2027-01-17T22:00:00Z')")).toBeNull();
    expect(hour("new Date('2027-01-17')")).toBeNull();
    expect(hour('new Date(2027, 0, 17)')).toBeNull();
    expect(hourWithNoZone(testing("// new Date('2027-01-17T22:00:00')"))).toBeNull();
  });

  it('a day alone begins at midnight in UTC', () => {
    expect(momentsInTests(testing("new Date('2027-01-17')"))).toEqual([
      { time: Date.UTC(2027, 0, 17), hour: null, zone: false },
    ]);
    expect(momentsInTests(testing("const lastDay = '2027-01-17';"))).toEqual([]);
  });
});

describe('the shape of the solution', () => {
  it('knows who passes the moment, and who fakes the clock or the network', () => {
    for (const name of ['default-parameter', 'from-the-edge', 'clock-function'])
      expect(ruleTakesTheMoment(incident(name)), name).toBe(true);
    for (const name of ['faked-clock', 'no-test'])
      expect(ruleTakesTheMoment(incident(name)), name).toBe(false);
    expect(testsFakeTheClock(incident('faked-clock'))).toBe(true);
    expect(testsFakeTheClock(incident('default-parameter'))).toBe(false);
    for (const name of ['default-parameter', 'provider-object', 'decision-apart', 'faked-network'])
      expect(testsFakeTheNetwork(challenge(name)), name).toBe(name === 'faked-network');
  });

  it('finds the function of the Wiki that is gone, or that asks for something else', () => {
    for (const id of Object.keys(STATES).filter((one) => /^act[12]\//.test(one)))
      expect(movedEntry(world(files(id), files(id.slice(0, 4)))), id).toBeNull();
    const API = 'src/orders-api.ts';
    const change = (from: string, to: string) => {
      const code = files('act2')[API] ?? '';
      expect(code).toContain(from);
      return movedEntry(world({ ...files('act2'), [API]: code.replace(from, to) }));
    };
    expect(change('function viewCart(', 'function showCart(')).toBe('viewCart');
    expect(change('placeOrder(id: number, cart: Cart)', 'placeOrder(cart: Cart)')).toBe(
      'placeOrder',
    );
    expect(change('viewCart(cart: Cart)', 'viewCart(cart: Cart, now: Date)')).toBe('viewCart');
    expect(change('viewCart(cart: Cart)', 'viewCart(cart: Cart, now = new Date())')).toBeNull();
    expect(change('viewCart(cart: Cart)', 'viewCart(c: Cart, now?: Date)')).toBeNull();
    expect(change('export function viewCart(', 'function viewCart(')).toBe('viewCart');
    expect(
      change(
        'export function viewCart(cart: Cart): CartSummary {',
        'export const viewCart = (cart: Cart): CartSummary => {',
      ),
    ).toBeNull();
    const without = Object.entries(files('act2')).filter(([path]) => path !== API);
    expect(movedEntry(world(Object.fromEntries(without)))).toBe('viewCart');
  });
});

describe('the code of Acts 3 to 5', () => {
  const PRICE = 'src/shipping/shipping-price.ts';
  const INVOICE = 'src/invoices/invoice.ts';
  const went = (id: string) => world(state(id).files, state(id).before);

  it('no solution moves what the rest of Lumen calls', () => {
    for (const id of Object.keys(STATES).filter((one) => /^act[345]\//.test(one)))
      expect(movedEntry(world(files(id), files(id.slice(0, 4)))), id).toBeNull();
  });

  it('a price that answers for any shipping, and not one that only takes `never`', () => {
    const price = (last: string) =>
      priceAnswersForAll({ [PRICE]: `switch (kind) {\n  case 'home': return 1;\n  ${last}\n}` });
    expect(priceAnswersForAll(files('act3/pickup/zero-by-default'))).toBe(true);
    expect(priceAnswersForAll(files('act3/pickup/every-place'))).toBe(false);
    expect(price('default: return 0;')).toBe(true);
    expect(price('// default: return 0;')).toBe(false);
    expect(price('default: return assertNever(kind);')).toBe(false);
    expect(price('default: { const nobody: never = kind; return nobody; }')).toBe(false);
  });

  it('where the times went', () => {
    for (const name of ['new-table', 'new-switch'])
      expect(timesWent(went(`act3/challenge/${name}`)), name).toBe('apart');
    for (const name of ['column-in-one-table', 'column-in-type-table'])
      expect(timesWent(went(`act3/challenge/${name}`)), name).toBe('column');
  });

  it('a type that promises refunds for everybody', () => {
    for (const name of ['refund-apart', 'refund-type', 'optional-refund', 'promise-and-ask'])
      expect(refundIsPromised(files(`act4/challenge/${name}`)), name).toBe(
        name === 'promise-and-ask',
      );
    const says = (field: string) =>
      refundIsPromised({ 'src/a.ts': `interface PaymentProvider {\n  ${field}\n}` });
    expect(says('refund: (order: Order) => void;')).toBe(true);
    // This one says that it can fail.
    expect(says('refund(order: Order): boolean;')).toBe(false);
  });

  it('tests that the providers share count as tests', () => {
    expect(newTests(went('act4/shared-tests/conditional-test')).map(({ name }) => name)).toEqual([
      'says pending while the money may still come',
    ]);
    expect(newTests(went('act4/shared-tests/nothing-added'))).toEqual([]);
  });

  it('which documents still come out of the shared function', () => {
    const shared = (id: string) => [slipIsShared(files(id)), invoiceIsShared(files(id))];
    expect(shared('act5')).toEqual([true, true]);
    expect(shared('act5/gift/slip-taken-out')).toEqual([false, true]);
    expect(shared('act5/footer/invoice-taken-out')).toEqual([false, false]);
    expect(invoiceCutsTheLastLine(files('act5/footer/last-line-replaced'))).toBe(true);
    expect(invoiceCutsTheLastLine(files('act5/footer/on-sixth-option'))).toBe(false);
    const own = { [INVOICE]: 'const last = lines.pop();' };
    expect(invoiceCutsTheLastLine(own)).toBe(false);
  });

  it('where the wholesale discount went', () => {
    for (const [name, where] of [
      ['rule-apart', 'apart'],
      ['on-sixth-option', 'apart'],
      ['inside-the-coupon', 'inside'],
      ['chooser', 'above'],
    ] as const)
      expect(wholesaleWent(files(`act5/challenge/${name}`)), name).toBe(where);
    const chooser = files('act5/challenge/chooser');
    const REMINDER = 'src/emails/abandoned-cart.ts';
    // Two places choose: nothing is above both rules.
    const twice = { ...chooser, [REMINDER]: 'const price = cart.customer.wholesale ? a : b;' };
    expect(wholesaleWent(twice)).toBeNull();
    expect(wholesaleWent(files('act5'))).toBeNull();
  });

  it('who changes the clock, takes the three hours away or keeps copies', () => {
    expect(codeSwapsTheClock(files('act2/request/on-clock-function'))).toBe(false);
    expect(codeSwapsTheClock({ 'src/a.ts': 'globalThis.Date = Fake;' })).toBe(true);
    expect(ruleHasItsOwnZone(files('act2/incident/default-parameter'))).toBe(false);
    const RULE = 'src/coupons/discount.ts';
    const own = (files('act2/incident/default-parameter')[RULE] ?? '')
      .replace(/^import \{ storeDay.*\n/m, '')
      .replace('storeDay(now)', 'new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString()');
    expect(ruleHasItsOwnZone({ [RULE]: own })).toBe(true);
    expect(payTakesTheProvider(files('act2/challenge/default-parameter'))).toBe(true);
    expect(payTakesTheProvider(files('act2'))).toBe(false);
    expect(documentOptions(files('act5'))).toBe(5);
    expect(documentOptions(files('act5/footer/on-sixth-option'))).toBe(7);
    expect(wholesalePlaces(files('act5'))).toEqual([]);
    expect(wholesalePlaces(files('act5/challenge/copied-in-four-places'))).toHaveLength(4);
  });
});
