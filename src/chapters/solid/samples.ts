/** The orders that the order view follows, as the script lists them. */
import {
  ana,
  bar,
  cart,
  line,
  MONDAY,
  order,
  type Cart,
  type Line,
  type Order,
} from '../../../reference/solid/checks/lumen.ts';
import { ANA_CART, ORDERS } from '../../../reference/solid/checks/act1-store.ts';
import type { ActId } from './project';

/** `answer` is the provider's own word: `approved`, `declined`, `CREDITED`, `PENDING`… */
export interface Payment {
  method: 'card' | 'qr';
  answer: string;
}

/** What every act has of them. The rest of the fields arrive with the acts. */
type AnyCart = Pick<Cart, 'couponCode'> &
  Partial<Omit<Cart, 'couponCode' | 'customer' | 'lines'>> & {
    customer: Pick<Cart['customer'], 'name' | 'email'> & Partial<Cart['customer']>;
    lines: readonly (Pick<Line, 'name' | 'price' | 'quantity'> & Partial<Line>)[];
  };
export type AnyOrder = AnyCart &
  Pick<Order, 'id' | 'placedAt' | 'discount' | 'total'> & { shippingPrice?: number };

/** With a cart, the order is placed first. With an order, it was placed before. */
export interface Sample {
  now?: string;
  cart?: AnyCart;
  order?: AnyOrder;
  payment?: Payment;
  /** The customer also tries again from the page of the order. */
  retries?: boolean;
  /** Cancelled, and it was paid with this. */
  cancelled?: 'card' | 'qr';
  /** Sales asks what the cart costs at this moment, and nothing else. */
  moment?: string;
  /** Only once the code knows this shipping type. */
  needs?: string;
}

const verano = cart({ couponCode: 'VERANO20' });
const vuelta = cart({ couponCode: 'VUELTA10', lines: [line('Silla', 40000)] });
const approved: Payment = { method: 'card', answer: 'approved' };
const declined: Payment = { method: 'card', answer: 'declined' };
/** In Act 2 nobody pays for the shipping yet. */
const unshipped = order({ shippingPrice: 0, total: 50000 });
const bulk = { ...bar, wholesale: true };

const shipped = (shipping: string, price: number): Sample => ({
  cart: cart({ shipping }),
  order: order({ shipping, shippingPrice: price, total: 50000 + price }),
  payment: approved,
  needs: shipping,
});

/** The morning of each act: an order that does not say when it was placed is of that day. */
export const DAY_OF: Readonly<Record<ActId, string>> = {
  act1: '2027-01-14T10:00:00-03:00',
  act2: MONDAY,
  act3: '2027-01-19T10:00:00-03:00',
  act4: '2027-01-25T10:00:00-03:00',
  act5: '2027-01-29T10:00:00-03:00',
};

export const SAMPLES: Readonly<Record<string, Sample>> = {
  // Act 1
  'ana-cart': { cart: ANA_CART },
  ...Object.fromEntries(Object.values(ORDERS).map((one) => [`order-${one.id}`, { order: one }])),
  // Act 2
  'sunday-20-59': { now: '2027-01-17T20:59:00-03:00', cart: verano },
  'sunday-21-00': { now: '2027-01-17T21:00:00-03:00', cart: verano },
  'sunday-22-00': { now: '2027-01-17T22:00:00-03:00', cart: verano },
  'sunday-23-59': { now: '2027-01-17T23:59:59-03:00', cart: verano },
  'monday-00-00': { now: '2027-01-18T00:00:00-03:00', cart: verano },
  'monday-10-00': { cart: verano },
  'panel-today': { cart: vuelta, moment: MONDAY },
  'panel-thursday': { cart: vuelta, moment: '2027-01-21T22:00:00-03:00' },
  'panel-friday': { cart: vuelta, moment: '2027-01-22T12:00:00-03:00' },
  'unshipped-approved': { order: unshipped, payment: approved },
  'unshipped-declined': { order: unshipped, payment: declined },
  // Act 3
  home: shipped('home', 4500),
  'post-office': shipped('postOffice', 3000),
  'store-pickup': shipped('storePickup', 0),
  express: shipped('express', 9000),
  person: { order: order() },
  company: { order: order({ customer: bar }) },
  // Act 4
  'card-approved': { order: order(), payment: approved },
  'card-declined': { order: order(), payment: declined },
  'qr-credited': { order: order(), payment: { method: 'qr', answer: 'CREDITED' } },
  'qr-pending': { order: order(), payment: { method: 'qr', answer: 'PENDING' } },
  'qr-expired': { order: order(), payment: { method: 'qr', answer: 'EXPIRED' } },
  'cancelled-card': { order: order(), cancelled: 'card' },
  'cancelled-qr': { order: order(), cancelled: 'qr' },
  // Act 5
  normal: { order: order({ discount: 5000, total: 49500 }), payment: approved },
  gift: { order: order({ gift: true }), payment: approved },
  pickup: {
    order: order({ shipping: 'storePickup', shippingPrice: 0, total: 50000 }),
    payment: approved,
  },
  'company-paid': { order: order({ customer: bar }), payment: approved },
  'card-in-review': {
    order: order(),
    payment: { method: 'card', answer: 'in_review' },
    retries: true,
  },
  wholesale: { cart: cart({ customer: bulk }), payment: approved },
  /** Paid when the wholesale discount was 10%. */
  'wholesale-december': {
    order: order({
      id: 1003,
      placedAt: '2026-12-10T15:00:00-03:00',
      customer: bulk,
      discount: 5000,
      total: 49500,
    }),
  },
  retail: { cart: cart({ customer: ana }), payment: approved },
};

/** The number that the next purchase gets. */
export const NEXT_ORDER = 2072;

/** By its id: one of the course's, or a purchase made in the notebook. */
export const sampleOf = (id: string, placed: readonly AnyOrder[] = []): Sample | undefined => {
  const order = placed.find((one) => sampleId(one) === id);
  return order ? { order } : SAMPLES[id];
};
export const sampleId = ({ id }: Pick<AnyOrder, 'id'>): string => `order-${id}`;

export const ORDERS_OF: Readonly<Record<ActId, readonly string[]>> = {
  act1: ['ana-cart', ...Object.values(ORDERS).map(({ id }) => `order-${id}`)],
  act2: [
    'sunday-20-59',
    'sunday-21-00',
    'sunday-22-00',
    'sunday-23-59',
    'monday-00-00',
    'monday-10-00',
    'panel-today',
    'panel-thursday',
    'panel-friday',
    'unshipped-approved',
    'unshipped-declined',
  ],
  act3: ['home', 'post-office', 'store-pickup', 'express', 'person', 'company'],
  act4: [
    'card-approved',
    'card-declined',
    'qr-credited',
    'qr-pending',
    'qr-expired',
    'cancelled-card',
    'cancelled-qr',
  ],
  act5: [
    'normal',
    'gift',
    'pickup',
    'company-paid',
    'card-in-review',
    'wholesale',
    'wholesale-december',
    'retail',
  ],
};
