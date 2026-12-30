/**
 * The store in the Browser: production, or the one that runs in the notebook. A thin bar of the
 * team's says which one it is, and goes to the same page of the other.
 */
import type { ReactNode } from 'react';
import type { ShopError, ShopView, StorePage } from '../../chapters/solid';
import { inline } from '../apps/markdownText';
import { ShopHome, ShopPage, Store } from './ShopPage';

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
  /** Outside the story, when the player does something that has no place here. */
  onNotice?: (text: string) => void;
}

const offered = (env: StoreEnv) => (page: StorePage) => env === 'local' || page.only !== 'local';

export function StoreSite(props: StoreSiteProps) {
  const { env, path, pages, refreshing = false, onGo } = props;
  const here = pages.filter(offered(env));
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
        <span className="site__what">
          {env === 'local' ? 'tu código guardado' : 'lo que ven los clientes'}
        </span>
        <select
          aria-label="Ir a otra página"
          value={here.some((one) => one.path === path) ? path : ''}
          onChange={(e) => onGo(env, e.target.value)}
        >
          <option value="">Inicio</option>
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
  onNotice,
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
  const same = pages.filter((one) => one.sample === page.sample).filter(offered(env));
  const purchase = same.find(({ kind }) => kind === 'order');
  const words = { email: 'Ver el mail que te mandamos', invoice: 'Ver la factura' };
  return (
    <ShopPage
      view={view}
      onHome={onHome}
      onBuy={() =>
        purchase
          ? onGo(env, purchase.path)
          : onNotice?.(
              env === 'production'
                ? 'Es el carrito de una clienta de verdad, en producción: ahí no se prueba. Hacelo en local.'
                : 'Esta compra no está en el simulador.',
            )
      }
      links={same.flatMap(({ kind, path: to }) =>
        kind === 'email' || kind === 'invoice'
          ? [{ label: words[kind], onGo: () => onGo(env, to) }]
          : [],
      )}
    />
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
