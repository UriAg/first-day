import { coursesByTopic, type Course } from '../capitulos/catalogo';
import './catalogo.css';
import { companies } from '../empresas';

interface CatalogoProps {
  courses: Course[];
  onStart: (course: Course) => void;
}

/**
 * El catálogo de Primer Día. Está fuera de la historia, como la guía del escritorio: muestra
 * qué se puede aprender, en qué empresa pasa cada curso y con qué rol. Al elegir uno se prende
 * la notebook de esa empresa.
 */
export function Catalogo({ courses, onStart }: CatalogoProps) {
  return (
    <main className="catalogo">
      <header className="catalogo__cabecera">
        <span className="catalogo__marca">Primer Día</span>
        <h1>Aprendé tecnologías en un trabajo simulado</h1>
        <p>
          Cada curso es tu primer día en una empresa ficticia: llegás, te dan una notebook y hay
          problemas reales para resolver. Nada de lo que rompas es de verdad.
        </p>
      </header>

      {coursesByTopic(courses).map(({ topic, courses: items }) => (
        <section key={topic} className="catalogo__tema" aria-labelledby={`tema-${slug(topic)}`}>
          <h2 id={`tema-${slug(topic)}`}>{topic}</h2>
          <ul className="catalogo__cursos">
            {items.map((course) => (
              <li key={course.slug}>
                <CourseCard course={course} onStart={onStart} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}

function CourseCard({ course, onStart }: { course: Course; onStart: (course: Course) => void }) {
  const available = course.status === 'disponible';
  const company = course.company ? companies[course.company] : undefined;
  const titleId = `curso-${course.slug}`;

  return (
    <article
      className={`catalogo__curso${available ? '' : ' catalogo__curso--proximamente'}`}
      aria-labelledby={titleId}
    >
      <h3 id={titleId}>
        {course.title}
        {!available && <em>Próximamente</em>}
      </h3>
      <p className="catalogo__premisa">{course.premise}</p>
      <dl className="catalogo__ficha">
        <div>
          <dt>Empresa</dt>
          <dd>{company ? `${company.name} · ${company.business}` : 'A definir'}</dd>
        </div>
        {course.role && (
          <div>
            <dt>Rol</dt>
            <dd>{course.role}</dd>
          </div>
        )}
      </dl>
      {available && (
        <button
          type="button"
          onClick={() => onStart(course)}
          aria-label={`Empezar ${course.title}`}
        >
          Empezar
        </button>
      )}
    </article>
  );
}

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
