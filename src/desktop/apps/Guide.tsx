import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Markdown } from './Markdown';
import { inline } from './markdownText';

/** `M4.challenge` reads «Desafío del Acto 4» (playtest 2026-12-19); `M4.2` stays as is. */
const missionLabel = (id: string): string =>
  id
    .replace(/^M(\d+)\.challenge$/, 'Desafío del Acto $1')
    .replace(/^M(\d+)\.(wiki|close)$/, 'Cierre del Acto $1');

export interface GuideMission {
  id: string;
  title: string;
  goal: string;
  /** It shows the desktop: with every step done, it says so. */
  tour?: boolean;
  steps?: { id: string; label: string; done: boolean }[];
}

export interface ManualEntry {
  id: string;
  title: string;
  body: string;
  /** The act that unlocked it ("Acto 2 — …"): the index groups entries by it. */
  group?: string;
}

/** Entries grouped by `group`, newest group and newest entry first. */
function groupsOf(manual: readonly ManualEntry[]): { label?: string; entries: ManualEntry[] }[] {
  const groups: { label?: string; entries: ManualEntry[] }[] = [];
  for (const e of manual) {
    const last = groups.at(-1);
    if (last && last.label === e.group) last.entries.push(e);
    else groups.push({ ...(e.group ? { label: e.group } : {}), entries: [e] });
  }
  return groups.reverse().map((g) => ({ ...g, entries: [...g.entries].reverse() }));
}

export interface GuideProps {
  chapter: string;
  /** The company of the story, which this guide is not part of. */
  company: string;
  /** Current act ("Prólogo", "Acto 1 — Reconocimiento"). */
  stage: string;
  mission?: GuideMission | undefined;
  /** Hints shown so far for the mission, in order. */
  hints: string[];
  /** What each hint level is called in the course: "Pista", "Comando", "Solución explicada". */
  hintLevels: readonly string[];
  /** What a hint lets the user do, under it (its place in the list, from 0). */
  hintAction?: (index: number) => ReactNode;
  /** There are more hints to ask for. */
  moreHints: boolean;
  onHint: () => void;
  /** Unlocked Manual entries, in unlock order (the index shows the newest first). */
  manual: ManualEntry[];
  /** An entry is new: unlocked in this act and not opened yet (a red dot on it). */
  isNew?: (id: string) => boolean;
  /** The user opened an entry. */
  onOpenEntry?: (id: string) => void;
  /** The act closed: the button to go on. */
  actDone?: { label: string; onNext: () => void } | undefined;
  onRestartAct?: () => void;
  /** The question before restarting the act: what goes back in the course's world. */
  restartConfirm: string;
  /** Ask the user to open one tab (a new Manual entry, a hint). */
  focus?: { tab: TabId; seq: number } | undefined;
  /** A checklist step was clicked: the desktop points at its app. */
  onStepClick?: (stepId: string) => void;
  /** The user opened a tab. */
  onTab?: (tab: TabId) => void;
  /** The live map of the system, for the Mapa tab. */
  map?: ReactNode;
  /** The act's premise, over its first mission ("Jueves. Hoy sale la v2…"). */
  premise?: string | undefined;
  /** Under the goal: what the mission still waits for, when it is not in it. */
  note?: string | undefined;
  /** Over the act card's entries. */
  learnedTitle?: string;
  /** The act closed: its card, with what was learned and the way on. */
  actCard?: ActCard | undefined;
  /** The Playground: no mission; its strips, and the buttons to reset the server or leave. */
  playground?: GuidePlayground | undefined;
}

export interface GuidePlayground {
  /** Strips shown on entering, each dismissible. */
  notices: string[];
  resetConfirm: string;
  /** The button that asks for it: "Reiniciar el servidor". */
  resetLabel?: string;
  onReset: () => void;
  onExit: () => void;
}

export interface ActCard {
  /** "Acto 1 completo · Reconocimiento". */
  title: string;
  /** Manual entries unlocked in the act. */
  learned: ManualEntry[];
  /** The next act: its label and, if it is playable, how to start it. */
  next: {
    label: string;
    onNext?: () => void;
    /** The chapter's end: no next act. */ end?: boolean;
  };
  /** A closing line under the title ("Terminaste los tres primeros actos…"). */
  line?: string;
  /** Another way on (the Playground). */
  extra?: { label: string; onClick: () => void };
}

const TABS = [
  { id: 'mission', label: 'Misión' },
  { id: 'map', label: 'Mapa' },
  { id: 'manual', label: 'Manual' },
] as const;
export type TabId = (typeof TABS)[number]['id'];

/**
 * Primer Día: the course guide. It is the only thing on the desktop outside the story, so it
 * has its own style (paper and yellow) that cannot be mistaken for the company's apps.
 */
export function Guide({
  chapter,
  company,
  stage,
  mission,
  hints,
  hintLevels,
  hintAction,
  moreHints,
  onHint,
  manual,
  isNew = () => false,
  onOpenEntry,
  actDone,
  onRestartAct,
  restartConfirm,
  focus,
  onStepClick,
  onTab,
  map,
  actCard,
  playground,
  premise,
  note,
  learnedTitle = 'Lo que resolviste',
}: GuideProps) {
  const [tab, setTab] = useState<TabId>('mission');
  const [entryId, setEntryId] = useState<string | undefined>(undefined);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [handledFocus, setHandledFocus] = useState<number | undefined>(undefined);
  if (focus && focus.seq !== handledFocus) {
    setHandledFocus(focus.seq);
    setTab(focus.tab);
    // A notice about the Manual opens its index, where the new entries are marked.
    if (focus.tab === 'manual') setEntryId(undefined);
  }
  // A new hint can be under the fold, and with it its button. Only this panel scrolls.
  const content = useRef<HTMLDivElement>(null);
  const hintsSeen = useRef(hints.length);
  useEffect(() => {
    const panel = content.current;
    const last = panel?.querySelector('.guide__hints > li:last-child');
    if (panel && last && hints.length > hintsSeen.current && tab === 'mission') {
      const [view, hint] = [panel.getBoundingClientRect(), last.getBoundingClientRect()];
      const below = hint.bottom - view.bottom + 12;
      const above = hint.top - view.top - 12;
      if (below > 0) panel.scrollTop += Math.min(below, above);
    }
    hintsSeen.current = hints.length;
  }, [hints.length, tab]);
  const entry = manual.find((e) => e.id === entryId);
  const openEntry = (id: string) => {
    setEntryId(id);
    onOpenEntry?.(id);
  };
  const fresh = manual.filter((e) => isNew(e.id)).length;

  return (
    <div className="guide">
      <header className="guide__header">
        <div>
          <span className="guide__brand">Primer Día</span>
          <span className="guide__context">
            {chapter} · {stage}
          </span>
        </div>
        <button
          type="button"
          className="guide__help"
          disabled={!mission || !moreHints}
          onClick={() => {
            onHint();
            setTab('mission');
          }}
        >
          Pedir ayuda
        </button>
      </header>
      <p className="guide__notice">
        Fuera de la historia: esta guía es de la simulación, no de {company}.
      </p>
      <div className="guide__tabs" role="tablist" aria-label="Guía">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`guide-tab-${t.id}`}
            aria-selected={t.id === tab}
            aria-controls={`guide-panel-${t.id}`}
            onClick={() => {
              setTab(t.id);
              onTab?.(t.id);
            }}
          >
            {t.label}
            {t.id === 'manual' && manual.length > 0 && (
              <span className="guide__count">
                {' '}
                ({manual.length}){fresh > 0 && ' '}
                {fresh > 0 && (
                  <span
                    className="guide__dot"
                    role="img"
                    aria-label={fresh === 1 ? '1 nueva' : `${fresh} nuevas`}
                  />
                )}
              </span>
            )}
          </button>
        ))}
      </div>
      <div
        ref={content}
        className="guide__content"
        role="tabpanel"
        id={`guide-panel-${tab}`}
        aria-labelledby={`guide-tab-${tab}`}
      >
        {tab === 'mission' && (
          <section className="guide__mission">
            {playground ? (
              <div className="guide__playground">
                <h2>Playground</h2>
                {playground.notices
                  .filter((n) => !dismissed.includes(n))
                  .map((n) => (
                    <p key={n} className="guide__strip" role="status">
                      <span>{inline(n)}</span>
                      <button
                        type="button"
                        aria-label="Cerrar aviso"
                        onClick={() => setDismissed((d) => [...d, n])}
                      >
                        ×
                      </button>
                    </p>
                  ))}
                <div className="guide__act-actions">
                  {confirmRestart ? (
                    <>
                      <span>{playground.resetConfirm}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmRestart(false);
                          playground.onReset();
                        }}
                      >
                        Sí, reiniciar
                      </button>
                      <button type="button" onClick={() => setConfirmRestart(false)}>
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmRestart(true)}>
                      {playground.resetLabel ?? 'Reiniciar el servidor'}
                    </button>
                  )}
                  <button type="button" className="guide__next" onClick={playground.onExit}>
                    Salir del Playground
                  </button>
                </div>
              </div>
            ) : mission ? (
              <>
                {premise && <p className="guide__premise">{inline(premise)}</p>}
                {mission.id && <p className="guide__mission-id">{missionLabel(mission.id)}</p>}
                <h2>{mission.title}</h2>
                <p>{inline(mission.goal)}</p>
                {note && (
                  <p className="guide__waiting" role="status">
                    {note}
                  </p>
                )}
                {mission.tour && mission.steps?.every((st) => st.done) && (
                  <p>¡Listo! Ya conocés tu escritorio.</p>
                )}
                {mission.steps && (
                  <ul className="guide__steps" aria-label="Pasos">
                    {mission.steps.map((s) => (
                      <li key={s.id} className={s.done ? 'done' : undefined}>
                        <button type="button" onClick={() => onStepClick?.(s.id)}>
                          <span aria-hidden="true">{s.done ? '✓' : '○'}</span>
                          <span>{inline(s.label)}</span>
                          {s.done && <span className="visually-hidden"> (hecho)</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {hints.length > 0 && (
                  <ol className="guide__hints" aria-label="Ayuda">
                    {hints.map((h, i) => (
                      <li key={i}>
                        <strong>{hintLevels[i] ?? 'Ayuda'}</strong>
                        <Markdown source={h} />
                        {hintAction?.(i)}
                      </li>
                    ))}
                  </ol>
                )}
              </>
            ) : actCard ? (
              <div className="guide__act-card">
                <h2>{actCard.title}</h2>
                {actCard.line && <p>{inline(actCard.line)}</p>}
                <div className="guide__act-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setEntryId(undefined);
                      setTab('manual');
                    }}
                  >
                    Repasar el Manual
                  </button>
                  {actCard.extra && (
                    <button type="button" onClick={actCard.extra.onClick}>
                      {actCard.extra.label}
                    </button>
                  )}
                  <button
                    type="button"
                    className="guide__next"
                    disabled={!actCard.next.onNext}
                    onClick={actCard.next.onNext}
                  >
                    {actCard.next.end ? actCard.next.label : `Seguir: ${actCard.next.label}`}
                    {!actCard.next.onNext && <span className="guide__soon"> · Próximamente</span>}
                  </button>
                </div>
                {actCard.learned.length > 0 && (
                  <>
                    <h3>{learnedTitle}</h3>
                    <ul className="guide__index" aria-label={learnedTitle}>
                      {actCard.learned.map((e) => (
                        <li key={e.id}>
                          <button
                            type="button"
                            onClick={() => {
                              openEntry(e.id);
                              setTab('manual');
                            }}
                          >
                            {inline(e.title)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            ) : actDone ? (
              <>
                <h2>¡Acto terminado!</h2>
                <button type="button" className="guide__next" onClick={actDone.onNext}>
                  {actDone.label}
                </button>
              </>
            ) : (
              <p>Terminaste el contenido disponible de este capítulo.</p>
            )}
            {onRestartAct && !playground && (
              <div className="guide__restart">
                {confirmRestart ? (
                  <>
                    <span>{restartConfirm}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmRestart(false);
                        onRestartAct();
                      }}
                    >
                      Sí, reiniciar
                    </button>
                    <button type="button" onClick={() => setConfirmRestart(false)}>
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmRestart(true)}>
                    Reiniciar acto
                  </button>
                )}
              </div>
            )}
          </section>
        )}
        {tab === 'map' &&
          (map ? <div className="guide__map">{map}</div> : <p>Esta simulación no tiene mapa.</p>)}
        {tab === 'manual' &&
          (entry ? (
            <article className="guide__entry" aria-label={entry.title}>
              <button type="button" onClick={() => setEntryId(undefined)}>
                ← Volver al índice
              </button>
              <h2>{inline(entry.title)}</h2>
              <Markdown source={entry.body} />
            </article>
          ) : manual.length === 0 ? (
            <p>Las entradas del manual se desbloquean a medida que aparecen en las misiones.</p>
          ) : (
            <div className="guide__groups">
              {groupsOf(manual).map((group) => (
                <section key={group.label ?? ''} aria-label={group.label ?? 'Entradas del manual'}>
                  {group.label && <h3 className="guide__group">{group.label}</h3>}
                  <ul className="guide__index">
                    {group.entries.map((e) => (
                      <li key={e.id}>
                        <button
                          type="button"
                          className={isNew(e.id) ? 'guide__entry-link--new' : undefined}
                          onClick={() => openEntry(e.id)}
                        >
                          {inline(e.title)}
                          {isNew(e.id) && (
                            <>
                              {' '}
                              <span className="guide__dot" role="img" aria-label="nueva" />
                            </>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}
