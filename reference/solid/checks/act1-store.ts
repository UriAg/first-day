/** The people, the carts and the orders of Act 1, in production and in its copy. No compiler here. */
import { amountIn } from './lumen.ts';
import type { Project } from './types.ts';

export interface Line {
  name: string;
  price: number;
  quantity: number;
}

export interface Cart {
  customer: { name: string; email: string };
  lines: Line[];
  couponCode: string | null;
}

export interface Order extends Cart {
  id: number;
  placedAt: string;
  discount: number;
  total: number;
}

/** `src/orders-api.ts`, as the rest of Lumen calls it in Act 1. */
export interface Api {
  viewCart(cart: Cart): { subtotal: number; discount: number; total: number };
  placeOrder(id: number, cart: Cart, placedAt: string): Order;
  confirmationFor(order: Order): { to: string; subject: string; body: string };
  invoiceFor(order: Order): string[];
}

export const api = (project: Project) => project.load('src/orders-api') as unknown as Api;

const line = (name: string, price: number, quantity = 1): Line => ({ name, price, quantity });
const person = (name: string, email: string) => ({ name, email: `${email}@mail.example` });

const ana = person('Ana Ríos', 'ana');
const lamps = [line('Lámpara', 25000, 2)];

/** The cart of the ticket. Its link is `/carrito/7f3k`. */
export const ANA_CART: Cart = { customer: ana, lines: lamps, couponCode: 'VERANO20' };

export const TODAY = '2027-01-14';

/** What the store saved that day. Sales asked for the cap on 9 December. */
export const ORDERS = {
  november: {
    id: 1893,
    placedAt: '2026-11-12',
    customer: person('Julián Paz', 'julian'),
    lines: lamps,
    couponCode: 'VERANO20',
    discount: 10000,
    total: 40000,
  },
  novemberBar: {
    id: 1907,
    placedAt: '2026-11-27',
    customer: { name: 'Bar El Faro', email: 'compras@elfaro.example' },
    lines: [line('Silla', 20000, 3)],
    couponCode: 'VERANO20',
    discount: 12000,
    total: 48000,
  },
  novemberPlain: {
    id: 1931,
    placedAt: '2026-11-30',
    customer: person('Lola Vega', 'lola'),
    lines: [line('Manta', 30000)],
    couponCode: null,
    discount: 0,
    total: 30000,
  },
  december: {
    id: 1985,
    placedAt: '2026-12-22',
    customer: person('Pablo Sosa', 'pablo'),
    lines: [line('Taza', 5000, 2)],
    couponCode: 'VERANO20',
    discount: 2000,
    total: 8000,
  },
  /** The one whose invoice an accountant sent back. */
  studio: {
    id: 2064,
    placedAt: '2027-01-11',
    customer: { name: 'Estudio Norte', email: 'pagos@estudionorte.example' },
    lines: [line('Silla', 20000, 4)],
    couponCode: 'VERANO20',
    discount: 5000,
    total: 75000,
  },
  ana: {
    id: 2071,
    placedAt: '2027-01-13',
    customer: ana,
    lines: lamps,
    couponCode: 'VERANO20',
    discount: 5000,
    total: 45000,
  },
} satisfies Record<string, Order>;

/** The discount that a text tells, with any words. Zero when it tells none. */
export const discountIn = (lines: string[]): number =>
  amountIn(lines.find((text) => /descuento|ahorr/i.test(text)) ?? '') ?? 0;

/** The discount of a purchase, in the four places where somebody reads it. */
export function discountsOf(project: Project, cart: Cart) {
  const { viewCart, placeOrder, confirmationFor, invoiceFor } = api(project);
  const order = placeOrder(1, cart, TODAY);
  return {
    cart: viewCart(cart).discount,
    charge: order.discount,
    email: discountIn(confirmationFor(order).body.split('\n')),
    invoice: discountIn(invoiceFor(order)),
  };
}
export type Discounts = ReturnType<typeof discountsOf>;
