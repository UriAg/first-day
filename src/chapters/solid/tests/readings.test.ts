import { describe, expect, it } from 'vitest';
import type { Project } from '../../../simulators/typescript';
import {
  hourWithNoZone,
  momentsInTests,
  movedEntry,
  newTests,
  ruleTakesTheMoment,
  testsAreTooEarly,
  testsFakeTheClock,
  testsFakeTheNetwork,
  testsOf,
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
