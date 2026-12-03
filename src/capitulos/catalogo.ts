/**
 * Cursos de Primer Día, en el orden en que se muestran al iniciar sesión.
 * Fuente: docs/vision.md ("Universo compartido: Lumen"). Los "próximamente" son candidatos
 * de la visión: se muestran para que se entienda que la web enseña más de una cosa.
 */

export interface Course {
  slug: string;
  title: string;
  /** La situación en Lumen, en una línea. */
  premise: string;
  status: 'disponible' | 'proximamente';
}

export const courses: Course[] = [
  {
    slug: 'docker',
    title: 'Docker',
    premise: 'Tu primer día en Lumen, operando el servidor de producción.',
    status: 'disponible',
  },
  {
    slug: 'kubernetes',
    title: 'Kubernetes',
    premise: 'Lumen creció y un servidor ya no alcanza.',
    status: 'proximamente',
  },
  {
    slug: 'arquitectura',
    title: 'Arquitectura hexagonal y SOLID',
    premise: 'El backend de Lumen se volvió difícil de cambiar.',
    status: 'proximamente',
  },
];
