import { describe, expect, it } from 'vitest';
import { baseOf, createWorld, type Judgement, type OrderView } from '../../chapters/solid';
import { mapProps } from './mapProps';
import { sampleOrders } from './orderCards';
import { resultsOf } from './results';
import type { WorkspaceState } from './workspace';

const order = (id: string, now: string): OrderView => ({
  id,
  now,
  shipping: 'home',
  gift: false,
  customer: { name: 'Ana', kind: 'person' },
  rows: [],
});

describe('the UTC time of an order', () => {
  const orders = [
    order('sunday-21-00', '2027-01-17T21:00:00-03:00'),
    { ...order('panel-friday', ''), moment: '2027-01-22T12:00:00-03:00' },
  ];

  it('goes with the ones that are about an hour, once the story got to it', () => {
    expect(sampleOrders(orders).map(({ detail }) => detail)).toEqual([
      'cupón VERANO20',
      '1 Silla · cupón VUELTA10',
    ]);
    expect(sampleOrders(orders, [], { showUtc: true }).map(({ detail }) => detail)).toEqual([
      'cupón VERANO20 · en UTC, lunes 00:00',
      '1 Silla · cupón VUELTA10',
    ]);
  });
});

describe('what the last save gave', () => {
  const RED = 'src/a.test.ts > on Sunday';
  const reasons = {
    wrong: 'at 21:00: expected [45000,45000,45000], got [50000,50000,50000]',
    breaks: 'it breaks: TypeError: boom',
    pending: 'it breaks: Error: priceAt is not written yet',
  };
  const after = (checks: Record<string, string>, failing: string[] = [], seen: string[] = []) => {
    const judged = {
      save: 0,
      status: 'done',
      step: 'act2/incident',
      errors: [],
      escapes: [],
      works: false,
      passes: false,
      cost: { files: 0, places: 0 },
      tests: {
        files: [
          {
            file: 'src/a.test.ts',
            errors: [],
            tests: failing.map((name) => ({ name: [name], status: 'failed' })),
          },
        ],
      },
      checks: Object.entries(checks).map(([id, reason]) => ({
        id,
        level: 'required',
        passed: false,
        reason,
      })),
    };
    const world = { ...createWorld('act2'), red: { files: {}, tests: seen } };
    const state = { running: false, settled: 0, world, answer: { judged, mission: 'M2.2' } };
    return resultsOf(state as unknown as WorkspaceState, {}, () => ({}));
  };
  const SUNDAY = 'coupon-works-on-sunday-night';

  it('what is not done yet is not a mistake, and an amount is said once', () => {
    const { status, checks } = after({ [SUNDAY]: reasons.wrong });
    expect(status).toEqual({ kind: 'missing', count: 1 });
    expect(checks[0]?.detail).toBe('Esperábamos $ 45.000 y da $ 50.000.');
    const pending = after({ 'price-on-friday': reasons.pending });
    expect(pending.status.kind).toBe('missing');
    expect(pending.checks[0]?.detail).toBe('Todavía no está escrita.');
  });

  it('a code that stops halfway is one', () => {
    const { status, checks } = after({ [SUNDAY]: reasons.breaks, 'price-on-friday': 'no' });
    expect(status).toEqual({ kind: 'problems', count: 1 });
    expect(checks.map(({ broken }) => broken)).toEqual([true, undefined]);
  });

  it('the test that shows the bug has to fail while the bug is there, and not after', () => {
    const red = after({ [SUNDAY]: reasons.wrong }, ['on Sunday'], [RED]);
    expect(red.status.kind).toBe('missing');
    expect(red.summary).toMatch(/^Tu test falla con el error todavía ahí/);
    expect(after({ [SUNDAY]: reasons.wrong }, ['another'], [RED]).status.kind).toBe('problems');
    const fixed = after({ 'test-seen-failing-then-passing': 'no' }, ['on Sunday'], [RED]);
    expect(fixed.status).toEqual({ kind: 'problems', count: 1 });
  });

  it('while a test fails, nobody says that the tests depend on the day', () => {
    const { checks, status } = after(
      { [SUNDAY]: 'no', 'tests-pass-any-day': 'no' },
      ['on Sunday'],
      [RED],
    );
    expect(checks.find(({ id }) => id === 'tests-pass-any-day')?.passed).toBeNull();
    expect(status).toEqual({ kind: 'missing', count: 1 });
  });
});

describe('the layers of the map', () => {
  const RULE = 'src/coupons/discount.ts';
  const INVOICE = 'src/invoices/invoice.ts';
  const shape = {
    graph: { modules: [RULE, INVOICE, 'src/payments/card-provider.ts'], edges: [] },
    outside: [{ file: RULE, what: 'clock' }],
  } as unknown as Judgement['shape'];
  const judgement = {
    errors: [],
    orders: [],
    shipping: null,
    shape,
    shapeBefore: shape,
  } as unknown as Judgement;
  const world = createWorld('act2', { files: baseOf('act2') });
  const map = (...layers: string[]) =>
    mapProps({ world, view: { judgement, key: '' } }, new Set(layers));

  it('says on the arrows how the rule knows the time, and who asks for each end', () => {
    const arrows = (line: string, ...layers: string[]) => {
      const code = `export function couponDiscount(cart: Cart) {}\n${line}\ncoupon.percent`;
      const files = { ...baseOf('act2'), [RULE]: code };
      const graph = {
        modules: [RULE, INVOICE],
        edges: [{ from: INVOICE, to: RULE, specifier: '../coupons/discount', typeOnly: false }],
      };
      const reads = { graph, outside: [{ file: RULE, line: 2, what: 'clock' }] };
      const judged = { ...judgement, shape: reads, shapeBefore: reads } as unknown as Judgement;
      const seen = { world: createWorld('act2', { files }), view: { judgement: judged, key: '' } };
      return mapProps(seen, new Set(layers))?.imports.map(({ label }) => label);
    };
    expect(arrows('  const today = new Date().toISOString();', 'outside')).toEqual([
      undefined,
      'lo lee sola',
    ]);
    const byDefault = 'si nadie le dice otra cosa';
    expect(arrows('  now = new Date(),', 'outside')).toEqual([undefined, byDefault]);
    expect(arrows('  clock: () => Date = () => new Date(),', 'outside')?.[1]).toBe(byDefault);
    // The one of the rule is enough: the arrow brings the other.
    expect(arrows('', 'owners:Ventas')).toContain('lo pide otra gente');
    expect(arrows('', 'names')).not.toContain('lo pide otra gente');
  });

  it('shows what is outside, and who asks for each module, one by one or all at once', () => {
    const outside = (...layers: string[]) => map(...layers)?.outside?.map(({ id }) => id);
    expect(outside('names')).toEqual([]);
    expect(map('names')?.imports).toEqual([]);
    expect(outside('outside:clock')).toEqual(['clock']);
    expect(map('outside:clock')?.imports).toHaveLength(1);
    expect(outside('outside')).toEqual(['clock', 'cards']);
    const owners = (...layers: string[]) => map(...layers)?.modules.map(({ owner }) => owner);
    expect(owners('owners:Ventas')?.slice(0, 2)).toEqual(['Ventas', undefined]);
    expect(owners('owners')?.slice(0, 2)).toEqual(['Ventas', 'Administración']);
  });
});
