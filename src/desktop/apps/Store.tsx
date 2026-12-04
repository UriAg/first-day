import { useState } from 'react';

export interface Product {
  id: number;
  name: string;
  price: number;
}

/** What the last load of the store got from the server. */
export type StorePage =
  { status: 'down' } | { status: 'error' } | { status: 'ok'; products: Product[] };

interface StoreProps {
  page: StorePage | undefined;
  /** Opens a product: a request to the API through the store. false if it failed. */
  openProduct: (id: number) => boolean;
}

const money = (cents: number) =>
  `$ ${(cents / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 })}`;

/**
 * Lumen's store as the Browser shows it. The desktop makes the requests to the simulated server
 * when the page loads (`/` and `/api/products`), so the user then sees them in the logs.
 */
export function Store({ page, openProduct }: StoreProps) {
  const [selected, setSelected] = useState<Product | null>(null);

  if (page?.status === 'down') {
    return (
      <div className="browser__offline">
        <h2>No se puede acceder a este sitio</h2>
        <p>lumen.example rechazó la conexión.</p>
        <code>ERR_CONNECTION_REFUSED</code>
      </div>
    );
  }
  const products = page?.status === 'ok' ? page.products : [];

  return (
    <div className="store">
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
      {selected ? (
        <section className="store__detail" aria-label={selected.name}>
          <button type="button" onClick={() => setSelected(null)}>
            ← Volver
          </button>
          <h2>{selected.name}</h2>
          <p className="store__price">{money(selected.price)}</p>
          <p>Envío gratis a todo el país. Llega en 3 a 5 días hábiles.</p>
        </section>
      ) : (
        <ul className="store__grid" aria-label="Productos">
          {products.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setSelected(openProduct(p.id) ? p : null)}>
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
