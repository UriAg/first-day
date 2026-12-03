/**
 * Cursos de Primer Día, como se muestran en el catálogo. Fuente: docs/vision.md ("Cursos y
 * empresas") y la ficha de cada guion. Los "próximamente" son candidatos de la visión.
 */

export interface Course {
  slug: string;
  title: string;
  /** Grupo del catálogo. */
  topic: string;
  /** Slug de la empresa donde pasa (src/empresas/). Sin empresa: todavía no se decidió. */
  company?: string;
  /** El puesto del usuario en esa empresa. */
  role?: string;
  /** La situación, en una línea. */
  premise: string;
  status: 'disponible' | 'proximamente';
}

export const courses: Course[] = [
  {
    slug: 'docker',
    title: 'Docker',
    topic: 'Contenedores y orquestación',
    company: 'lumen',
    role: 'Dev del equipo Plataforma',
    premise: 'Tu primer día en Lumen, operando el servidor de producción.',
    status: 'disponible',
  },
  {
    slug: 'kubernetes',
    title: 'Kubernetes',
    topic: 'Contenedores y orquestación',
    company: 'lumen',
    premise: 'Lumen creció y un servidor ya no alcanza.',
    status: 'proximamente',
  },
  {
    slug: 'arquitectura',
    title: 'Arquitectura hexagonal y SOLID',
    topic: 'Diseño de software',
    premise: 'Un backend que se volvió difícil de cambiar.',
    status: 'proximamente',
  },
];

/** Los temas en el orden en que aparecen por primera vez, con sus cursos. */
export function coursesByTopic(list: Course[] = courses): { topic: string; courses: Course[] }[] {
  const groups = new Map<string, Course[]>();
  for (const course of list)
    groups.set(course.topic, [...(groups.get(course.topic) ?? []), course]);
  return [...groups].map(([topic, items]) => ({ topic, courses: items }));
}
