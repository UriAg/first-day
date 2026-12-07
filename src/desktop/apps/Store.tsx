import { useState } from 'react';

export interface Product {
  id: number;
  name: string;
  price: number;
}

/** What the last load of the store got from the server. */
export type StorePage =
  { status: 'down' } | { status: 'error' } | { status: 'ok'; products: Product[] };

/**
 * What a product page got: the product (with recos's picks from Act 7), the store's product error
 * (the API answered with an error), or nothing (the site did not answer).
 */
export type ProductResult =
  { status: 'ok'; recommendations?: number[] } | { status: 'error' } | null;

/** What a purchase got: the HTTP status (and order number), or nothing if the site did not answer. */
export type CheckoutResult =
  | {
      status: number;
      order?: number;
      /** The answer took this long on the server (a query that waited until the API's timeout). */
      waitMs?: number;
    }
  | undefined;

interface StoreProps {
  page: StorePage | undefined;
  /** Opens a product: a request to the API through the store. */
  openProduct: (id: number) => ProductResult;
  /** Buys a product: `POST /api/checkout` through the store. */
  buy: () => CheckoutResult;
  /** The staging copy (staging-01, Act 6 on): the same store with a ribbon. */
  staging?: boolean;
}

type Purchase =
  | { state: 'idle' }
  | { state: 'processing' }
  | { state: 'paid'; order: number }
  | { state: 'failed'; status: number }
  | { state: 'unreachable' };

/** How long «Procesando…» shows: the request itself is instant in the simulator. */
const PROCESSING_MS = 700;

const money = (cents: number) =>
  `$ ${(cents / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 })}`;

/**
 * Lumen's store as the Browser shows it. The desktop makes the requests to the simulated server
 * when the page loads (`/` and `/api/products`), so the user then sees them in the logs.
 */
export function Store({ page, openProduct, buy, staging = false }: StoreProps) {
  const [selected, setSelected] = useState<Product | null>(null);
  const [detail, setDetail] = useState<ProductResult>(null);
  const [purchase, setPurchase] = useState<Purchase>({ state: 'idle' });

  const show = (product: Product | null, result: ProductResult = null) => {
    setSelected(product);
    setDetail(result);
    setPurchase({ state: 'idle' });
  };

  const onBuy = () => {
    setPurchase({ state: 'processing' });
    setTimeout(() => {
      const result = buy();
      const settle = () => {
        if (!result) setPurchase({ state: 'unreachable' });
        else if (result.status === 201 && result.order !== undefined) {
          setPurchase({ state: 'paid', order: result.order });
        } else setPurchase({ state: 'failed', status: result.status });
      };
      // A slow answer keeps «Procesando…» as long as the server took.
      if (result?.waitMs) setTimeout(settle, result.waitMs);
      else settle();
    }, PROCESSING_MS);
  };

  if (page?.status === 'down') {
    return (
      <div className="browser__offline">
        <h2>No se puede acceder a este sitio</h2>
        <p>{staging ? 'staging.lumen.example' : 'lumen.example'} rechazó la conexión.</p>
        <code>ERR_CONNECTION_REFUSED</code>
      </div>
    );
  }
  const products = page?.status === 'ok' ? page.products : [];

  return (
    <div className="store">
      {staging && (
        <div className="store__ribbon" aria-label="Entorno de pruebas">
          STAGING · entorno de pruebas
        </div>
      )}
      <header className="store__bar">
        <strong className="store__logo">lumen</strong>
        <nav aria-label="Secciones de la tienda">
          <span>Novedades</span>
          <span>Hogar</span>
          <span>Tecnología</span>
        </nav>
        <span className="store__cart" aria-label="Carrito vacío">
          Carrito (0)
        </span>
      </header>
      {page?.status === 'error' && (
        <p className="store__error" role="alert">
          No pudimos cargar los productos. Probá de nuevo en unos minutos.
        </p>
      )}
      {selected && purchase.state === 'paid' ? (
        <section className="store__confirmed" aria-label="Compra confirmada" role="status">
          <h2>¡Listo! Tu compra está confirmada. Pedido #{purchase.order}.</h2>
          <button type="button" className="store__buy" onClick={() => show(null)}>
            Seguir comprando
          </button>
        </section>
      ) : selected && detail?.status === 'error' ? (
        <section className="store__detail" aria-label={selected.name}>
          <button type="button" className="store__back" onClick={() => show(null)}>
            ← Volver
          </button>
          <p className="store__error" role="alert">
            No pudimos cargar este producto. Probá de nuevo en unos minutos.
          </p>
        </section>
      ) : selected ? (
        <section className="store__detail" aria-label={selected.name}>
          <button type="button" className="store__back" onClick={() => show(null)}>
            ← Volver
          </button>
          <h2>{selected.name}</h2>
          <p className="store__price">{money(selected.price)}</p>
          <p>Envío gratis a todo el país. Llega en 3 a 5 días hábiles.</p>
          <button
            type="button"
            className="store__buy"
            disabled={purchase.state === 'processing'}
            onClick={onBuy}
          >
            {purchase.state === 'processing' ? 'Procesando…' : 'Comprar'}
          </button>
          {purchase.state === 'failed' && purchase.status === 500 && (
            <div className="store__error" role="alert">
              No pudimos procesar tu pago. Probá de nuevo en unos minutos.
              <small>Error 500</small>
            </div>
          )}
          {(purchase.state === 'unreachable' ||
            (purchase.state === 'failed' && purchase.status !== 500)) && (
            <p className="store__error" role="alert">
              No pudimos cargar los productos. Probá de nuevo en unos minutos.
            </p>
          )}
          {detail?.status === 'ok' && detail.recommendations && (
            <aside className="store__recos" aria-label="También te puede gustar">
              <h3>También te puede gustar</h3>
              <ul>
                {detail.recommendations.map((id) => {
                  const product = products.find((p) => p.id === id);
                  return (
                    <li key={id}>
                      <span className="store__image" aria-hidden="true">
                        {(product?.name ?? '?').charAt(0)}
                      </span>
                      <span>{product?.name ?? `Producto ${id}`}</span>
                    </li>
                  );
                })}
              </ul>
            </aside>
          )}
        </section>
      ) : (
        <ul className="store__grid" aria-label="Productos">
          {products.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  const result = openProduct(p.id);
                  show(result ? p : null, result);
                }}
              >
                <span className="store__image" aria-hidden="true">
                  {p.name.charAt(0)}
                </span>
                <strong>{p.name}</strong>
                <span>{money(p.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
