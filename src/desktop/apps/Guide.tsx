import { useState } from 'react';

interface GuideProps {
  chapter: string;
  stage: string;
}

const TABS = [
  { id: 'map', label: 'Mapa', placeholder: 'El mapa del sistema llega en B4.' },
  { id: 'manual', label: 'Manual', placeholder: 'El manual llega en B3.' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/**
 * Primer Día: the course guide. It is the only thing on the desktop outside the story, so it
 * has its own style (paper and yellow) that cannot be mistaken for the company's apps.
 */
export function Guide({ chapter, stage }: GuideProps) {
  const [tab, setTab] = useState<TabId>('map');
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];

  return (
    <div className="guide">
      <header className="guide__header">
        <div>
          <span className="guide__brand">Primer Día</span>
          <span className="guide__context">
            {chapter} · {stage}
          </span>
        </div>
        <button type="button" className="guide__help" disabled title="Llega en B3">
          Pedir ayuda
        </button>
      </header>
      <p className="guide__notice">Fuera de la historia: esta guía es del curso, no de Lumen.</p>
      <div className="guide__tabs" role="tablist" aria-label="Guía">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`guide-tab-${t.id}`}
            aria-selected={t.id === tab}
            aria-controls={`guide-panel-${t.id}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        className="guide__content"
        role="tabpanel"
        id={`guide-panel-${active.id}`}
        aria-labelledby={`guide-tab-${active.id}`}
      >
        <p>{active.placeholder}</p>
      </div>
    </div>
  );
}
