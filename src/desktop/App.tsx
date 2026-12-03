import { useMemo, useState, type ReactNode } from 'react';
import { courses, type Course } from '../chapters/catalog';
import { Catalog } from '../catalog/Catalog';
import { companies } from '../companies';
import { ACT1_START } from '../chapters/docker/world/act1';
import { DockerDesktop } from './DockerDesktop';
import { LoginScreen } from './LoginScreen';
import { ClockContext, createSimClock } from './simClock';

interface CourseDesktop {
  /** Simulated time (UTC ms) at which the course starts. */
  start: number;
  /** `logout` goes back to the catalog. */
  render: (logout: () => void) => ReactNode;
}

/** The desktop of each available course. */
const DESKTOPS: Record<string, CourseDesktop> = {
  docker: { start: ACT1_START, render: (logout) => <DockerDesktop onLogout={logout} /> },
};

/**
 * First the Primer Día catalog (outside the story); picking a course turns on its company's
 * notebook. Logging out goes back to the catalog.
 */
export function App() {
  const [course, setCourse] = useState<Course | null>(null);
  const company = course?.company ? companies[course.company] : undefined;
  const desktop = course ? DESKTOPS[course.slug] : undefined;
  // Each course starts its own clock at its own simulated time.
  const clock = useMemo(() => (desktop ? createSimClock(desktop.start) : undefined), [desktop]);

  if (!course || !company || !desktop || !clock)
    return <Catalog courses={courses} onStart={setCourse} />;

  const back = () => setCourse(null);
  return (
    <ClockContext value={clock}>
      <LoginScreen key={course.slug} user={company.user} machine={company.machine} onBack={back}>
        {desktop.render(back)}
      </LoginScreen>
    </ClockContext>
  );
}
