/**
 * The order view: what a customer, the warehouse and Administration get for a few orders, made by
 * running the player's code through its entry points. Data only: the words are the interface's.
 */
import { SHIPPING } from '../../../reference/solid/checks/act3.ts';
import {
  amountIn,
  cart,
  order,
  type Email,
  type Order,
} from '../../../reference/solid/checks/lumen.ts';
import type { Env } from '../../../reference/solid/checks/types.ts';
import type { Bench, LoadedModule, Place, Project } from '../../simulators/typescript';
import { surroundings } from './judge/project';
import { baseOf, type ActId } from './project';
import {
  DAY_OF,
  NEXT_ORDER,
  sampleId,
  sampleOf,
  type AnyOrder,
  type Payment,
  type Sample,
} from './samples';

export type Shown = string | number | null;

const ROWS = [
  'cart',
  'charge',
  'reminder',
  'confirmation',
  'payment',
  'retry',
  'cancellation',
  'emails',
  'invoice',
  'packing-slip',
  'delivery-time',
  'sales-price',
] as const;

export type RowId = (typeof ROWS)[number];

export type MismatchCode =
  /** The amounts of the cart, or of the reminder, are not the ones charged. */
  | 'not-what-is-charged'
  /** The invoice does not say what the order says that was charged. */
  | 'not-what-was-charged'
  /** The text talks about another way of delivering. */
  | 'not-how-it-arrives'
  | 'gift-shows-price'
  /** The code says `paid`, or ships, with no money. */
  | 'no-money'
  /** The code gives up on money that can still come. */
  | 'money-may-come'
  /** The money came, and the order does not move on. */
  | 'money-ignored'
  /** The customer is told that it was paid, and it was not. */
  | 'confirmed-with-no-money'
  /** Cancelled, and nobody gives the money back. */
  | 'money-kept'
  /** It says that the money went back, and the provider never heard of it. */
  | 'refund-not-asked';

export interface Mismatch {
  code: MismatchCode;
  /** What of the row it is about: `total`, `discount`, `price`, `state`… */
  of: string;
  shown: Shown;
  expected: Shown;
}

export interface OrderRow {
  id: RowId;
  /** What the code answered, by name. Something that is not a value comes out as text: `NaN`. */
  facts: Record<string, Shown>;
  /** The lines of a document. */
  lines: string[];
  emails: Email[];
  mismatches: Mismatch[];
  /**
   * It gave nothing to show. `missing`: the entry point is not there any more. `other-shape`: it
   * answered something else than what the Wiki lists.
   */
  error?: { kind: 'threw' | 'missing' | 'other-shape'; message: string; at?: Place };
}

export interface OrderView {
  id: string;
  /** The moment it is looked at. */
  now: string;
  /** How it is paid, and what the provider answers, in its own word. */
  payment?: Payment;
  /** The moment that Sales asks about. */
  moment?: string;
  /** What was asked for. */
  shipping: string;
  gift: boolean;
  customer: { name: string; kind: string };
  rows: OrderRow[];
}

const ENTRY = 'src/orders-api.ts';

const PANEL = 'src/sales/price-at.ts';

/** What the word of a provider means for the money. */
const MONEY: Record<string, Money> = {
  approved: 'captured',
  declined: 'refused',
  in_review: 'may-still-come',
  CREDITED: 'captured',
  EXPIRED: 'refused',
  PENDING: 'may-still-come',
};
type Money = 'captured' | 'refused' | 'may-still-come';

export function viewOrders(
  bench: Bench,
  act: ActId,
  files: Project,
  ids: readonly string[],
  /** Purchases made in the notebook: they are shown too. */
  placed: readonly AnyOrder[] = [],
): OrderView[] {
  const texts = Object.values(files).join('\n');
  return [...ids, ...placed.map(sampleId)].flatMap((id) => {
    const sample = sampleOf(id, placed);
    if (!sample) throw new Error(`There is no order called ${id}`);
    const { needs, moment } = sample;
    if (needs && !new RegExp(`\\b${needs}\\b`).test(texts)) return [];
    if (moment && files[PANEL] === undefined) return [];
    bench.at(`orders > ${id}`);
    return [viewOrder(bench, act, files, id, sample)];
  });
}

interface Answer extends Partial<Pick<OrderRow, 'lines' | 'emails' | 'mismatches'>> {
  facts: Record<string, unknown>;
}

function viewOrder(
  bench: Bench,
  act: ActId,
  files: Project,
  id: string,
  sample: Sample,
): OrderView {
  const { now = DAY_OF[act], payment, cancelled } = sample;
  const refunds: string[] = [];
  const network: Env['network'] = (url) => {
    if (url === 'https://cards.example/charges') return { status: payment?.answer ?? 'approved' };
    if (url === 'https://qr.example/payments') return { state: payment?.answer ?? 'CREDITED' };
    refunds.push(url);
    return url === 'https://cards.example/refunds' ? { status: 'refunded' } : { error: '404' };
  };
  const rows: OrderRow[] = [];
  const base = baseOf(act);
  const money = MONEY[payment?.answer ?? ''] ?? 'captured';

  /** Asks one entry point. What the base never had is not a problem: it is not there yet. */
  const ask = (
    id: RowId,
    name: string,
    args: unknown[],
    read: (answer: never) => Answer,
    module = ENTRY,
  ) => {
    const row: OrderRow = { id, facts: {}, lines: [], emails: [], mismatches: [] };
    let answer: unknown;
    try {
      const lumen: LoadedModule = bench.load(files, module, surroundings({ now, network }));
      const entry = lumen[name];
      if (typeof entry !== 'function') {
        if (base[module]?.includes(`function ${name}(`)) {
          rows.push({ ...row, error: { kind: 'missing', message: name } });
        }
        return undefined;
      }
      answer = entry(...(args as never[]));
    } catch (error) {
      const { name: kind, message, at } = bench.explain(error, files);
      const text = kind === 'Error' ? message : `${kind}: ${message}`;
      rows.push({ ...row, error: { kind: 'threw', message: text, ...(at ? { at } : {}) } });
      return undefined;
    }
    try {
      const { facts, ...rest } = read(answer as never);
      rows.push({ ...row, ...rest, facts: plain(facts) });
      return answer;
    } catch {
      rows.push({ ...row, error: { kind: 'other-shape', message: name } });
      return undefined;
    }
  };

  if (sample.moment && sample.cart) {
    const args = [sample.cart, new Date(sample.moment)];
    ask('sales-price', 'priceAt', args, (price: number) => ({ facts: { price } }), PANEL);
  }

  // An order with no date of its own is of this morning.
  let placed = sample.order && {
    ...sample.order,
    placedAt: sample.order.placedAt === order().placedAt ? now : sample.order.placedAt,
  };
  if (sample.cart && !sample.moment) {
    const asked = sample.cart;
    // First, because the charge is what says if the cart is right.
    // In Act 1 the number and the day come from the outside.
    const [number, ...today] = act === 'act1' ? [NEXT_ORDER, now.slice(0, 10)] : [order().id];
    const charged = ask('charge', 'placeOrder', [number, asked, ...today], (answer: Order) => ({
      facts: { discount: answer.discount, total: answer.total },
    })) as Order | undefined;
    ask('cart', 'viewCart', [asked], (answer: Order & { subtotal: number; shipping: unknown }) => {
      const { subtotal, discount, total, shipping } = answer;
      const { shippingLabel } = answer as unknown as { shippingLabel?: string };
      return {
        facts: {
          subtotal,
          discount,
          ...(shippingLabel === undefined ? {} : { shipping, shippingLabel }),
          total,
        },
        mismatches: [
          ...(charged
            ? [
                ...unlike('not-what-is-charged', 'discount', discount, charged.discount),
                ...unlike('not-what-is-charged', 'total', total, charged.total),
              ]
            : []),
          ...(shippingLabel === undefined
            ? []
            : arrival(asked.shipping ?? 'home', 'label', shippingLabel)),
        ],
      };
    });
    ask('reminder', 'remindCart', [asked], (email: Email) => {
      const price = amountIn(email.body);
      const products = charged && charged.total - (charged.shippingPrice ?? 0);
      return {
        facts: { price },
        emails: [email],
        mismatches:
          products === undefined ? [] : unlike('not-what-is-charged', 'price', price, products),
      };
    });
    // Its emails and documents are the ones of what was charged, and not of what should have been.
    if (charged) placed = charged;
  }

  if (placed) {
    const paid = { shipping: 'home', ...placed };
    ask('confirmation', 'confirmationFor', [paid], (email: Email) => ({
      facts: { total: paid.total },
      emails: [email],
    }));
    if (payment) {
      ask('payment', 'pay', [paid, payment.method], (answer: Paid) => ({
        facts: {
          payment: answer.payment,
          ...(answer.state === undefined ? {} : { state: answer.state }),
        },
        mismatches: moneyProblems(money, answer),
      }));
      ask('emails', 'pay', [paid, payment.method], ({ emails }: Paid) => {
        const bodies = emails.map(({ body }) => body).join('\n');
        const confirms = emails.some(({ subject }) => /confirmamos/i.test(subject));
        return {
          facts: { sent: emails.length },
          emails,
          mismatches: [
            ...(confirms && money !== 'captured'
              ? unlike('confirmed-with-no-money', 'sent', emails.length, 0)
              : []),
            // Until Act 3 the email says nothing about how it arrives.
            ...(confirms && /domicilio|correo|local|24 horas|express/i.test(bodies)
              ? arrival(paid.shipping, 'text', bodies)
              : []),
          ],
        };
      });
    }
    if (sample.retries && payment) {
      ask('retry', 'retryPay', [paid, payment.method], (answer: Paid) => ({
        facts: { payment: answer.payment, state: answer.state },
        emails: answer.emails,
        // A rejection does not cancel the order here: the customer can try again.
        mismatches: moneyProblems(money, answer, 'waiting'),
      }));
    }
    if (cancelled) {
      ask('cancellation', 'cancel', [paid, cancelled], (answer: Cancelled) => {
        const { state, refunded, forAdministration } = answer;
        const nobody = refunded === 0 && forAdministration.length === 0;
        return {
          facts: { state, refunded },
          lines: forAdministration,
          mismatches: [
            ...(nobody ? unlike('money-kept', 'refunded', refunded, paid.total) : []),
            ...(refunded > 0 && !refunds.includes('https://cards.example/refunds')
              ? unlike('refund-not-asked', 'refunded', refunded, 0)
              : []),
          ],
        };
      });
    }
    ask('invoice', 'invoiceFor', [paid], (lines: string[]) => {
      const amount = (text: RegExp) => {
        const found = lines.find((text_) => text.test(text_));
        return found === undefined ? undefined : amountIn(found);
      };
      const [total, discount] = [amount(/^total/i), amount(/descuento/i)];
      return {
        facts: { total: total ?? null, ...(discount === undefined ? {} : { discount }) },
        lines,
        mismatches: [
          ...unlike('not-what-was-charged', 'total', total ?? null, paid.total),
          // A discount of zero may be written as it is, or left out.
          ...(discount === undefined
            ? []
            : unlike('not-what-was-charged', 'discount', discount, paid.discount)),
        ],
      };
    });
    ask('packing-slip', 'packingSlipFor', [paid], (lines: string[]) => {
      const label = lines.find((text) => /^entrega/i.test(text));
      const priced = lines.find((text) => text.includes('$'));
      return {
        facts: { label: label ?? null },
        lines,
        mismatches: [
          ...(label === undefined ? [] : arrival(paid.shipping, 'label', label)),
          ...(paid.gift && priced ? unlike('gift-shows-price', 'price', priced, null) : []),
        ],
      };
    });
    ask('delivery-time', 'deliveryTimeFor', [paid.shipping], (time: string) => ({
      facts: { time },
      mismatches: unlike('not-how-it-arrives', 'time', time, known(paid.shipping)?.time ?? time),
    }));
  }

  const { customer, shipping = 'home', gift = false } = sample.cart ?? sample.order ?? cart();
  return {
    id,
    now,
    ...(payment ? { payment } : {}),
    ...(sample.moment ? { moment: sample.moment } : {}),
    shipping,
    gift,
    customer: { name: customer.name, kind: customer.kind ?? 'person' },
    rows: rows.sort((a, b) => ROWS.indexOf(a.id) - ROWS.indexOf(b.id)),
  };
}

interface Paid {
  payment: string;
  state?: string;
  emails: Email[];
}

interface Cancelled {
  state: string;
  refunded: number;
  forAdministration: string[];
}

const known = (shipping: string) => SHIPPING.find(({ kind }) => kind === shipping);

/** A text about the delivery against the shipping type that was chosen. */
function arrival(shipping: string, of: 'label' | 'text', text: string): Mismatch[] {
  const right = known(shipping);
  if (!right) return [];
  const fits =
    of === 'label'
      ? String(text).includes(right.label)
      : right.email.test(text) && !right.never.test(text);
  return fits
    ? []
    : [{ code: 'not-how-it-arrives', of, shown: value(text), expected: right.label }];
}

function moneyProblems(money: Money, { payment, state }: Paid, refused = 'cancelled'): Mismatch[] {
  const right = { captured: 'paid', refused: 'rejected', 'may-still-come': 'pending' }[money];
  const next = { captured: 'preparing', refused, 'may-still-come': 'waiting' }[money];
  const code = {
    captured: 'money-ignored',
    refused: 'no-money',
    'may-still-come': payment === 'paid' || state === 'preparing' ? 'no-money' : 'money-may-come',
  }[money] as MismatchCode;
  // The name of the third answer is free: what matters is that it is neither of the other two.
  const named = money === 'may-still-come' && payment !== 'paid' && payment !== 'rejected';
  return [
    ...(named ? [] : unlike(code, 'payment', payment, right)),
    ...(state === undefined ? [] : unlike(code, 'state', state, next)),
  ];
}

function unlike(code: MismatchCode, of: string, shown: unknown, expected: unknown): Mismatch[] {
  return Object.is(shown, expected)
    ? []
    : [{ code, of, shown: value(shown), expected: value(expected) }];
}

/** What a page can show, and JSON can carry. */
function value(answer: unknown): Shown {
  if (answer === null || typeof answer === 'string') return answer;
  return typeof answer === 'number' && Number.isFinite(answer) ? answer : String(answer);
}

const plain = (facts: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(facts).map(([name, fact]) => [name, value(fact)]));
