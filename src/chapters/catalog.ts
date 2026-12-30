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
  /** `preview`: built and not published yet. Offered only outside production (`offered`). */
  status: 'available' | 'preview' | 'soon';
  /** Offers whoever already knows the subject to skip the first act: "Ya uso Docker". */
  known?: string;
  /** The heading of what an act uses most (`ActPreview.uses`): "Comandos que vas a usar". */
  usesTitle?: string;
  /**
   * What the user works with, for the notice of a screen that is too small: what the course puts
   * in front of them ("una terminal y un editor") and the window that has to fit ("la Terminal").
   */
  workspace?: { tools: string; main: string };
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
    known: 'Ya uso Docker',
    usesTitle: 'Comandos que vas a usar',
    workspace: { tools: 'una terminal y un editor', main: 'la Terminal' },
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
    slug: 'solid',
    title: 'SOLID',
    topic: 'Diseño de software',
    company: 'lumen',
    role: 'Dev del equipo API',
    premise:
      'Entrás al equipo que cobra. Cambiás código de verdad, te lo revisan y el ticket siguiente cae sobre lo que dejaste.',
    status: 'preview',
    known: 'Ya escribo TypeScript',
    usesTitle: 'Lo que vas a usar en el código',
    workspace: { tools: 'un editor de código', main: 'el Editor' },
  },
  {
    slug: 'arquitectura',
    title: 'Arquitectura hexagonal',
    topic: 'Diseño de software',
    premise: 'Un backend atado a todo lo que usa.',
    status: 'soon',
  },
];

/** The catalog as this build shows it: courses in preview open only where previews are on. */
export function offered(list: Course[], previews: boolean): Course[] {
  return list.map((course) =>
    course.status === 'preview'
      ? { ...course, status: previews ? ('available' as const) : ('soon' as const) }
      : course,
  );
}

/** Topics in order of first appearance, with their courses. */
export function coursesByTopic(list: Course[] = courses): { topic: string; courses: Course[] }[] {
  const groups = new Map<string, Course[]>();
  for (const course of list)
    groups.set(course.topic, [...(groups.get(course.topic) ?? []), course]);
  return [...groups].map(([topic, items]) => ({ topic, courses: items }));
}
