/**
 * The store in the Browser: production, or the one that runs in the notebook. A thin bar of the
 * team's says which one it is, and goes to the same page of the other.
 */
import type { ReactNode } from 'react';
import {
  emailPath,
  invoicePath,
  INVOICES_PATH,
  type ShopError,
  type ShopView,
  type StorePage,
} from '../../chapters/solid';
import { inline } from '../apps/markdownText';
import { InvoiceList, ShopHome, ShopPage, Store } from './ShopPage';

export type StoreEnv = 'production' | 'local';

export interface StoreSiteProps {
  env: StoreEnv;
  path: string;
  /** The ones of this act, with the ones that only the notebook has. */
  pages: readonly StorePage[];
  /** What the code gives for the page in view. Null while it is not known. */
  view: ShopView | { error: ShopError } | null;
  /** The judge could not come, or the code never ended. */
  trouble?: 'failed' | 'stuck' | undefined;
  /** The notebook is trying what was just saved. */
  refreshing?: boolean;
  onGo: (env: StoreEnv, path: string) => void;
  onRetry?: () => void;
  /** Opens a place of the code: from the error of the notebook. */
  onOpenPlace?: (place: { file: string; line: number; column: number }) => void;
  /** The last code that was saved does not compile: this is the version before. */
  isBehind?: boolean;
  /** Buys the cart of that sample: the page of its order, or null if the code broke. */
  onBuy?: ((sample: string) => string | null) | undefined;
}

const offered = (env: StoreEnv) => (page: StorePage) => env === 'local' || page.only !== 'local';

export function StoreSite(props: StoreSiteProps) {
  const { env, path, pages, refreshing = false, isBehind = false, onGo } = props;
  const here = pages.filter(
    (one) => offered(env)(one) && (one.isUnlisted !== true || one.path === path),
  );
  const other: StoreEnv = env === 'local' ? 'production' : 'local';
  const page = pages.find((one) => one.path === path);
  const isThere = !page || offered(other)(page);
  return (
    <div className={`site site--${env}`}>
      <div className="site__bar" role="region" aria-label="Barra del equipo">
        <strong>
          <i aria-hidden="true" />
          {env === 'local' ? 'LOCAL' : 'PRODUCCIÓN'}
        </strong>
        <span className="site__what">{env === 'local' ? 'tu código' : 'lo publicado'}</span>
        <select
          aria-label="Ir a otra página"
          value={here.some((one) => one.path === path) ? path : ''}
          onChange={(e) => onGo(env, e.target.value)}
        >
          <option value="">Inicio de la tienda</option>
          {here.map((one) => (
            <option key={one.path} value={one.path}>
              {one.label}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => onGo(other, isThere ? path : '')}>
          {env === 'local' ? 'Ver en producción' : 'Ver en local'}
        </button>
      </div>
      {refreshing && <div className="site__loading" aria-hidden="true" />}
      {isBehind && (
        <p className="site__behind" role="status">
          Tu código no compila: esto es lo último que andaba.
        </p>
      )}
      <div className="site__page">
        <Page {...props} page={page && offered(env)(page) ? page : undefined} />
      </div>
    </div>
  );
}

function Page({
  env,
  path,
  pages,
  page,
  view,
  trouble,
  onGo,
  onRetry,
  onOpenPlace,
  onBuy,
}: StoreSiteProps & { page: StorePage | undefined }): ReactNode {
  const onHome = () => onGo(env, '');
  if (path === '') return <ShopHome />;
  if (!page) {
    return (
      <Store onHome={onHome}>
        <div className="shop-none">
          <h1>No encontramos esta página</h1>
          <p>Puede que el link esté mal escrito.</p>
          <button type="button" className="shop__buy" onClick={onHome}>
            Ir al inicio
          </button>
        </div>
      </Store>
    );
  }
  if (trouble === 'failed') {
    return (
      <div className="browser__offline" role="alert">
        <h2>La página no terminó de cargar</h2>
        <p>
          El simulador no pudo traer el compilador, y sin él no puede correr el código de la tienda.
        </p>
        <button type="button" className="site__retry" onClick={onRetry}>
          Reintentar
        </button>
      </div>
    );
  }
  if (trouble === 'stuck') {
    return (
      <div className="browser__offline browser__error" role="alert">
        <h2>localhost no respondió</h2>
        <p>
          La API recibió el pedido y no terminó nunca. Fijate si en lo último que guardaste hay un
          bucle que no corta.
        </p>
        <code>ERR_EMPTY_RESPONSE</code>
      </div>
    );
  }
  if (!view) return <Skeleton />;
  if ('error' in view) {
    return env === 'local' ? (
      <DevError error={view.error} path={path} onOpenPlace={onOpenPlace} />
    ) : (
      <Store onHome={onHome}>
        <div className="shop-none">
          <h1>Algo no salió bien</h1>
          <p>Ya estamos en eso. Probá de nuevo en unos minutos.</p>
          <small>Error 500</small>
        </div>
      </Store>
    );
  }
  const go = (to: string) => onGo(env, to);
  if (view.kind === 'invoices')
    return (
      <Admin onGo={go}>
        <InvoiceList rows={view.rows} onOpen={(order) => go(invoicePath(order))} />
      </Admin>
    );
  if (view.kind === 'sent')
    return (
      <Admin of={{ kind: 'email', order: view.order }} onGo={go}>
        <p className="admin__none">
          Ese mail salió el {view.day.split('-').reverse().join('/')}, con la compra, y no se guarda
          copia.
        </p>
      </Admin>
    );
  if (view.kind === 'invoice' || view.kind === 'email')
    return (
      <Admin
        of={view}
        note={
          view.kind === 'invoice'
            ? 'Se arma cada vez que alguien la abre.'
            : 'Vista previa: el mail de una compra como esta, con este código.'
        }
        onGo={go}
      >
        <ShopPage view={view} />
      </Admin>
    );
  const { sample = '' } = page;
  return (
    <ShopPage
      view={view}
      onHome={onHome}
      onGo={go}
      {...(view.kind === 'cart'
        ? {
            buy:
              env === 'local' && onBuy
                ? {
                    label: 'Comprar con la tarjeta de prueba',
                    hint: 'No se cobra nada: el pedido queda en tu copia de la base, hasta que cortes el entorno.',
                    // With the code broken, the page of the purchase says where.
                    onBuy: () => go(onBuy(sample) ?? `${path}/compra`),
                  }
                : null,
          }
        : {})}
      links={
        view.kind === 'order' && env === 'local'
          ? [
              { label: 'Ver el mail de compra', path: emailPath(view.number) },
              { label: 'Ver la factura', path: invoicePath(view.number) },
            ]
              .filter((link) => pages.some((one) => one.path === link.path))
              .map(({ label, path: to }) => ({ label, onGo: () => go(to) }))
          : []
      }
    />
  );
}

/** The inside of the store: only who works here gets in. */
function Admin({
  of: about,
  note,
  onGo,
  children,
}: {
  note?: string;
  /** The document in view. */
  of?: { kind: 'invoice' | 'email'; order: number };
  onGo: (path: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="admin">
      <header className="admin__bar">
        <strong>lumen</strong>
        <span>Administración</span>
        <span className="admin__who">dev</span>
      </header>
      {about && (
        <nav className="admin__nav" aria-label={`Pedido ${about.order}`}>
          <button type="button" className="admin__back" onClick={() => onGo(INVOICES_PATH)}>
            ← Facturas
          </button>
          <strong>Pedido {about.order}</strong>
          <span role="tablist" aria-label="Documentos del pedido">
            <button
              type="button"
              role="tab"
              aria-selected={about.kind === 'invoice'}
              onClick={() => onGo(invoicePath(about.order))}
            >
              Factura
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={about.kind === 'email'}
              onClick={() => onGo(emailPath(about.order))}
            >
              Mail de compra
            </button>
          </span>
          {note && <small>{note}</small>}
        </nav>
      )}
      {children}
    </div>
  );
}

function Skeleton() {
  return (
    <Store>
      <div className="shop-wait" role="status">
        <span className="visually-hidden">Cargando la página</span>
        <i />
        <div>
          <i />
          <i />
        </div>
      </div>
    </Store>
  );
}

/** What a dev server shows in the browser when the code stops halfway. */
function DevError({
  error: { kind, message, at },
  path,
  onOpenPlace,
}: {
  error: ShopError;
  path: string;
  onOpenPlace: StoreSiteProps['onOpenPlace'];
}) {
  const told = {
    threw: message,
    missing: `TypeError: api.${message} is not a function`,
    'other-shape': `TypeError: ${message} devolvió otra cosa que la que espera la web`,
  }[kind];
  return (
    <div className="dev-error" role="alert">
      <p className="dev-error__kind">500 · GET {path}</p>
      <h1>{told}</h1>
      {at && (
        <button type="button" onClick={() => onOpenPlace?.(at)}>
          api/{at.file}:{at.line}:{at.column}
        </button>
      )}
      <p>
        {inline(
          kind === 'missing'
            ? 'La web llama a esa función de `api/src/orders-api.ts`, y ya no está.'
            : 'Se cortó al armar esta página. Cuando guardes un cambio, se recarga sola.',
        )}
      </p>
      <small>Esto solo se ve en local. En producción, el cliente vería «Algo no salió bien».</small>
    </div>
  );
}

/** The browser's own page when nothing listens in that port. */
export function Refused({ host }: { host: string }) {
  return (
    <div className="browser__offline browser__error" role="alert">
      <h2>No se puede acceder a este sitio</h2>
      <p>{host.split(':')[0]} rechazó la conexión.</p>
      <code>ERR_CONNECTION_REFUSED</code>
    </div>
  );
}
