import { useRef, useState, type ReactNode } from 'react';
import { HOME, normalizeUrl } from './url';

export interface Site {
  /** Nombre para la pestaña y los marcadores. */
  title: string;
  url: string;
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

  const go = (url: string) => {
    const next = normalizeUrl(url);
    const kept = history.slice(0, index + 1);
    if (kept.at(-1) !== next) kept.push(next);
    setHistory(kept);
    setIndex(kept.length - 1);
    setAddress(next === HOME ? '' : next);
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
  };

  const tabTitle = current === HOME ? 'Nueva pestaña' : (site?.title ?? hostOf(current));

  return (
    <div className="navegador">
      <div className="navegador__pestanas">
        <span className="navegador__pestana">{tabTitle}</span>
      </div>
      <div className="navegador__barra">
        <button type="button" aria-label="Atrás" disabled={index === 0} onClick={() => move(-1)}>
          ←
        </button>
        <button
          type="button"
          aria-label="Adelante"
          disabled={index >= history.length - 1}
          onClick={() => move(1)}
        >
          →
        </button>
        <button type="button" aria-label="Recargar" onClick={() => go(current)}>
          ⟳
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(address);
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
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
              {s?.title ?? url}
            </button>
          );
        })}
      </div>
      <div className="navegador__pagina">
        {current === HOME ? (
          <div className="navegador__inicio">
            <h2>Accesos rápidos</h2>
            <div>
              {bookmarks.map((url) => {
                const s = sites.find((x) => x.url === url);
                return (
                  <button key={url} type="button" onClick={() => go(url)}>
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

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
