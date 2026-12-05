import { coursesByTopic, type Course } from '../chapters/catalog';
import { companies } from '../companies';
import './catalog.css';

interface CatalogProps {
  courses: Course[];
  /** Courses with saved progress: their button says "Seguir". */
  started?: ReadonlySet<string>;
  /** Courses whose acts are done: they also offer their Playground. */
  playgrounds?: ReadonlySet<string>;
  onStart: (course: Course) => void;
  onPlayground?: (course: Course) => void;
}

/**
 * The Primer Día catalog. It is outside the story, but it looks like the lock screen and the
 * desktop that come next: it shows what can be learned, which company each course happens in
 * and with which role. Picking one turns on that company's notebook.
 */
export function Catalog({ courses, started, playgrounds, onStart, onPlayground }: CatalogProps) {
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
}: {
  course: Course;
  started: boolean;
  onStart: (course: Course) => void;
  onPlayground?: (course: Course) => void;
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
    </article>
  );
}

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
