import { useEffect, useRef } from 'react';
import { Markdown } from './Markdown';

interface WikiProps {
  /** Company name, for the wiki's header. */
  company: string;
  /** Breadcrumb: "Plataforma › Onboarding". */
  trail: string[];
  /** The wiki's spaces; the page is in the first of its trail. */
  spaces?: readonly string[];
  /** The page, in Markdown. */
  source: string;
  /** The reader reached the end of the page (fired once). */
  onReadToEnd?: () => void;
  onOpenLink?: (url: string) => void;
}

const SPACES = ['Plataforma', 'Producto', 'Soporte', 'Recursos humanos'];

/**
 * A page of the company's intranet wiki, inside the Browser: in-world documentation, styled
 * like a corporate wiki. It tells when the reader reaches the end, which the Prologue validates.
 */
export function Wiki({
  company,
  trail,
  spaces = SPACES,
  source,
  onReadToEnd,
  onOpenLink,
}: WikiProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const notify = useRef(onReadToEnd);
  useEffect(() => {
    notify.current = onReadToEnd;
  }, [onReadToEnd]);

  useEffect(() => {
    const end = endRef.current;
    if (!end || typeof IntersectionObserver === 'undefined') return;
    let done = false;
    const observer = new IntersectionObserver((entries) => {
      if (done || !entries.some((e) => e.isIntersecting)) return;
      done = true;
      notify.current?.();
      observer.disconnect();
    });
    observer.observe(end);
    return () => observer.disconnect();
  }, [source]);

  return (
    <div className="wiki">
      <header className="wiki__bar">
        <span className="wiki__logo" aria-hidden="true">
          W
        </span>
        <strong>{company} Wiki</strong>
        <span className="wiki__search" aria-hidden="true">
          Buscar en la wiki…
        </span>
      </header>
      <div className="wiki__body">
        <nav className="wiki__nav" aria-label="Espacios de la wiki">
          <span className="wiki__space">Espacios</span>
          <ul>
            {spaces.map((space) => (
              <li key={space} className={space === trail[0] ? 'wiki__nav-active' : undefined}>
                {space}
              </li>
            ))}
          </ul>
        </nav>
        <article className="wiki__page" aria-label="Página de la wiki">
          <p className="wiki__trail">{trail.join(' › ')}</p>
          <Markdown source={source} {...(onOpenLink ? { onOpenLink } : {})} />
          <div ref={endRef} className="wiki__end" aria-hidden="true" />
        </article>
      </div>
    </div>
  );
}
