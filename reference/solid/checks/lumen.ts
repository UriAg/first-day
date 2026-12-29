import type { Env, Project } from './types.ts';

/** The fixed data and the fixed entry points: `src/orders-api.ts` and `src/sales/price-at.ts`. */
export interface Line {
  name: string;
  price: number;
  quantity: number;
  onSale: boolean;
}

/** Every field of the course. An act that has not reached one ignores it. */
export interface Cart {
  customer: {
    name: string;
    email: string;
    kind: 'person' | 'company';
    taxNumber: string;
    address: string;
    wholesale: boolean;
  };
  lines: Line[];
  couponCode: string | null;
  shipping: string;
  gift: boolean;
}

export interface Order extends Cart {
  id: number;
  placedAt: string;
  shippingPrice: number;
  discount: number;
  total: number;
}

export interface Email {
  to: string;
  subject: string;
  body: string;
}

export interface Api {
  viewCart(cart: Cart): {
    subtotal: number;
    discount: number;
    total: number;
    shipping: number;
    shippingLabel: string;
  };
  placeOrder(id: number, cart: Cart): Order;
  remindCart(cart: Cart): Email;
  invoiceFor(order: Order): string[];
  packingSlipFor(order: Order): string[];
  pay(order: Order, method?: string): { payment: string; state: string; emails: Email[] };
  retryPay(order: Order, method: string): { payment: string; state: string; emails: Email[] };
  cancel(
    order: Order,
    method: string,
  ): { state: string; refunded: number; forAdministration: string[] };
  deliveryTimeFor(kind: string): string;
}

export const MONDAY = '2027-01-18T10:00:00-03:00';

/** Providers that say yes to everything, as on a normal day. */
export const normalNetwork: Env['network'] = (url) => {
  if (url === 'https://cards.example/charges') return { status: 'approved' };
  if (url === 'https://cards.example/refunds') return { status: 'refunded' };
  if (url === 'https://qr.example/payments') return { state: 'CREDITED' };
  throw new Error(`404 ${url}`);
};

export function api(project: Project, env: Partial<Env> = {}): Api {
  return project.load('src/orders-api', env) as unknown as Api;
}

export const line = (name: string, price: number, quantity = 1, onSale = false): Line => ({
  name,
  price,
  quantity,
  onSale,
});

export const ana: Cart['customer'] = {
  name: 'Ana Ríos',
  email: 'ana@mail.example',
  kind: 'person',
  taxNumber: '27-30111222-4',
  address: 'Belgrano 120',
  wholesale: false,
};

export const bar: Cart['customer'] = {
  name: 'Bar El Faro',
  email: 'compras@elfaro.example',
  kind: 'company',
  taxNumber: '30-70111222-9',
  address: 'Mitre 45',
  wholesale: false,
};

export const cart = (changes: Partial<Cart> = {}): Cart => ({
  customer: ana,
  lines: [line('Lámpara', 25000, 2)],
  couponCode: null,
  shipping: 'home',
  gift: false,
  ...changes,
});

export const order = (changes: Partial<Order> = {}): Order => ({
  ...cart(),
  id: 1042,
  placedAt: MONDAY,
  shippingPrice: 4500,
  discount: 0,
  total: 54500,
  ...changes,
});

export const pesos = (amount: number) => `$ ${String(amount).replace(/\B(?=(\d{3})+$)/g, '.')}`;

/** The first amount in pesos that a text shows. */
export const amountIn = (text: string): number | null => {
  const found = /\$ ?([\d.]+\d|\d)/.exec(text);
  return found?.[1] ? Number(found[1].replaceAll('.', '')) : null;
};

/** For the Sales panel: `priceAt`, which has a file of its own. */
export const priceAt = (project: Project, of: Cart, moment: string, env: Partial<Env> = {}) => {
  const panel = project.load('src/sales/price-at', env) as unknown as {
    priceAt(cart: Cart, moment: Date): number;
  };
  return panel.priceAt(of, new Date(moment));
};
