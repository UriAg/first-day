import { useState } from 'react';
import { coursesByTopic, type Course } from '../chapters/catalog';
import { companies } from '../companies';
import type { ActChoice } from '../desktop/jumpToAct';
import './catalog.css';

interface CatalogProps {
  courses: Course[];
  /** Courses with saved progress: their button says "Seguir". */
  started?: ReadonlySet<string>;
  /** Courses whose acts are done: they also offer their Playground. */
  playgrounds?: ReadonlySet<string>;
  onStart: (course: Course) => void;
  onPlayground?: (course: Course) => void;
  /** Acts each course lets the user jump to, by slug. */
  acts?: Readonly<Record<string, ActChoice[]>>;
  onJump?: (course: Course, act: number) => void;
}

/**
 * The Primer Día catalog. It is outside the story, but it looks like the lock screen and the
 * desktop that come next: it shows what can be learned, which company each course happens in
 * and with which role. Picking one turns on that company's notebook.
 */
export function Catalog({
  courses,
  started,
  playgrounds,
  onStart,
  onPlayground,
  acts,
  onJump,
}: CatalogProps) {
  return (
    <main className="catalog">
      <header className="catalog__header">
        <span className="catalog__brand">
          <span className="catalog__logo" aria-hidden="true">
            P
          </span>
          Primer Día
        </span>
        <h1>¿Qué querés aprender hoy?</h1>
        <p>
          Cada curso es tu primer día en una empresa ficticia: te dan una notebook, te escribe tu
          equipo y hay problemas reales para resolver.
        </p>
        <p className="catalog__small-screen" role="note">
          Primer Día está pensado para una computadora, con teclado y una pantalla de al menos 1024
          px de ancho. Acá vas a poder mirar, pero escribir en la Terminal va a ser incómodo.
        </p>
      </header>

      {coursesByTopic(courses).map(({ topic, courses: items }) => (
        <section key={topic} className="catalog__topic" aria-labelledby={`topic-${slug(topic)}`}>
          <h2 id={`topic-${slug(topic)}`}>{topic}</h2>
          <ul className="catalog__courses">
            {items.map((course) => (
              <li key={course.slug}>
                <CourseCard
                  course={course}
                  started={started?.has(course.slug) ?? false}
                  onStart={onStart}
                  {...(onPlayground && playgrounds?.has(course.slug) ? { onPlayground } : {})}
                  {...(onJump && (acts?.[course.slug]?.length ?? 0) > 1
                    ? { acts: acts?.[course.slug] ?? [], onJump }
                    : {})}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}

      <p className="catalog__footer">Todo es simulado: nada de lo que rompas es de verdad.</p>
    </main>
  );
}

function CourseCard({
  course,
  started,
  onStart,
  onPlayground,
  acts,
  onJump,
}: {
  course: Course;
  started: boolean;
  onStart: (course: Course) => void;
  onPlayground?: (course: Course) => void;
  acts?: ActChoice[];
  onJump?: (course: Course, act: number) => void;
}) {
  const action = started ? 'Seguir' : 'Empezar';
  const available = course.status === 'available';
  const company = course.company ? companies[course.company] : undefined;
  const titleId = `course-${course.slug}`;

  return (
    <article
      className={`catalog__course${available ? '' : ' catalog__course--soon'}`}
      aria-labelledby={titleId}
    >
      <h3 id={titleId}>
        {course.title}
        {!available && <em>Próximamente</em>}
      </h3>
      <p className="catalog__premise">{course.premise}</p>
      <div className="catalog__company">
        <span
          className="catalog__company-logo"
          style={company ? { background: company.color } : undefined}
          aria-hidden="true"
        >
          {company ? company.name.charAt(0) : '?'}
        </span>
        <div>
          <strong>{company ? company.name : 'Empresa a definir'}</strong>
          <span>
            {company ? company.business : 'Se decide al diseñar el curso'}
            {course.role && ` · ${course.role}`}
          </span>
        </div>
      </div>
      {available && (
        <button
          type="button"
          onClick={() => onStart(course)}
          aria-label={`${action} ${course.title}`}
        >
          {action}
        </button>
      )}
      {available && onPlayground && (
        <button
          type="button"
          className="catalog__secondary"
          onClick={() => onPlayground(course)}
          aria-label={`Playground de ${course.title}`}
        >
          Playground
        </button>
      )}
      {available && acts && onJump && (
        <ActPicker course={course} acts={acts} started={started} onJump={onJump} />
      )}
    </article>
  );
}

/**
 * "Elegir acto": one act at a time, with what it is about, the commands it uses and what it
 * assumes; the numbers on top pick it.
 */
function ActPicker({
  course,
  acts,
  started,
  onJump,
}: {
  course: Course;
  acts: ActChoice[];
  started: boolean;
  onJump: (course: Course, act: number) => void;
}) {
  const [shown, setShown] = useState(0);
  const act = acts[shown] ?? acts[0];
  if (!act) return null;
  const first = shown === 0;
  const short = (title: string) => title.split(' — ')[0] ?? title;
  const number = (title: string, i: number) => /\d+/.exec(short(title))?.[0] ?? String(i + 1);
  return (
    <details className="catalog__acts">
      <summary>Elegir acto</summary>
      <p className="catalog__notice">
        Cada acto empieza como si hubieras hecho los anteriores.
        {started && ' Si elegís uno, tu progreso actual en este curso se reinicia.'}
      </p>
      <nav className="catalog__act-nav" aria-label="Actos">
        <ol>
          {acts.map((a, i) => (
            <li key={a.index}>
              <button
                type="button"
                aria-label={a.title}
                aria-current={i === shown}
                onClick={() => setShown(i)}
              >
                {number(a.title, i)}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <section className="catalog__act" aria-live="polite" aria-label={act.title}>
        <h4>
          {act.title}
          {first && <em>Desde el principio</em>}
        </h4>
        {act.preview && (
          <>
            <p className="catalog__act-summary">{act.preview.summary}</p>
            <h5>De qué se trata</h5>
            <ul className="catalog__act-topics">
              {act.preview.topics.map((topic) => (
                <li key={topic}>{topic}</li>
              ))}
            </ul>
            <h5>Comandos que vas a usar</h5>
            <ul className="catalog__act-commands">
              {act.preview.commands.map((command) => (
                <li key={command}>
                  <code>{command}</code>
                </li>
              ))}
            </ul>
          </>
        )}
        {act.assumes && (
          <details className="catalog__act-assumes">
            <summary>Qué asume que ya sabés</summary>
            <p>{plain(act.assumes)}</p>
          </details>
        )}
        <button type="button" onClick={() => onJump(course, act.index)}>
          {first ? 'Empezar desde el principio' : `Empezar en el ${short(act.title)}`}
        </button>
      </section>
    </details>
  );
}

/** The script's inline `code` marks, without the backticks. */
const plain = (text: string) => text.replaceAll('`', '');

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
