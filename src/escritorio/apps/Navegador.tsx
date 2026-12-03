import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HOME, normalizeUrl } from './url';

export interface Site {
  /** Nombre para la pestaña y los marcadores. */
  title: string;
  url: string;
  /** Color del favicon (una inicial sobre ese color). */
  color: string;
  render: () => ReactNode;
}

interface NavegadorProps {
  sites: Site[];
  /** Marcadores: urls de `sites`. */
  bookmarks: string[];
  /** Pedido de abrir una dirección desde otra app (un link del chat). `seq` distingue pedidos repetidos. */
  request?: { url: string; seq: number } | undefined;
}

/**
 * Navegador web del escritorio: pestaña, botones de historial, barra de direcciones y marcadores.
 * Solo existen los sitios de la empresa; el resto muestra un aviso honesto del simulador.
 */
export function Navegador({ sites, bookmarks, request }: NavegadorProps) {
  const [history, setHistory] = useState<string[]>([HOME]);
  const [index, setIndex] = useState(0);
  const current = history[index] ?? HOME;
  const [address, setAddress] = useState(current === HOME ? '' : current);
  const site = sites.find((s) => normalizeUrl(s.url) === current);
  // Como en un navegador real, el primer clic en la barra selecciona toda la dirección.
  const selectOnMouseUp = useRef(false);
  // Cada navegación muestra una carga breve, para que no se sienta instantáneo e irreal.
  const [loads, setLoads] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (loads === 0) return;
    const timer = setTimeout(() => setLoading(false), LOAD_MS);
    return () => clearTimeout(timer);
  }, [loads]);
  const startLoad = () => {
    setLoading(true);
    setLoads((n) => n + 1);
  };

  const go = (url: string) => {
    const next = normalizeUrl(url);
    const kept = history.slice(0, index + 1);
    if (kept.at(-1) !== next) kept.push(next);
    setHistory(kept);
    setIndex(kept.length - 1);
    setAddress(next === HOME ? '' : next);
    if (next !== HOME) startLoad();
  };
  // Un pedido nuevo navega una vez (se compara durante el render, sin efecto).
  const [handledSeq, setHandledSeq] = useState<number | undefined>(undefined);
  if (request && request.seq !== handledSeq) {
    setHandledSeq(request.seq);
    go(request.url);
  }

  const move = (delta: number) => {
    const next = index + delta;
    if (next < 0 || next >= history.length) return;
    setIndex(next);
    const url = history[next] ?? HOME;
    setAddress(url === HOME ? '' : url);
    if (url !== HOME) startLoad();
  };

  const tabTitle = current === HOME ? 'Nueva pestaña' : (site?.title ?? hostOf(current));

  return (
    <div className="navegador">
      <div className="navegador__pestanas">
        <span className="navegador__pestana">
          {loading ? (
            <span className="navegador__girando" aria-label="Cargando" />
          ) : (
            current !== HOME && (
              <Favicon title={site?.title ?? hostOf(current)} color={site?.color} />
            )
          )}
          <span>{tabTitle}</span>
        </span>
      </div>
      <div className="navegador__barra">
        <button type="button" aria-label="Atrás" disabled={index === 0} onClick={() => move(-1)}>
          <Flecha d="M10 3L5 8l5 5" />
        </button>
        <button
          type="button"
          aria-label="Adelante"
          disabled={index >= history.length - 1}
          onClick={() => move(1)}
        >
          <Flecha d="M6 3l5 5-5 5" />
        </button>
        <button type="button" aria-label="Recargar" onClick={() => go(current)}>
          <Flecha d="M13 8a5 5 0 1 1-1.5-3.5M13 3v3h-3" />
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(address);
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          {current.startsWith('https://') && address === current && (
            <span className="navegador__candado" title="La conexión es segura" aria-hidden="true">
              <svg viewBox="0 0 16 16">
                <rect x="3.5" y="7" width="9" height="7" rx="1.5" />
                <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" />
              </svg>
            </span>
          )}
          <input
            aria-label="Dirección"
            placeholder="Buscar o escribir una dirección"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onFocus={(e) => {
              e.currentTarget.select();
              selectOnMouseUp.current = true;
            }}
            onMouseUp={(e) => {
              if (selectOnMouseUp.current) e.preventDefault();
              selectOnMouseUp.current = false;
            }}
            spellCheck={false}
          />
        </form>
      </div>
      <div className="navegador__marcadores" aria-label="Marcadores">
        {bookmarks.map((url) => {
          const s = sites.find((x) => x.url === url);
          return (
            <button key={url} type="button" onClick={() => go(url)}>
              <Favicon title={s?.title ?? url} color={s?.color} />
              {s?.title ?? url}
            </button>
          );
        })}
      </div>
      <div className="navegador__pagina">
        {loading && <div className="navegador__carga" aria-hidden="true" />}
        {current === HOME ? (
          <div className="navegador__inicio">
            <h2>Accesos rápidos</h2>
            <div>
              {bookmarks.map((url) => {
                const s = sites.find((x) => x.url === url);
                return (
                  <button key={url} type="button" onClick={() => go(url)}>
                    <Favicon title={s?.title ?? url} color={s?.color} size={28} />
                    <strong>{s?.title ?? url}</strong>
                    <span>{hostOf(url)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : site ? (
          site.render()
        ) : (
          <div className="navegador__sin-acceso">
            <h2>Este sitio no existe en la simulación</h2>
            <p>
              La notebook de Lumen solo tiene acceso a los sitios de la empresa. Probá con los
              marcadores.
            </p>
            <code>{current}</code>
          </div>
        )}
      </div>
    </div>
  );
}

const LOAD_MS = 450;

function Favicon({
  title,
  color = '#7b8794',
  size = 16,
}: {
  title: string;
  color?: string | undefined;
  size?: number;
}) {
  return (
    <span
      className="navegador__favicon"
      style={{ background: color, width: size, height: size, fontSize: size * 0.6 }}
      aria-hidden="true"
    >
      {title.charAt(0).toUpperCase()}
    </span>
  );
}

function Flecha({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
