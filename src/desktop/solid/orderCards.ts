/** What each entry point answered, as the cards of the Orders window. */
import {
  isNotWritten,
  MARKS,
  ORDER_TITLES,
  PAYMENT_WORDS,
  pesos,
  ROW_TITLES,
  type OrderRow,
  type OrderView,
  type RowId,
  type Shown,
} from '../../chapters/solid';
import { formatTime } from '../clock';
import type { OrderCard, OrderCardKind, SampleOrder } from '../project';

const KINDS: Record<RowId, OrderCardKind> = {
  cart: 'cart',
  charge: 'charge',
  reminder: 'email',
  payment: 'payment',
  retry: 'payment',
  emails: 'email',
  invoice: 'invoice',
  'packing-slip': 'label',
  'delivery-time': 'delivery',
  cancellation: 'payment',
  'sales-price': 'cart',
};

export function sampleOrders(
  orders: readonly OrderView[],
  earlier: readonly OrderView[] = [],
  { showUtc = false } = {},
): SampleOrder[] {
  return orders.map(({ id, rows, now, moment = now }) => {
    const before = earlier.find((order) => order.id === id)?.rows ?? [];
    const { title, detail } = ORDER_TITLES[id] ?? { title: id, detail: '' };
    // An order that is about an hour says it in both.
    const utc = showUtc && /\d\d:\d\d/.test(title) ? ` · ${inUtc(moment)}` : '';
    return {
      id,
      title,
      detail: detail + utc,
      cards: rows.map((row) =>
        withBefore(
          cardOf(row),
          before.find((one) => one.id === row.id),
        ),
      ),
    };
  });
}

/** «en UTC, lunes 00:00». */
function inUtc(moment: string): string {
  const date = new Date(moment);
  const day = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', weekday: 'long' }).format(date);
  return `en UTC, ${day} ${formatTime(date)}`;
}

/** A card with a text or a figure that was another one before the save. */
function withBefore(card: OrderCard, row: OrderRow | undefined): OrderCard {
  if (!row || row.error || card.error) return card;
  const { figure, text } = cardOf(row);
  const before = {
    ...(figure !== undefined && figure !== card.figure ? { figure } : {}),
    ...(text !== undefined && text !== card.text ? { text } : {}),
  };
  return Object.keys(before).length > 0 ? { ...card, before } : card;
}

const money = (shown: Shown | undefined): string | undefined =>
  shown === undefined ? undefined : typeof shown === 'number' ? pesos(shown) : String(shown);

const word = (shown: Shown | undefined): string | undefined =>
  shown === undefined ? undefined : (PAYMENT_WORDS[String(shown)] ?? String(shown));

function cardOf({ id, facts, lines, emails, mismatches, error }: OrderRow): OrderCard {
  const base = { id, kind: KINDS[id], title: ROW_TITLES[id] };
  if (error) return { ...base, error: errorOf(error) };

  const amounts: [string, Shown | undefined, string?][] = [
    ['Productos', facts['subtotal']],
    // A charge has no products of its own, but its discount is what tells it from the cart.
    ['Descuento', id === 'invoice' ? undefined : facts['discount'], '-'],
    ['Envío', facts['shipping']],
  ];
  const rows = [
    ...amounts.flatMap(([label, shown, sign = '']) => {
      const value = money(shown);
      return value === undefined ? [] : [{ label, value: `${shown === 0 ? '' : sign}${value}` }];
    }),
    ...(facts['shippingLabel'] === undefined
      ? []
      : [{ label: 'Entrega', value: String(facts['shippingLabel']) }]),
    ...(facts['state'] === undefined || id === 'cancellation'
      ? []
      : [{ label: 'El pedido queda', value: word(facts['state']) ?? '' }]),
    ...(facts['refunded'] === undefined
      ? []
      : [{ label: 'Devuelto', value: money(facts['refunded']) ?? '' }]),
  ];
  const figure = {
    cart: money(facts['total']),
    charge: money(facts['total']),
    'sales-price': money(facts['price']),
    'delivery-time': money(facts['time']),
    payment: word(facts['payment']),
    retry: word(facts['payment']),
    cancellation: word(facts['state']),
    emails: facts['sent'] === 0 ? 'Ninguno' : undefined,
    reminder: undefined,
    invoice: undefined,
    'packing-slip': undefined,
  }[id];
  const text = [
    ...emails.map(({ subject, body }) => `Asunto: ${subject}\n\n${body}`),
    ...(id === 'cancellation' && lines.length > 0 ? ['Para Administración:'] : []),
    ...(lines.length > 0 ? [lines.join('\n')] : []),
  ].join(id === 'cancellation' ? '\n' : '\n\n');
  const marks = mismatches.flatMap(({ code, of, shown }) => {
    const mark = MARKS[code];
    if (mark === null) return [];
    const value = of === 'payment' || of === 'state' ? word(shown) : money(shown);
    return [{ text: mark, ...(value ? { value } : {}) }];
  });
  return {
    ...base,
    ...(figure === undefined ? {} : { figure }),
    ...(rows.length > 0 ? { rows } : {}),
    ...(text === '' ? {} : { text }),
    ...(marks.length > 0 ? { marks } : {}),
  };
}

function errorOf({
  kind,
  message,
  at,
}: NonNullable<OrderRow['error']>): NonNullable<OrderCard['error']> {
  if (kind === 'missing') {
    return {
      title: 'Falta una función',
      message: `El resto de Lumen llama a ${message}, y en el código no está.`,
    };
  }
  if (kind === 'other-shape') {
    return {
      title: 'No es lo que dice la Wiki',
      message: `${message} devolvió otra cosa que la que espera el resto de Lumen.`,
    };
  }
  if (isNotWritten(message)) {
    return {
      title: 'Todavía no está escrita',
      message: `Cuando escribas ${message.split(' ')[0] ?? ''}, acá vas a ver qué contesta.`,
      pending: true,
      ...(at ? { at } : {}),
    };
  }
  return { message, ...(at ? { at } : {}) };
}
