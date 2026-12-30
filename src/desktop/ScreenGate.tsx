import { useEffect, useState, type ReactNode } from 'react';
import type { Course } from '../chapters/catalog';
import { send } from './metrics/send';
import { MIN_WIDTH, screenKind, type ScreenKind } from './screenKind';
import './screenGate.css';

type Workspace = NonNullable<Course['workspace']>;

function useScreenKind(): ScreenKind {
  const [kind, setKind] = useState(() => screenKind());
  useEffect(() => {
    const update = () => setKind(screenKind());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return kind;
}

/**
 * Primer Día needs a computer: the course's tools (a terminal, an editor), with the team writing beside them. On a
 * phone it says so before anything else (and offers the link to open it there); a computer window
 * too narrow asks to be made wider. What is behind stays as it was (inert), so widening the window
 * again goes on where the user was.
 */
export function ScreenGate({
  workspace,
  children,
}: {
  /** What the course puts on the screen (`Course.workspace`). */
  workspace: Workspace;
  children: ReactNode;
}) {
  const kind = useScreenKind();
  useEffect(() => {
    if (kind !== 'ok') send('screen', kind);
  }, [kind]);
  return (
    <>
      <div className="screen-gate__app" inert={kind !== 'ok'}>
        {children}
      </div>
      {kind === 'phone' && <PhoneNotice tools={workspace.tools} />}
      {kind === 'narrow' && <NarrowNotice main={workspace.main} />}
    </>
  );
}

function Brand() {
  return (
    <span className="screen-gate__brand">
      <span className="screen-gate__logo" aria-hidden="true">
        P
      </span>
      Primer Día
    </span>
  );
}

function PhoneNotice({ tools }: { tools: string }) {
  const [copied, setCopied] = useState(false);
  const link = window.location.origin;
  const copy = () => {
    void navigator.clipboard?.writeText(link).catch(() => undefined);
    setCopied(true);
  };
  return (
    <div
      className="screen-gate"
      role="dialog"
      aria-modal="true"
      aria-labelledby="screen-gate-title"
    >
      <Brand />
      <div className="screen-gate__body">
        <svg
          role="img"
          aria-label="Una notebook con una terminal abierta"
          width="200"
          height="132"
          viewBox="0 0 200 132"
          fill="none"
        >
          <rect x="26" y="8" width="148" height="96" rx="8" stroke="#7fd8bf" strokeWidth="2" />
          <rect x="34" y="16" width="132" height="80" rx="4" fill="#0a0f12" />
          <path
            d="M44 34l8 6-8 6"
            stroke="#5cc6a8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M58 46h22" stroke="#5cc6a8" strokeWidth="2" strokeLinecap="round" />
          <path
            d="M44 60h60M44 70h84M44 80h44"
            stroke="rgba(230,238,240,0.25)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path d="M8 112h184l-10 12H18z" stroke="#7fd8bf" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        <h1 id="screen-gate-title">Tu primer día arranca en una computadora</h1>
        <p>
          Cada simulación te pone frente a {tools}, con tu equipo escribiéndote al lado. En una
          pantalla de celular eso no se puede practicar bien, así que por ahora Primer Día funciona
          solo en compu.
        </p>
        <div className="screen-gate__link">
          <span>Abrilo desde tu compu en</span>
          <code>{window.location.host}</code>
        </div>
      </div>
      <div className="screen-gate__actions">
        <button type="button" onClick={copy}>
          {copied ? 'Link copiado' : 'Copiar link'}
        </button>
        <span>Pegalo en un mail o en un chat con vos mismo para tenerlo a mano.</span>
      </div>
    </div>
  );
}

function NarrowNotice({ main }: { main: string }) {
  return (
    <div
      className="screen-gate screen-gate--narrow"
      role="dialog"
      aria-modal="true"
      aria-labelledby="screen-gate-title"
    >
      <Brand />
      <div className="screen-gate__body">
        <h1 id="screen-gate-title">Agrandá la ventana</h1>
        <p>
          Primer Día necesita al menos {MIN_WIDTH} px de ancho para que entren {main} y lo que te
          escribe tu equipo. Agrandá la ventana (o achicá el zoom) y seguís donde estabas.
        </p>
      </div>
    </div>
  );
}
