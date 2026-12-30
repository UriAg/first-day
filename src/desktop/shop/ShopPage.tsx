/**
 * The pages of Lumen's store: a cart, a purchase, an email and an invoice. They only draw what they
 * are given: the course runs the code, and a message may bring one as a picture.
 */
import type { ReactNode } from 'react';
import type { InvoiceRow, ShopLine, ShopView } from '../../chapters/solid';
import { ProductArt } from './art';
import './shop.css';

type Amount = string | number | null;

/** What the code gave may be no number: it is shown as it came. */
const money = (amount: Amount): string =>
  typeof amount === 'number'
    ? `${amount < 0 ? '-' : ''}$ ${String(Math.abs(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
    : amount === null
      ? '—'
      : amount;

export interface ShopActions {
  /** The button of a cart. Null: it is only to look at. Missing: the customer's, in a picture. */
  buy?: { label: string; hint: string; onBuy: () => void } | null;
  onHome?: (() => void) | undefined;
  onGo?: (path: string) => void;
  /** Other pages of the same purchase. */
  links?: readonly { label: string; onGo: () => void }[];
}

/** What has a page of the store. The list of invoices is `InvoiceList`. */
type Drawn = Exclude<ShopView, { kind: 'invoices' | 'sent' }>;

const CUSTOMERS = {
  label: 'Finalizar compra',
  hint: 'Pagás con tarjeta. Llega en 3 a 5 días hábiles.',
  onBuy: undefined,
};

export function ShopPage({ view, ...actions }: { view: Drawn } & ShopActions) {
  switch (view.kind) {
    case 'cart': {
      const { bought } = view;
      const { buy = CUSTOMERS } = actions;
      return (
        <Store customer={view.customer} lines={view.lines} onHome={actions.onHome}>
          <h1>Tu carrito</h1>
          {bought && (
            <p className="shop__bought">
              Este carrito ya se compró:{' '}
              <button type="button" onClick={() => actions.onGo?.(bought.path)}>
                pedido {bought.number}
              </button>
              , y se cobraron <strong>{money(bought.total)}</strong>.
            </p>
          )}
          <div className="shop__columns">
            <Lines lines={view.lines} />
            <section className="shop-card shop-sum" aria-label="Resumen">
              <h2>Resumen</h2>
              <Sum label="Productos" amount={view.subtotal} />
              <Discount coupon={view.coupon} discount={view.discount} />
              <Sum label="Envío" text="Gratis" />
              <Sum label="Total" amount={view.total} total />
              {buy && (
                <>
                  <button type="button" className="shop__buy" onClick={buy.onBuy}>
                    {buy.label}
                  </button>
                  <p className="shop__hint">{buy.hint}</p>
                </>
              )}
            </section>
          </div>
        </Store>
      );
    }
    case 'order':
      return (
        <Store customer={view.customer} lines={[]} onHome={actions.onHome}>
          <section className="shop-paid">
            <span className="shop-paid__mark" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </span>
            <h1>¡Gracias por tu compra!</h1>
            <p>
              Pedido {view.number} · {dayOf(view.day)}
            </p>
            <p className="shop-paid__amount">
              <span>Se cobró</span>
              <strong>{money(view.total)}</strong>
            </p>
          </section>
          <div className="shop__columns">
            <Lines lines={view.lines} />
            <section className="shop-card shop-sum" aria-label="Lo que pagaste">
              <h2>Lo que pagaste</h2>
              <Sum label="Productos" amount={totalOf(view.lines)} />
              <Discount coupon={view.coupon} discount={view.discount} />
              <Sum label="Envío" text="Gratis" />
              <Sum label="Total" amount={view.total} total />
              {(actions.links ?? []).map(({ label, onGo }) => (
                <button key={label} type="button" className="shop__link" onClick={onGo}>
                  {label}
                </button>
              ))}
            </section>
          </div>
        </Store>
      );
    case 'email':
      return <EmailPage {...view} />;
    case 'invoice':
      return <InvoicePage lines={view.lines} />;
  }
}

const totalOf = (lines: readonly ShopLine[]) =>
  lines.reduce((sum, { price, quantity }) => sum + price * quantity, 0);

function dayOf(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat('es-AR', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}

/** What Administration has of each purchase. It was saved that day: no code works it out again. */
export function InvoiceList({
  rows,
  onOpen,
}: {
  rows: readonly InvoiceRow[];
  onOpen: (order: number) => void;
}) {
  return (
    <main className="admin__page">
      <h1>Facturas</h1>
      <table className="admin__table">
        <thead>
          <tr>
            <th>Pedido</th>
            <th>Día</th>
            <th>Cliente</th>
            <th>Se cobró</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ number, day, customer, total }) => (
            <tr key={number} onClick={() => onOpen(number)}>
              <td>
                <button
                  type="button"
                  aria-label={`Factura del pedido ${number}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(number);
                  }}
                >
                  {number}
                </button>
              </td>
              <td>{day.split('-').reverse().join('/')}</td>
              <td>{customer}</td>
              <td>{money(total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

/** The front of the store: its bar, a page and its foot. */
export function Store({
  customer,
  lines = [],
  onHome,
  children,
}: {
  /** Who is logged in. */
  customer?: string;
  lines?: readonly ShopLine[];
  onHome?: (() => void) | undefined;
  children: ReactNode;
}) {
  const items = lines.reduce((sum, { quantity }) => sum + quantity, 0);
  return (
    <div className="shop">
      <header className="shop__bar">
        <button type="button" className="shop__logo" onClick={onHome} aria-label="lumen, al inicio">
          lumen
        </button>
        <nav aria-label="Secciones de la tienda">
          <span>Novedades</span>
          <span>Hogar</span>
          <span>Tecnología</span>
        </nav>
        {customer && <span className="shop__who">Hola, {customer}</span>}
        <span className="shop__cart">Carrito ({items})</span>
      </header>
      <main className="shop__page">{children}</main>
      <footer className="shop__foot">lumen · cosas lindas para tu casa</footer>
    </div>
  );
}

const PRODUCTS: readonly Omit<ShopLine, 'quantity'>[] = [
  { name: 'Lámpara', price: 25000 },
  { name: 'Taza', price: 5000 },
  { name: 'Silla', price: 20000 },
  { name: 'Manta', price: 30000 },
];

export function ShopHome() {
  return (
    <Store>
      <h1>Novedades</h1>
      <ul className="shop-grid" aria-label="Productos">
        {PRODUCTS.map(({ name, price }) => (
          <li key={name}>
            <ProductArt name={name} />
            <strong>{name}</strong>
            <span>{money(price)}</span>
          </li>
        ))}
      </ul>
    </Store>
  );
}

function Lines({ lines }: { lines: readonly ShopLine[] }) {
  return (
    <ul className="shop-card shop-lines" aria-label="Productos">
      {lines.map(({ name, quantity, price }) => (
        <li key={name}>
          <ProductArt name={name} />
          <span className="shop-lines__name">
            <strong>{name}</strong>
            <span>
              {quantity} × {money(price)}
            </span>
          </span>
          <b>{money(price * quantity)}</b>
        </li>
      ))}
    </ul>
  );
}

function Sum({
  label,
  amount = null,
  text,
  total = false,
}: {
  label: string;
  amount?: Amount;
  text?: string;
  total?: boolean;
}) {
  return (
    <p className={`shop-sum__row${total ? ' shop-sum__row--total' : ''}`}>
      <span>{label}</span>
      <span>{text ?? money(amount)}</span>
    </p>
  );
}

function Discount({ coupon, discount }: { coupon: string | null; discount: Amount }) {
  if (!coupon && (discount === 0 || discount === null)) return null;
  return (
    <p className="shop-sum__row shop-sum__row--discount">
      <span>Descuento {coupon && <span className="shop__coupon">{coupon}</span>}</span>
      <span>
        {typeof discount === 'number' && discount !== 0 ? `-${money(discount)}` : money(discount)}
      </span>
    </p>
  );
}

// --- Documents: the code writes their lines, and here they get their place ---

/** «2 x Lámpara: $ 50.000»: what it is, and how much. */
const PRICED = /^(.+?): (-?\$ ?-?[\d.,]+)$/;

function Written({ line }: { line: string }) {
  const [, label, amount] = PRICED.exec(line.trim()) ?? [];
  if (label === undefined) return <p className="written">{line}</p>;
  return (
    <p className={`written written--priced${/^total/i.test(label) ? ' written--total' : ''}`}>
      <span>{label}</span>
      <span>{amount}</span>
    </p>
  );
}

function EmailPage({ to, subject, body }: Extract<ShopView, { kind: 'email' }>) {
  return (
    <div className="mail">
      <header>
        <h1>{subject}</h1>
        <div className="mail__from">
          <span className="mail__face" aria-hidden="true">
            L
          </span>
          <span>
            <strong>Lumen</strong> <span>&lt;hola@lumen.example&gt;</span>
            <br />
            <span>para {to}</span>
          </span>
        </div>
      </header>
      <article>
        <p className="mail__logo">lumen</p>
        <div className="mail__body">
          {body.split('\n').map((line, i) => (
            <Written key={i} line={line} />
          ))}
        </div>
        <footer>Lumen, tienda online. Si tenés una duda, respondé este mail.</footer>
      </article>
    </div>
  );
}

function InvoicePage({ lines }: { lines: readonly string[] }) {
  const [title = 'Factura', ...rest] = lines;
  const client = rest.findIndex((line) => PRICED.test(line.trim()));
  const about = client < 0 ? rest : rest.slice(0, client);
  const priced = client < 0 ? [] : rest.slice(client);
  return (
    <div className="paper">
      <article>
        <header>
          <span className="paper__logo">lumen</span>
          <span>
            Lumen, tienda online
            <br />
            administracion@lumen.example
          </span>
        </header>
        <h1>{title}</h1>
        {about.map((line, i) => (
          <Written key={i} line={line} />
        ))}
        <div className="paper__lines">
          <p className="written written--priced paper__head">
            <span>Detalle</span>
            <span>Importe</span>
          </p>
          {priced.map((line, i) => (
            <Written key={i} line={line} />
          ))}
        </div>
      </article>
    </div>
  );
}
