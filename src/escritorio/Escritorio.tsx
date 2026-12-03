import { useState } from 'react';
import { baseDirs, baseFiles, baseMeta } from '../capitulos/docker/mundo/archivos';
import { Terminal } from './terminal/Terminal';
import { useShellSession } from './useShellSession';
import './escritorio.css';

const TABS = [
  { id: 'mapa', label: 'Mapa', placeholder: 'El mapa del sistema llega en B4.' },
  { id: 'navegador', label: 'Navegador', placeholder: 'La tienda de Lumen llega en B4.' },
  { id: 'wiki', label: 'Wiki', placeholder: 'La wiki de onboarding llega en B3.' },
  { id: 'manual', label: 'Manual', placeholder: 'El manual llega en B3.' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const BANNER =
  'Conectado a prod-01 (Lumen). Entorno simulado de Primer Día.\nEscribí `help` para ver los comandos disponibles.';

/** El "SO" simulado: barra superior, Chat, Terminal y panel con pestañas. */
export function Escritorio() {
  const session = useShellSession({ files: baseFiles, dirs: baseDirs, meta: baseMeta });
  const [tab, setTab] = useState<TabId>('mapa');
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];

  return (
    <div className="escritorio">
      <header className="barra">
        <strong className="barra__marca">Primer Día</strong>
        <span className="barra__contexto">Docker · Prólogo</span>
        <button className="barra__ayuda" type="button" disabled title="Llega en B3">
          Pedir ayuda
        </button>
      </header>

      <aside className="chat" aria-label="Chat">
        <div className="chat__mensaje">
          <span className="chat__autor">Lucía · Tech lead</span>
          <p>
            ¡Bienvenida/o a Lumen! Ya tenés acceso a <code>prod-01</code>. Mirá un poco antes de
            tocar nada.
          </p>
        </div>
        <p className="chat__nota">El chat con misiones llega en B3.</p>
      </aside>

      <section className="zona-terminal" aria-label="Terminal">
        <Terminal prompt={session.prompt} run={session.run} banner={BANNER} />
      </section>

      <section className="panel">
        <div className="panel__pestanas" role="tablist" aria-label="Apps">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={t.id === tab}
              aria-controls={`panel-${t.id}`}
              className="panel__pestana"
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div
          className="panel__contenido"
          role="tabpanel"
          id={`panel-${active.id}`}
          aria-labelledby={`tab-${active.id}`}
        >
          <p className="panel__placeholder">{active.placeholder}</p>
        </div>
      </section>
    </div>
  );
}
