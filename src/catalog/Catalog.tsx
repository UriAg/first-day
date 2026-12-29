import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Course } from '../chapters/catalog';
import { companies } from '../companies';
import { actParts, type ActChoice } from '../engine';
import './catalog.css';

/**
 * Where a started course was left: its act (index in the chapter's acts), whether it ended and
 * whether that act is complete (`actDone`: going on starts the next one).
 */
export interface CourseProgress {
  act: number;
  finished: boolean;
  actDone?: boolean;
}

interface CatalogProps {
  courses: Course[];
  /** Saved progress by course slug: its panel says "Seguir" and where. */
  progress?: Readonly<Record<string, CourseProgress>>;
  /** Courses whose Playground is open. */
  playgrounds?: ReadonlySet<string>;
  onStart: (course: Course) => void;
  onPlayground?: (course: Course) => void;
  /** Acts each course lets the user jump to, by slug. */
  acts?: Readonly<Record<string, ActChoice[]>>;
  onJump?: (course: Course, act: number) => void;
}

/** Cards move to their new place (FLIP), all together: no stagger (Uri's review, 2026-12-14). */
const MOVE_MS = 420;
const EASE = 'cubic-bezier(.2,.8,.2,1)';

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The Primer Día catalog. It is outside the story, but it looks like the lock screen and the
 * desktop that come next. First every course as a card; picking one moves the cards to a column
 * and opens its panel: where the user is, how to go on and its acts, one open at a time.
 */
export function Catalog({
  courses,
  progress,
  playgrounds,
  onStart,
  onPlayground,
  acts,
  onJump,
}: CatalogProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const cards = useRef(new Map<string, HTMLElement>());
  const before = useRef<Map<string, DOMRect> | null>(null);
  const course = courses.find((c) => c.slug === selected);

  const select = (slug: string | null) => {
    before.current = new Map(
      [...cards.current].map(([key, el]) => [key, el.getBoundingClientRect()] as const),
    );
    setSelected(slug);
  };

  // FLIP: each card starts where it was and moves to where the new layout puts it.
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = null;
    if (!prev || reducedMotion()) return;
    for (const [key, el] of cards.current) {
      const from = prev.get(key);
      if (!from || typeof el.animate !== 'function') continue;
      const to = el.getBoundingClientRect();
      el.animate(
        [
          // Only the place moves: each card takes its column's width at once, so it never spills
          // over the panel (Uri's review, 2026-12-14: a 363px card shrinking to 320 did).
          // On its way it crosses the panel: it must not take a click meant for its buttons.
          {
            transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`,
            pointerEvents: 'none',
          },
          { transform: 'none', pointerEvents: 'none' },
        ],
        { duration: MOVE_MS, easing: EASE },
      );
    }
  }, [selected]);

  // Closing gives the focus back to the course's card.
  const lastSelected = useRef<string | null>(null);
  useEffect(() => {
    if (selected === null && lastSelected.current) {
      cards.current.get(lastSelected.current)?.focus();
    }
    lastSelected.current = selected;
  }, [selected]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && selected) select(null);
  };

  return (
    <main className="catalog" onKeyDown={onKeyDown}>
      <div className="catalog__inner">
        <header className="catalog__header">
          <span className="catalog__brand">
            <span className="catalog__logo" aria-hidden="true">
              P
            </span>
            Primer Día
          </span>
          <h1>¿Qué querés practicar hoy?</h1>
          <p>
            Cada simulación es tu primer día en una empresa ficticia: te dan una notebook, te
            escribe tu equipo y hay problemas reales para resolver.
          </p>
        </header>

        <div className={`catalog__stage${course ? ' catalog__stage--open' : ''}`}>
          <ul className="catalog__cards" aria-label="Simulaciones">
            {courses.map((c) => (
              <li key={c.slug}>
                <CourseCard
                  course={c}
                  compact={course !== undefined}
                  selected={c.slug === selected}
                  where={where(c, progress, acts)}
                  onPick={() => select(c.slug === selected ? null : c.slug)}
                  cardRef={(el) => {
                    if (el) cards.current.set(c.slug, el);
                    else cards.current.delete(c.slug);
                  }}
                />
              </li>
            ))}
          </ul>
          {course && (
            <CoursePanel
              key={course.slug}
              course={course}
              where={where(course, progress, acts)}
              acts={acts?.[course.slug] ?? []}
              onStart={onStart}
              onClose={() => select(null)}
              {...(onPlayground && playgrounds?.has(course.slug) ? { onPlayground } : {})}
              {...(onJump ? { onJump } : {})}
            />
          )}
        </div>

        <p className="catalog__footer">Todo es simulado: nada de lo que rompas es de verdad.</p>
      </div>
    </main>
  );
}

/** Where the user is in a course: the position of its act among the acts to pick, of how many. */
interface Where {
  started: boolean;
  finished: boolean;
  /** Position in the course's acts (0-based); the act that holds the saved one. */
  at: number;
  total: number;
  title?: string;
  /** The act before `at`, just completed: `at` has not started yet. */
  justDone?: string;
}

function where(
  course: Course,
  progress: CatalogProps['progress'],
  acts: CatalogProps['acts'],
): Where {
  const saved = progress?.[course.slug];
  const list = acts?.[course.slug] ?? [];
  let at = 0;
  if (saved) list.forEach((a, i) => (a.index <= saved.act ? (at = i) : undefined));
  // A complete act is behind: the course goes on in the next one.
  const next = saved?.actDone && !saved.finished ? list[at + 1] : undefined;
  const justDone = next ? list[at]?.title : undefined;
  if (next) at += 1;
  const title = list[at]?.title;
  return {
    started: saved !== undefined,
    finished: saved?.finished ?? false,
    at,
    total: list.length,
    ...(title !== undefined ? { title } : {}),
    ...(justDone !== undefined ? { justDone } : {}),
  };
}

/** "Acto 3 — Una noche movida" → "Acto 3"; its title alone, "Una noche movida". */
const actShort = (title: string) => actParts(title).short;
const actName = (title: string) => actParts(title).name ?? title;

function CourseCard({
  course,
  compact,
  selected,
  where: w,
  onPick,
  cardRef,
}: {
  course: Course;
  compact: boolean;
  selected: boolean;
  where: Where;
  onPick: () => void;
  cardRef: (el: HTMLElement | null) => void;
}) {
  const company = course.company ? companies[course.company] : undefined;
  const available = course.status === 'available';
  const className = [
    'catalog__card',
    compact ? 'catalog__card--compact' : '',
    selected ? 'catalog__card--selected' : '',
    available ? '' : 'catalog__card--soon',
  ]
    .filter(Boolean)
    .join(' ');
  const body = (
    <>
      <span className="catalog__card-topic" aria-hidden={compact || undefined}>
        {course.topic}
      </span>
      <span className="catalog__card-title">
        {course.title}
        {!available && <em>Próximamente</em>}
      </span>
      <span className="catalog__card-company" id={`${course.slug}-company`}>
        {company ? `${company.name} · ${company.business}` : 'Empresa a definir'}
      </span>
      <span
        className="catalog__card-premise"
        id={`${course.slug}-premise`}
        aria-hidden={compact || undefined}
      >
        {course.premise}
      </span>
      {available && w.started && w.total > 0 && (
        <span className="catalog__card-progress" id={`${course.slug}-progress`}>
          <Bar at={w.finished ? w.total : w.at} total={w.total} />
          <span>
            {w.finished
              ? 'Simulación terminada'
              : w.justDone
                ? `${actShort(w.justDone)} completo`
                : `${actShort(w.title ?? '')} de ${w.total}`}
          </span>
        </span>
      )}
    </>
  );
  if (!available) {
    return (
      <article ref={cardRef} className={className} aria-label={`${course.title}, próximamente`}>
        {body}
      </article>
    );
  }
  return (
    <button
      ref={cardRef}
      type="button"
      className={className}
      aria-label={course.title}
      aria-describedby={[
        `${course.slug}-company`,
        compact ? '' : `${course.slug}-premise`,
        w.started && w.total > 0 ? `${course.slug}-progress` : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-expanded={selected}
      aria-controls={selected ? 'catalog-panel' : undefined}
      onClick={onPick}
    >
      {body}
    </button>
  );
}

/** How far along: acts before the current one, out of all. */
function Bar({ at, total }: { at: number; total: number }) {
  return (
    <span className="catalog__bar" aria-hidden="true">
      <span style={{ width: `${Math.round((at / Math.max(1, total)) * 100)}%` }} />
    </span>
  );
}

function CoursePanel({
  course,
  where: w,
  acts,
  onStart,
  onClose,
  onPlayground,
  onJump,
}: {
  course: Course;
  where: Where;
  acts: ActChoice[];
  onStart: (course: Course) => void;
  onClose: () => void;
  onPlayground?: (course: Course) => void;
  onJump?: (course: Course, act: number) => void;
}) {
  const company = course.company ? companies[course.company] : undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const current = w.started && !w.finished ? w.at : -1;
  const [open, setOpen] = useState<number | null>(Math.max(0, current));
  const [confirming, setConfirming] = useState<number | null>(null);
  const goOn = w.started
    ? w.finished
      ? 'Seguir'
      : `${w.justDone ? 'Empezar' : 'Seguir en'} el ${actShort(w.title ?? '')}`
    : 'Empezar';

  return (
    <section id="catalog-panel" className="catalog__panel" aria-labelledby="catalog-panel-title">
      <div className="catalog__panel-top">
        <span className="catalog__company">
          <span
            className="catalog__company-logo"
            style={company ? { background: company.color } : undefined}
            aria-hidden="true"
          >
            {company ? company.name.charAt(0) : '?'}
          </span>
          <span>
            <strong>{company ? company.name : 'Empresa a definir'}</strong>
            {company && ` · ${company.business}`}
            {course.role && ` · ${course.role}`}
          </span>
        </span>
        <button
          type="button"
          className="catalog__close"
          aria-label="Cerrar y volver a todas las simulaciones"
          onClick={onClose}
        >
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      <div className="catalog__panel-intro">
        <h2 id="catalog-panel-title" ref={heading} tabIndex={-1}>
          {course.title}
        </h2>
        <p>{course.premise}</p>
      </div>

      <div className="catalog__status">
        <div className="catalog__status-where">
          {w.finished ? (
            <>
              <span className="catalog__label">Terminaste la simulación</span>
              <strong>Ya hiciste los {w.total} actos</strong>
              <Bar at={w.total} total={w.total} />
            </>
          ) : w.started ? (
            <>
              <span className="catalog__label">
                {w.justDone ? `${actShort(w.justDone)} completo. Sigue` : 'Estás en'}
              </span>
              <strong>{w.title}</strong>
              <Bar at={w.at} total={w.total} />
            </>
          ) : (
            <>
              <span className="catalog__label">Todavía no empezaste</span>
              <strong>Arrancás por tu primer día en {company?.name ?? 'la empresa'}</strong>
            </>
          )}
        </div>
        <div className="catalog__status-actions">
          <button type="button" className="catalog__primary" onClick={() => onStart(course)}>
            {goOn}
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M5 12h14M13 6l6 6-6 6"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </button>
          {/* Playtest 2026-12-19: Act 1 is too basic for someone who already uses Docker. */}
          {!w.started && onJump && course.known && acts[1] && (
            <button
              type="button"
              className="catalog__ghost"
              title={acts[1].assumes && plain(acts[1].assumes)}
              onClick={() => onJump(course, acts[1]?.index ?? 0)}
            >
              {course.known}: empezar en el {actShort(acts[1].title)}
            </button>
          )}
          {onPlayground && (
            <button
              type="button"
              className="catalog__ghost"
              title="Práctica libre, sin historia ni objetivos"
              onClick={() => onPlayground(course)}
            >
              Abrir playground
            </button>
          )}
        </div>
      </div>

      {acts.length > 1 && (
        <section className="catalog__syllabus" aria-labelledby="catalog-syllabus-title">
          <div className="catalog__syllabus-head">
            <h3 id="catalog-syllabus-title">Tu semana · {acts.length} actos</h3>
            <span>Tocá un acto para ver de qué se trata</span>
          </div>
          <ol>
            {acts.map((act, i) => (
              <ActRow
                key={act.index}
                act={act}
                usesTitle={course.usesTitle}
                position={i}
                state={i === current ? 'current' : i < current || w.finished ? 'before' : 'after'}
                open={open === i}
                confirming={confirming === i}
                started={w.started}
                {...(w.title !== undefined ? { currentTitle: w.title } : {})}
                onToggle={() => {
                  setOpen(open === i ? null : i);
                  setConfirming(null);
                }}
                onGoOn={() => onStart(course)}
                onAsk={() => setConfirming(i)}
                onCancel={() => setConfirming(null)}
                {...(onJump ? { onJump: () => onJump(course, act.index) } : {})}
              />
            ))}
          </ol>
        </section>
      )}
    </section>
  );
}

function ActRow({
  act,
  usesTitle,
  position,
  state,
  open,
  confirming,
  started,
  currentTitle,
  onToggle,
  onGoOn,
  onAsk,
  onCancel,
  onJump,
}: {
  act: ActChoice;
  usesTitle: string | undefined;
  position: number;
  state: 'before' | 'current' | 'after';
  open: boolean;
  confirming: boolean;
  started: boolean;
  currentTitle?: string;
  onToggle: () => void;
  onGoOn: () => void;
  onAsk: () => void;
  onCancel: () => void;
  onJump?: () => void;
}) {
  const first = position === 0;
  const number = /\d+/.exec(actShort(act.title))?.[0] ?? String(position + 1);
  const detailsId = `catalog-act-${act.index}`;
  const start = first ? 'Empezar desde el principio' : `Empezar en el ${actShort(act.title)}`;
  const [bodyRef, mounted] = useCollapse(open);
  return (
    <li className={`catalog__act catalog__act--${state}`}>
      <button
        type="button"
        className="catalog__act-head"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={onToggle}
      >
        <span className="catalog__act-number" aria-hidden="true">
          {number}
        </span>
        <span className="catalog__act-title">
          <span className="catalog__act-kicker">{actShort(act.title)}</span>
          {actName(act.title)}
        </span>
        {state === 'current' && <span className="catalog__here">Estás acá</span>}
        <svg
          className="catalog__chevron"
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
        >
          <path
            d={open ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {mounted && (
        <div
          id={detailsId}
          ref={bodyRef}
          className="catalog__act-body"
          {...(open ? {} : { inert: true, 'aria-hidden': true })}
        >
          {act.preview && (
            <>
              <p>{act.preview.summary}</p>
              <div className="catalog__act-columns">
                <div>
                  <h4>De qué se trata</h4>
                  <ul className="catalog__act-topics">
                    {act.preview.topics.map((topic) => (
                      <li key={topic}>{topic}</li>
                    ))}
                  </ul>
                </div>
                {usesTitle && act.preview.uses && (
                  <div>
                    <h4>{usesTitle}</h4>
                    <ul className="catalog__act-commands">
                      {act.preview.uses.map((used) => (
                        <li key={used}>
                          <code>{used}</code>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
          {act.assumes && (
            // D246: open in the jump flow, so the user reads what the act assumes.
            <details className="catalog__act-assumes" open>
              <summary>Qué asume que ya sabés</summary>
              <p>{plain(act.assumes)}</p>
            </details>
          )}
          {state === 'current' ? (
            <button type="button" className="catalog__primary" onClick={onGoOn}>
              Seguir en este acto
            </button>
          ) : confirming ? (
            <div className="catalog__confirm" role="alert">
              <span>
                {first
                  ? 'Empezás la simulación de nuevo.'
                  : `Arrancás el ${actShort(act.title)} como si hubieras hecho los anteriores.`}{' '}
                Tu progreso actual ({actShort(currentTitle ?? '')}) se reinicia.
              </span>
              <div>
                <button type="button" className="catalog__warn" onClick={onJump}>
                  Sí, empezar acá
                </button>
                <button type="button" className="catalog__ghost" onClick={onCancel}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            onJump && (
              <>
                {!first && !started && (
                  <p className="catalog__notice">Empieza como si hubieras hecho los anteriores.</p>
                )}
                <button type="button" className="catalog__ghost" onClick={started ? onAsk : onJump}>
                  {start}
                </button>
              </>
            )
          )}
        </div>
      )}
    </li>
  );
}

const ACT_MS = 260;

/**
 * An act's details open and close by growing and shrinking (Uri's review, 2026-12-14). They stay
 * mounted while they close. With reduced motion, or no Web Animations (tests), at once.
 */
function useCollapse(open: boolean) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [prevOpen, setPrevOpen] = useState(open);
  const [closing, setClosing] = useState(false);
  const [moved, setMoved] = useState(false);
  if (open !== prevOpen) {
    // A toggle, not the first render: animate it, and keep the details while they close.
    setPrevOpen(open);
    setMoved(true);
    setClosing(!open && canAnimate());
  }
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!moved || !el || !canAnimate()) return;
    const height = `${el.scrollHeight}px`;
    const frames = [
      { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px' },
      { height, opacity: 1 },
    ];
    const run = el.animate(open ? frames : [...frames].reverse(), {
      duration: ACT_MS,
      easing: EASE,
      // Closed, it stays at 0 until it unmounts (no flash of the full height).
      fill: open ? 'none' : 'forwards',
    });
    if (!open) run.onfinish = () => setClosing(false);
    return () => {
      run.onfinish = null;
    };
  }, [open, moved]);
  return [bodyRef, open || closing] as const;
}

const canAnimate = () =>
  typeof Element !== 'undefined' &&
  typeof Element.prototype.animate === 'function' &&
  !reducedMotion();

/** The script's inline `code` marks, without the backticks. */
const plain = (text: string) => text.replaceAll('`', '');
