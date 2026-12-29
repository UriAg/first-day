import { describe, expect, it } from 'vitest';
import { baseOf, createWorld, type Judgement, type OrderView } from '../../chapters/solid';
import { mapProps } from './mapProps';
import { sampleOrders } from './orderCards';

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
