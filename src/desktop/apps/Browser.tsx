import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { HOME, normalizeUrl } from './url';

export interface Site {
  /** Name for the tab and the bookmarks. */
  title: string;
  url: string;
  /** Favicon color (an initial on that color). */
  color: string;
  /** The page. It mounts again on every load (navigating or reloading). */
  render: () => ReactNode;
}

interface BrowserProps {
  /** The company whose sites it reaches. */
  company: string;
  sites: Site[];
  /** Bookmarks: urls from `sites`, or others that say what they are. */
  bookmarks: (string | Omit<Site, 'render'>)[];
  /** Request to open an address from another app (a chat link). `seq` tells repeated requests apart. */
  request?: { url: string; seq: number } | undefined;
  /**
   * A page starts loading because of the user (address bar, bookmark, back, reload). Loads asked
   * through `request` are not reported: whoever asked already knows.
   */
  onLoad?: (url: string) => void;
  /** The address in view, whoever asked for it. Null: the browser's own start page. */
  onShow?: (url: string | null) => void;
  /**
   * Pages that are not `sites` (a server's address): what to show for that url, with the tab's
   * title, or null for the simulator's "does not exist" notice.
   */
  renderOther?: (url: string) => { title: string; content: ReactNode; color?: string } | null;
}

/**
 * The desktop web browser: tab, history buttons, address bar and bookmarks.
 * Only the company's sites exist; anything else shows an honest simulator notice.
 */
export function Browser({
  company,
  sites,
  bookmarks,
  request,
  onLoad,
  onShow,
  renderOther,
}: BrowserProps) {
  const marks = bookmarks.map((mark) => {
    if (typeof mark !== 'string') return mark;
    const { title = mark, color } = sites.find(({ url }) => url === mark) ?? {};
    return { url: mark, title, color };
  });
  const [history, setHistory] = useState<string[]>([HOME]);
  const [index, setIndex] = useState(0);
  const current = history[index] ?? HOME;
  const [address, setAddress] = useState(current === HOME ? '' : current);
  const site = sites.find((s) => normalizeUrl(s.url) === current);
  const other = site || current === HOME ? null : (renderOther?.(current) ?? null);
  // Like a real browser, the first click on the bar selects the whole address.
  const selectOnMouseUp = useRef(false);
  // Each navigation shows a short load, so it does not feel instant and unreal.
  const [loads, setLoads] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (loads === 0) return;
    const timer = setTimeout(() => setLoading(false), LOAD_MS);
    return () => clearTimeout(timer);
  }, [loads]);
  // Another page starts at its top.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [current]);
  useEffect(() => {
    onShow?.(current === HOME ? null : current);
  }, [current, onShow]);
  const startLoad = () => {
    setLoading(true);
    setLoads((n) => n + 1);
  };

  const go = (url: string, notify = true) => {
    const next = normalizeUrl(url);
    if (notify && next !== HOME) onLoad?.(next);
    const kept = history.slice(0, index + 1);
    if (kept.at(-1) !== next) kept.push(next);
    setHistory(kept);
    setIndex(kept.length - 1);
    setAddress(next === HOME ? '' : next);
    if (next !== HOME) startLoad();
  };
  // A new request navigates once (compared during render, without an effect).
  const [handledSeq, setHandledSeq] = useState<number | undefined>(undefined);
  if (request && request.seq !== handledSeq) {
    setHandledSeq(request.seq);
    go(request.url, false);
  }

  const move = (delta: number) => {
    const next = index + delta;
    if (next < 0 || next >= history.length) return;
    setIndex(next);
    const url = history[next] ?? HOME;
    setAddress(url === HOME ? '' : url);
    if (url !== HOME) {
      onLoad?.(url);
      startLoad();
    }
  };

  const tabTitle =
    current === HOME ? 'Nueva pestaña' : (site?.title ?? other?.title ?? hostOf(current));

  return (
    <div className="browser">
      <div className="browser__tabs">
        <span className="browser__tab">
          {loading ? (
            <span className="browser__spinning" aria-label="Cargando" />
          ) : (
            current !== HOME && (
              <Favicon
                title={site?.title ?? other?.title ?? hostOf(current)}
                color={site?.color ?? other?.color}
              />
            )
          )}
          <span>{tabTitle}</span>
        </span>
      </div>
      <div className="browser__toolbar">
        <button type="button" aria-label="Atrás" disabled={index === 0} onClick={() => move(-1)}>
          <Arrow d="M10 3L5 8l5 5" />
        </button>
        <button
          type="button"
          aria-label="Adelante"
          disabled={index >= history.length - 1}
          onClick={() => move(1)}
        >
          <Arrow d="M6 3l5 5-5 5" />
        </button>
        <button type="button" aria-label="Recargar" onClick={() => go(current)}>
          <Arrow d="M13 8a5 5 0 1 1-1.5-3.5M13 3v3h-3" />
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(address);
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          {current.startsWith('https://') && address === current && (
            <span className="browser__lock" title="La conexión es segura" aria-hidden="true">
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
      <div className="browser__bookmarks" aria-label="Marcadores">
        {marks.map(({ url, title, color }) => (
          <button key={url} type="button" onClick={() => go(url)}>
            <Favicon title={title} color={color} />
            {title}
          </button>
        ))}
      </div>
      <div className="browser__page" ref={page}>
        {loading && <div className="browser__loading" aria-hidden="true" />}
        {current === HOME ? (
          <div className="browser__home">
            <h2>Accesos rápidos</h2>
            <div>
              {marks.map(({ url, title, color }) => (
                <button key={url} type="button" onClick={() => go(url)}>
                  <Favicon title={title} color={color} size={28} />
                  <strong>{title}</strong>
                  <span>{hostOf(url)}</span>
                </button>
              ))}
            </div>
          </div>
        ) : site ? (
          <Fragment key={`${current}#${loads}`}>{site.render()}</Fragment>
        ) : other ? (
          <Fragment key={`${current}#${loads}`}>{other.content}</Fragment>
        ) : (
          <div className="browser__offline">
            <h2>Este sitio no existe en la simulación</h2>
            <p>
              La notebook de {company} solo tiene acceso a los sitios de la empresa. Probá con los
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
      className="browser__favicon"
      style={{ background: color, width: size, height: size, fontSize: size * 0.6 }}
      aria-hidden="true"
    >
      {title.charAt(0).toUpperCase()}
    </span>
  );
}

function Arrow({ d }: { d: string }) {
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
