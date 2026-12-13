/**
 * Primer Día courses, as shown in the catalog. Source: docs/vision.md ("Cursos y empresas")
 * and each script's course card. Courses marked "soon" are candidates from the vision.
 */

export interface Course {
  slug: string;
  title: string;
  /** Catalog group (shown in Spanish). */
  topic: string;
  /** Slug of the company where it happens (src/companies/). No company: not decided yet. */
  company?: string;
  /** The user's job at that company. */
  role?: string;
  /** The situation, in one line. */
  premise: string;
  status: 'available' | 'soon';
}

export const courses: Course[] = [
  {
    slug: 'docker',
    title: 'Docker',
    topic: 'Contenedores y orquestación',
    company: 'lumen',
    role: 'Dev del equipo Plataforma',
    premise:
      'Tu primera semana en Lumen, a cargo del servidor de producción: de mirar qué corre a deployar, cuidar los datos y apagar incendios.',
    status: 'available',
  },
  {
    slug: 'kubernetes',
    title: 'Kubernetes',
    topic: 'Contenedores y orquestación',
    company: 'lumen',
    premise: 'Lumen creció y un servidor ya no alcanza.',
    status: 'soon',
  },
  {
    slug: 'arquitectura',
    title: 'Arquitectura hexagonal y SOLID',
    topic: 'Diseño de software',
    premise: 'Un backend que se volvió difícil de cambiar.',
    status: 'soon',
  },
];

/** Topics in order of first appearance, with their courses. */
export function coursesByTopic(list: Course[] = courses): { topic: string; courses: Course[] }[] {
  const groups = new Map<string, Course[]>();
  for (const course of list)
    groups.set(course.topic, [...(groups.get(course.topic) ?? []), course]);
  return [...groups].map(([topic, items]) => ({ topic, courses: items }));
}
