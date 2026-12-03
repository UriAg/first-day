import { useState, type ReactNode } from 'react';
import { courses, type Course } from '../capitulos/catalogo';
import { Catalogo } from '../catalogo/Catalogo';
import { companies } from '../empresas';
import { EscritorioDocker } from './EscritorioDocker';
import { Sesion } from './Sesion';

/** El escritorio de cada curso disponible. `logout` vuelve al catálogo. */
const DESKTOPS: Record<string, (logout: () => void) => ReactNode> = {
  docker: (logout) => <EscritorioDocker onLogout={logout} />,
};

/**
 * Primero el catálogo de Primer Día (fuera de la historia); al elegir un curso se prende la
 * notebook de su empresa. Cerrar sesión vuelve al catálogo.
 */
export function App() {
  const [course, setCourse] = useState<Course | null>(null);
  const company = course?.company ? companies[course.company] : undefined;
  const desktop = course ? DESKTOPS[course.slug] : undefined;

  if (!course || !company || !desktop) return <Catalogo courses={courses} onStart={setCourse} />;

  const back = () => setCourse(null);
  return (
    <Sesion key={course.slug} user={company.user} machine={company.machine} onBack={back}>
      {desktop(back)}
    </Sesion>
  );
}
