import { useState, type ReactNode } from 'react';
import { courses, type Course } from '../chapters/catalog';
import { Catalog } from '../catalog/Catalog';
import { companies } from '../companies';
import { DockerDesktop } from './DockerDesktop';
import { LoginScreen } from './LoginScreen';

/** The desktop of each available course. `logout` goes back to the catalog. */
const DESKTOPS: Record<string, (logout: () => void) => ReactNode> = {
  docker: (logout) => <DockerDesktop onLogout={logout} />,
};

/**
 * First the Primer Día catalog (outside the story); picking a course turns on its company's
 * notebook. Logging out goes back to the catalog.
 */
export function App() {
  const [course, setCourse] = useState<Course | null>(null);
  const company = course?.company ? companies[course.company] : undefined;
  const desktop = course ? DESKTOPS[course.slug] : undefined;

  if (!course || !company || !desktop) return <Catalog courses={courses} onStart={setCourse} />;

  const back = () => setCourse(null);
  return (
    <LoginScreen key={course.slug} user={company.user} machine={company.machine} onBack={back}>
      {desktop(back)}
    </LoginScreen>
  );
}
