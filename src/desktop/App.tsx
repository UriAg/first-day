import { useMemo, useState, type ReactNode } from 'react';
import { courses, type Course } from '../chapters/catalog';
import { Catalog } from '../catalog/Catalog';
import { companies } from '../companies';
import { ACT1_START } from '../chapters/docker/world/act1';
import { loadProgress } from '../engine';
import { DockerDesktop } from './DockerDesktop';
import { LoginScreen } from './LoginScreen';
import { ClockContext, createSimClock } from './simClock';
import { storage } from './storage';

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

/** Saved simulated time of a course, so the clock goes on where it was left. */
function savedNow(slug: string): number | undefined {
  const store = storage();
  if (!store) return undefined;
  const loaded = loadProgress(store, slug);
  return loaded.status === 'ok' ? loaded.progress.now : undefined;
}

/**
 * Where the clock starts again. The world is rebuilt from the act's snapshot and simulates the
 * time in between, so a saved time that does not fit the course (before it starts, or more than
 * a week later: a broken save) starts at the beginning instead.
 */
function resumeAt(start: number, saved: number | undefined): number {
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  return saved !== undefined && saved >= start && saved - start <= WEEK ? saved : start;
}

/**
 * First the Primer Día catalog (outside the story); picking a course turns on its company's
 * notebook. Logging out goes back to the catalog.
 */
export function App() {
  const [course, setCourse] = useState<Course | null>(null);
  const company = course?.company ? companies[course.company] : undefined;
  const desktop = course ? DESKTOPS[course.slug] : undefined;
  // Each course starts its own clock at its own simulated time, or where the user left it.
  const clock = useMemo(
    () =>
      course && desktop
        ? createSimClock(resumeAt(desktop.start, savedNow(course.slug)))
        : undefined,
    [course, desktop],
  );

  if (!course || !company || !desktop || !clock) {
    const started = new Set(
      courses.filter((c) => savedNow(c.slug) !== undefined).map((c) => c.slug),
    );
    return <Catalog courses={courses} started={started} onStart={setCourse} />;
  }

  const back = () => setCourse(null);
  return (
    <ClockContext value={clock}>
      <LoginScreen key={course.slug} user={company.user} machine={company.machine} onBack={back}>
        {desktop.render(back)}
      </LoginScreen>
    </ClockContext>
  );
}
