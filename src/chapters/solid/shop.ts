/** What a page of the store shows, as data: from what the code answered, or written by the story. */
import type { StorePage } from './content';
import { NEXT_ORDER, SAMPLES } from './samples';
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

export type ShopView =
  | ({ kind: 'cart'; subtotal: Shown } & Purchase)
  /** The purchase is made. `day`: `2027-01-13`. */
  | ({ kind: 'order'; number: number; day: string } & Purchase)
  | { kind: 'email'; to: string; subject: string; body: string }
  | { kind: 'invoice'; lines: readonly string[] };

export type ShopError = NonNullable<OrderRow['error']>;

const ROW: Record<StorePage['kind'], RowId> = {
  cart: 'cart',
  order: 'charge',
  email: 'confirmation',
  invoice: 'invoice',
};

/** A page with what the code answered for its sample. Null while there is no answer. */
export function shopView(
  { kind, sample: id }: Pick<StorePage, 'kind' | 'sample'>,
  orders: readonly OrderView[],
): ShopView | { error: ShopError } | null {
  const seen = orders.find((order) => order.id === id);
  const sample = SAMPLES[id];
  if (!seen || !sample) return null;
  const row = seen.rows.find((one) => one.id === ROW[kind]);
  // An order that was saved some day says what it says: no code makes it again.
  const saved = kind === 'order' ? sample.order : undefined;
  if (!row && !saved) return null;
  if (row?.error) return { error: row.error };

  const bought = sample.cart ?? sample.order;
  if (!bought) return null;
  const facts = row?.facts ?? {};
  const purchase: Purchase = {
    customer: bought.customer.name,
    lines: bought.lines.map(({ name, quantity, price }) => ({ name, quantity, price })),
    coupon: bought.couponCode,
    discount: saved?.discount ?? facts['discount'] ?? null,
    total: saved?.total ?? facts['total'] ?? null,
  };
  switch (kind) {
    case 'cart':
      return { kind, ...purchase, subtotal: facts['subtotal'] ?? null };
    case 'order':
      return {
        kind,
        ...purchase,
        number: saved?.id ?? NEXT_ORDER,
        day: (saved?.placedAt ?? seen.now).slice(0, 10),
      };
    case 'email': {
      const [email] = row?.emails ?? [];
      return email ? { kind, to: email.to, subject: email.subject, body: email.body } : null;
    }
    case 'invoice':
      return { kind, lines: row?.lines ?? [] };
  }
}
