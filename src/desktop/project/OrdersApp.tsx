import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { lineDiff, splitLines } from '../../simulators/typescript/runtime/line-diff';
import { count, nameOf } from './text';
import type { Place } from './types';
import './project.css';

export type OrderCardKind =
  'cart' | 'charge' | 'invoice' | 'label' | 'email' | 'delivery' | 'payment';

/** What the player's code said about one thing the customer pays or receives. */
export interface OrderCard {
  id: string;
  kind: OrderCardKind;
  /** Instead of the usual name of its kind: "Mail de carrito abandonado". */
  title?: string;
  /** What matters most, large: "$ 45.000", "3 a 5 días". */
  figure?: string;
  /** A line on what the figure is. */
  caption?: string;
  rows?: readonly { label: string; value: string }[];
  /** The text the customer reads, with its line breaks. */
  text?: string;
  /** What it said before the last save, if it changed. */
  before?: { figure?: string; text?: string };
  /** What is wrong with it: a few words, and the value in the card they are about. */
  marks?: readonly { text: string; value?: string }[];
  /** The code failed: there is nothing else to show. */
  error?: {
    title?: string;
    message: string;
    at?: Place;
    /** It is not the player's mistake: it was left for them to write. */
    pending?: boolean;
  };
}

/** Two cards that should say the same and do not. */
export interface OrderMismatch {
  /** Card id and what it says, exactly as written in the card: it is marked there. */
  left: { card: string; value: string };
  right: { card: string; value: string };
  /** Which data disagrees: "El total". */
  about?: string;
}

export interface SampleOrder {
  id: string;
  title: string;
  /** What makes it different from the others: "VERANO20 · sin tope". */
  detail: string;
  cards: readonly OrderCard[];
  mismatches?: readonly OrderMismatch[];
}

export interface OrdersAppProps {
  orders: readonly SampleOrder[];
  selected: string;
  onSelect: (order: string) => void;
  /** Opens the place of an error in the editor. */
  onOpenPlace?: (place: Place) => void;
  /**
   * The code changed since these results, they are being made again, it does not compile, or the
   * last one never ended and these are from before.
   */
  notice?: 'unsaved' | 'running' | 'errors' | 'endless';
  /** What was asked works, and these are its orders. `onNext` brings the ones of what comes next. */
  solved?: { onNext?: (() => void) | undefined };
}

const TITLES: Record<OrderCardKind, string> = {
  cart: 'Carrito',
  charge: 'Cobro',
  invoice: 'Factura',
  label: 'Etiqueta del paquete',
  email: 'Mail',
  delivery: 'Tiempo de entrega',
  payment: 'Pago',
};

const NOTICES = {
  unsaved: 'Es lo que daba tu código la última vez que guardaste.',
  running: 'Probando tu código…',
  endless: 'Tu código no terminaba: esto es lo que daba antes.',
  errors: 'Tu código no compila: lo que ves acá puede no ser lo que vería el cliente.',
};

/** What each sample order looks like to the customer, made by the player's code. */
export function OrdersApp({
  orders,
  selected,
  onSelect,
  onOpenPlace,
  notice,
  solved,
}: OrdersAppProps) {
  const order = orders.find(({ id }) => id === selected) ?? orders[0];

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    const next = step && order && orders[orders.indexOf(order) + step];
    if (!next) return;
    e.preventDefault();
    onSelect(next.id);
    e.currentTarget.querySelectorAll('button')[orders.indexOf(next)]?.focus();
  };

  return (
    <div className="orders">
      {solved && (
        <div className="orders__solved" role="status">
          <span>
            <strong>✓ Pasa lo que se revisa acá.</strong> Así sale ahora con tu código.
          </span>
          {solved.onNext && (
            <button type="button" onClick={solved.onNext}>
              Ver los pedidos de lo que sigue
            </button>
          )}
        </div>
      )}
      <div className="orders__body">
        {orders.length > 1 && (
          <nav className="orders__list" aria-label="Pedidos de prueba">
            <h2>Pedidos de prueba</h2>
            <ul onKeyDown={onKeyDown}>
              {orders.map((item) => {
                const health = healthOf(item, solved !== undefined);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={item === order}
                      onClick={() => onSelect(item.id)}
                    >
                      <strong>{item.title}</strong>
                      <span className="orders__detail">{item.detail}</span>
                      {health && (
                        <span className={`orders__health orders__health--${health.kind}`}>
                          {health.text}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        {order && (
          <main className="orders__order" aria-label={order.title} key={order.id}>
            <header>
              <h2>{order.title}</h2>
              <span>{order.detail}</span>
            </header>
            {notice && (
              <p className="orders__notice" role="status">
                {NOTICES[notice]}
              </p>
            )}
            {order.mismatches?.map((mismatch, i) => (
              <Mismatch key={i} mismatch={mismatch} cards={order.cards} />
            ))}
            <div className="orders__cards">
              {order.cards.map((card) => (
                <Card
                  key={card.id}
                  card={card}
                  wrong={[
                    ...(order.mismatches ?? [])
                      .flatMap(({ left, right }) => [left, right])
                      .filter((side) => side.card === card.id)
                      .map((side) => ({ text: 'No coincide', value: side.value })),
                    ...(card.marks ?? []),
                  ]}
                  {...(onOpenPlace ? { onOpenPlace } : {})}
                />
              ))}
            </div>
          </main>
        )}
      </div>
    </div>
  );
}

const titleOf = (card: OrderCard) => card.title ?? TITLES[card.kind];

/**
 * What is known of an order, for the list. That nothing in it is marked does not make it right (a
 * price can be wrong in every card), so then it only says what it costs, or how it ended.
 */
function healthOf({ cards, mismatches = [] }: SampleOrder, solved: boolean) {
  const errors = cards.flatMap(({ error }) => error ?? []);
  if (errors.length > 0 && errors.every(({ pending }) => pending))
    return { kind: 'changed', text: 'Falta escribir' };
  if (errors.length > 0) return { kind: 'broken', text: 'Tu código se cortó' };
  const wrong = mismatches.length + cards.filter((card) => card.marks?.length).length;
  if (wrong > 0) return { kind: 'broken', text: count(wrong, 'diferencia', 'diferencias') };
  const changed = cards.filter((card) => card.before).length;
  // The delivery time says nothing about how an order is.
  const figure = cards.find(
    (card) => card.figure !== undefined && card.kind !== 'delivery',
  )?.figure;
  if (solved && figure !== undefined) return { kind: 'right', text: figure };
  if (changed > 0) return { kind: 'changed', text: count(changed, 'cambio', 'cambios') };
  return figure === undefined ? null : { kind: 'plain', text: figure };
}

function Mismatch({ mismatch, cards }: { mismatch: OrderMismatch; cards: readonly OrderCard[] }) {
  const { left, right, about } = mismatch;
  const name = (id: string) => {
    const card = cards.find((one) => one.id === id);
    return card ? titleOf(card) : id;
  };
  return (
    <section className="orders__mismatch" aria-label="No coinciden">
      <p>{about ? `${about} no coincide` : 'No coinciden'}</p>
      <div>
        <span>
          {name(left.card)}
          <strong>{left.value}</strong>
        </span>
        <b aria-hidden="true">≠</b>
        <span>
          {name(right.card)}
          <strong>{right.value}</strong>
        </span>
      </div>
    </section>
  );
}

function Card({
  card,
  wrong,
  onOpenPlace,
}: {
  card: OrderCard;
  wrong: readonly { text: string; value?: string }[];
  onOpenPlace?: (place: Place) => void;
}) {
  const [seeBefore, setSeeBefore] = useState(false);
  const { error, before, figure, text } = card;
  const state = error
    ? error.pending
      ? 'pending'
      : 'broken'
    : wrong.length > 0
      ? 'different'
      : before
        ? 'changed'
        : 'right';
  const values = wrong.flatMap(({ value }) => value ?? []);
  const at = error?.at;
  const title = titleOf(card);
  return (
    <article
      className={`order-card order-card--${state} order-card--${card.kind}`}
      aria-label={title}
    >
      <header>
        <CardIcon kind={card.kind} />
        <h3>{title}</h3>
        {state === 'different' &&
          [...new Set(wrong.map(({ text }) => text))].map((text) => (
            <span key={text} className="order-card__tag order-card__tag--different">
              {text}
            </span>
          ))}
        {state === 'broken' && (
          <span className="order-card__tag order-card__tag--different">Error</span>
        )}
        {state === 'pending' && (
          <span className="order-card__tag order-card__tag--changed">Falta escribir</span>
        )}
        {before && !error && (
          <span className="order-card__tag order-card__tag--changed">Cambió</span>
        )}
      </header>
      {error ? (
        <div className="order-card__error">
          <strong>{error.title ?? 'Tu código se cortó acá'}</strong>
          {error.pending ? <p>{error.message}</p> : <code>{error.message}</code>}
          {at && onOpenPlace && (
            <button type="button" onClick={() => onOpenPlace(at)}>
              Ir a {nameOf(at.file)}:{at.line}
            </button>
          )}
        </div>
      ) : (
        <>
          {figure !== undefined && (
            <p className="order-card__figure">
              <Marked text={figure} values={values} />
              {before?.figure !== undefined && before.figure !== figure && (
                <span className="order-card__before">
                  antes <s>{before.figure}</s>
                </span>
              )}
            </p>
          )}
          {card.caption && <p className="order-card__caption">{card.caption}</p>}
          {card.rows && (
            <dl>
              {card.rows.map((row) => (
                <div key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>
                    <Marked text={row.value} values={values} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {text !== undefined && (
            <div className="order-card__text">
              {seeBefore && before?.text !== undefined
                ? textDiff(before.text, text)
                : splitLines(text).map((line, i) => (
                    <p key={i}>
                      <Marked text={line} values={values} />
                    </p>
                  ))}
            </div>
          )}
          {before?.text !== undefined && before.text !== text && (
            <button
              type="button"
              className="order-card__toggle"
              aria-pressed={seeBefore}
              onClick={() => setSeeBefore(!seeBefore)}
            >
              Ver qué cambió
            </button>
          )}
        </>
      )}
    </article>
  );
}

function textDiff(before: string, after: string): ReactNode {
  return lineDiff(splitLines(before), splitLines(after)).map((op, i) =>
    op.kind === 'same' ? (
      <p key={i}>{op.text}</p>
    ) : op.kind === 'added' ? (
      <p key={i}>
        <ins>{op.text}</ins>
      </p>
    ) : (
      <p key={i}>
        <del>{op.text}</del>
      </p>
    ),
  );
}

/** The text with the values that disagree marked, wherever they are. */
function Marked({ text, values }: { text: string; values: readonly string[] }) {
  const value = values.find((one) => one !== '' && indexOfValue(text, one) >= 0);
  if (value === undefined) return text;
  const at = indexOfValue(text, value);
  return (
    <>
      {text.slice(0, at)}
      <mark>{value}</mark>
      <Marked text={text.slice(at + value.length)} values={values} />
    </>
  );
}

/** Where a value is, but not as a piece of a longer number: "$ 4.000" is not in "$ 4.000.000". */
function indexOfValue(text: string, value: string): number {
  for (let at = text.indexOf(value); at >= 0; at = text.indexOf(value, at + 1)) {
    const cutsNumber =
      (/^\d/.test(value) && /\d[.,]?$/.test(text.slice(0, at))) ||
      (/\d$/.test(value) && /^[.,]?\d/.test(text.slice(at + value.length)));
    if (!cutsNumber) return at;
  }
  return -1;
}

const ICONS: Record<OrderCardKind, string> = {
  cart: 'M2 3h2l2 8h7l2-6H5M7 14h.01M12 14h.01',
  charge: 'M2 4h13v9H2zM2 7h13',
  invoice: 'M4 2h9v13l-2-1.5L8.5 15 6 13.5 4 15zM6.5 6h4M6.5 9h4',
  label: 'M2 5l6.5-3L15 5v7l-6.5 3L2 12zM2 5l6.5 3L15 5M8.5 8v7',
  email: 'M2 4h13v9H2zM2 4.5l6.5 5 6.5-5',
  delivery: 'M8.5 15a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM8.5 5v4l2.5 1.5',
  payment: 'M8.5 2v13M12 5H7a2 2 0 0 0 0 4h3a2 2 0 0 1 0 4H5',
};

function CardIcon({ kind }: { kind: OrderCardKind }) {
  return (
    <svg className="project-icon" width="17" height="17" viewBox="0 0 17 17" aria-hidden="true">
      <path d={ICONS[kind]} />
    </svg>
  );
}
