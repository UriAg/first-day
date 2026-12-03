import { useState } from 'react';

interface PrimerDiaProps {
  chapter: string;
  stage: string;
}

const TABS = [
  { id: 'mapa', label: 'Mapa', placeholder: 'El mapa del sistema llega en B4.' },
  { id: 'manual', label: 'Manual', placeholder: 'El manual llega en B3.' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/**
 * Primer Día: la guía del curso. Es lo único del escritorio que está fuera de la historia,
 * y por eso tiene un estilo propio (papel y amarillo) que no se confunde con las apps de Lumen.
 */
export function PrimerDia({ chapter, stage }: PrimerDiaProps) {
  const [tab, setTab] = useState<TabId>('mapa');
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];

  return (
    <div className="guia">
      <header className="guia__cabecera">
        <div>
          <span className="guia__marca">Primer Día</span>
          <span className="guia__contexto">
            {chapter} · {stage}
          </span>
        </div>
        <button type="button" className="guia__ayuda" disabled title="Llega en B3">
          Pedir ayuda
        </button>
      </header>
      <p className="guia__aviso">Fuera de la historia: esta guía es del curso, no de Lumen.</p>
      <div className="guia__pestanas" role="tablist" aria-label="Guía">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`guia-tab-${t.id}`}
            aria-selected={t.id === tab}
            aria-controls={`guia-panel-${t.id}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        className="guia__contenido"
        role="tabpanel"
        id={`guia-panel-${active.id}`}
        aria-labelledby={`guia-tab-${active.id}`}
      >
        <p>{active.placeholder}</p>
      </div>
    </div>
  );
}
