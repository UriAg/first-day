/** What a page of the store shows, as data: from what the code answered, or written by the story. */
import { ORDERS } from '../../../reference/solid/checks/act1-store.ts';
import type { StorePage } from './content';
import { NEXT_ORDER, sampleId, sampleOf, type AnyOrder } from './samples';
import type { OrderRow, OrderView, RowId, Shown } from './views';

export interface ShopLine {
  name: string;
  quantity: number;
  /** Of one. */
  price: number;
}

interface Purchase {
  customer: string;
  lines: readonly ShopLine[];
  coupon: string | null;
  /** An amount, or what the code gave in its place. */
  discount: Shown;
  total: Shown;
}

/** A purchase as Administration sees it in a list: only what was saved. */
export interface InvoiceRow {
  number: number;
  day: string;
  customer: string;
  total: Shown;
}

export type ShopView =
  | ({
      kind: 'cart';
      subtotal: Shown;
      /** It was bought already, as this order. */
      bought?: { number: number; total: Shown; path: string };
    } & Purchase)
  /** The purchase is made. `day`: `2027-01-13`. */
  | ({ kind: 'order'; number: number; day: string } & Purchase)
  | { kind: 'email'; order: number; to: string; subject: string; body: string }
  /** It went out that day, and there is no copy. */
  | { kind: 'sent'; order: number; day: string }
  | { kind: 'invoice'; order: number; lines: readonly string[] }
  | { kind: 'invoices'; rows: readonly InvoiceRow[] };

export type ShopError = NonNullable<OrderRow['error']>;

const ROW: Record<Exclude<StorePage['kind'], 'invoices' | 'sent'>, RowId> = {
  cart: 'cart',
  order: 'charge',
  email: 'confirmation',
  invoice: 'invoice',
};

export const INVOICES_PATH = '/admin/facturas';
export const orderPath = (order: number) => `/pedidos/${order}`;
export const invoicePath = (order: number) => `${INVOICES_PATH}/${order}`;
export const emailPath = (order: number) => `/admin/pedidos/${order}/mail`;

/** The email of a purchase of these days can be seen as it would go out. The older ones are gone. */
const RECENT = '2027-01-08';

/** The pages of one purchase: what the customer sees, and what the company sends. */
export const pagesOf = (order: Pick<AnyOrder, 'id' | 'placedAt'>): StorePage[] => {
  const sample = sampleId(order);
  const { id } = order;
  return [
    { path: orderPath(id), kind: 'order', sample, label: `Pedido ${id}`, isUnlisted: true },
    { path: invoicePath(id), kind: 'invoice', sample, label: `Factura ${id}`, isUnlisted: true },
    {
      path: emailPath(id),
      kind: order.placedAt < RECENT ? 'sent' : 'email',
      sample,
      label: `Mail de compra ${id}`,
      isUnlisted: true,
    },
  ];
};

/** A page with what the code answered for its sample. Null while there is no answer. */
export function shopView(
  { kind, sample: id = '', bought }: Pick<StorePage, 'kind' | 'sample' | 'bought'>,
  orders: readonly OrderView[],
  /** The purchases made in the notebook: in production there are none. */
  placed: readonly AnyOrder[] = [],
): ShopView | { error: ShopError } | null {
  if (kind === 'invoices') {
    const rows = [...Object.values(ORDERS), ...placed].map(
      ({ id: number, placedAt: day, customer: { name: customer }, total }) =>
        ({ number, day, customer, total }) satisfies InvoiceRow,
    );
    return { kind, rows: rows.sort((a, b) => b.number - a.number) };
  }
  const sample = sampleOf(id, placed);
  if (kind === 'sent') {
    const { id: order = 0, placedAt: day = '' } = sample?.order ?? {};
    return { kind, order, day };
  }
  const seen = orders.find((order) => order.id === id);
  // An order that was saved some day says what it says: no code makes it again.
  const saved = kind === 'order' ? sample?.order : undefined;
  if (!sample || !(seen || saved)) return null;
  const row = seen?.rows.find((one) => one.id === ROW[kind]);
  if (!row && !saved) return null;
  if (row?.error && !saved) return { error: row.error };

  const about = sample.cart ?? sample.order;
  if (!about) return null;
  const facts = row?.facts ?? {};
  const purchase: Purchase = {
    customer: about.customer.name,
    lines: about.lines.map(({ name, quantity, price }) => ({ name, quantity, price })),
    coupon: about.couponCode,
    discount: saved?.discount ?? facts['discount'] ?? null,
    total: saved?.total ?? facts['total'] ?? null,
  };
  switch (kind) {
    case 'cart': {
      const order = sampleOf(bought ?? '')?.order;
      return {
        kind,
        ...purchase,
        subtotal: facts['subtotal'] ?? null,
        ...(order
          ? { bought: { number: order.id, total: order.total, path: orderPath(order.id) } }
          : {}),
      };
    }
    case 'order':
      return {
        kind,
        ...purchase,
        number: saved?.id ?? NEXT_ORDER,
        day: (saved?.placedAt ?? seen?.now ?? '').slice(0, 10),
      };
    case 'email': {
      const [email] = row?.emails ?? [];
      const order = sample.order?.id ?? NEXT_ORDER;
      return email ? { kind, order, to: email.to, subject: email.subject, body: email.body } : null;
    }
    case 'invoice':
      return { kind, order: sample.order?.id ?? NEXT_ORDER, lines: row?.lines ?? [] };
  }
}

/**
 * What a cart becomes when somebody buys it, with what the code charges. Null when the code does not
 * get there.
 */
export function purchaseOf(
  id: string,
  orders: readonly OrderView[],
): Omit<AnyOrder, 'id' | 'placedAt'> | null {
  const cart = sampleOf(id)?.cart;
  const row = orders.find((order) => order.id === id)?.rows.find((one) => one.id === ROW.order);
  if (!cart || !row || row.error) return null;
  const { discount, total } = row.facts;
  return { ...cart, discount: Number(discount), total: Number(total) };
}
