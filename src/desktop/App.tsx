import { useMemo, useState, type ReactNode } from 'react';
import { courses, type Course } from '../chapters/catalog';
import { Catalog } from '../catalog/Catalog';
import { companies } from '../companies';
import { ACT1_START } from '../chapters/docker/world/act1';
import { PLAYGROUND_START } from '../chapters/docker/world/act3';
import { loadProgress } from '../engine';
import { DockerDesktop } from './DockerDesktop';
import { loadServer, PLAYGROUND_SLUG } from './serverState';
import { LoginScreen } from './LoginScreen';
import { ClockContext, createSimClock } from './simClock';
import { storage } from './storage';

interface CourseDesktop {
  /** Simulated time (UTC ms) at which the course starts. */
  start: number;
  /** Where its Playground's clock starts, if it has one. */
  playgroundStart?: number;
  /** `logout` goes back to the catalog; `enterPlayground` switches to the Playground. */
  render: (logout: () => void, playground: { on: boolean; enter: () => void }) => ReactNode;
}

/** The desktop of each available course. */
const DESKTOPS: Record<string, CourseDesktop> = {
  docker: {
    start: ACT1_START,
    playgroundStart: PLAYGROUND_START,
    render: (logout, playground) => (
      <DockerDesktop
        key={playground.on ? 'playground' : 'acts'}
        onLogout={logout}
        playground={playground.on}
        onPlayground={playground.enter}
      />
    ),
  },
};

/** Saved simulated time of a course, so the clock goes on where it was left. */
function savedNow(slug: string): number | undefined {
  const store = storage();
  if (!store) return undefined;
  const loaded = loadProgress(store, slug);
  return loaded.status === 'ok' ? loaded.progress.now : undefined;
}

/** The course's acts are all done: its Playground is open. */
function finished(slug: string): boolean {
  const store = storage();
  if (!store) return false;
  const loaded = loadProgress(store, slug);
  return loaded.status === 'ok' && loaded.progress.engine.finished;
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
  const [playground, setPlayground] = useState(false);
  const company = course?.company ? companies[course.company] : undefined;
  const desktop = course ? DESKTOPS[course.slug] : undefined;
  // Each course starts its own clock at its own simulated time, or where the user left it.
  // The Playground has its own clock, from its saved server or its snapshot's time.
  const clock = useMemo(() => {
    if (!course || !desktop) return undefined;
    if (playground && desktop.playgroundStart !== undefined) {
      const saved = loadServer(PLAYGROUND_SLUG, 0, Number.MAX_SAFE_INTEGER)?.world.now;
      return createSimClock(resumeAt(desktop.playgroundStart, saved));
    }
    return createSimClock(resumeAt(desktop.start, savedNow(course.slug)));
  }, [course, desktop, playground]);

  if (!course || !company || !desktop || !clock) {
    const started = new Set(
      courses.filter((c) => savedNow(c.slug) !== undefined).map((c) => c.slug),
    );
    const playgrounds = new Set(
      courses
        .filter((c) => DESKTOPS[c.slug]?.playgroundStart && finished(c.slug))
        .map((c) => c.slug),
    );
    return (
      <Catalog
        courses={courses}
        started={started}
        playgrounds={playgrounds}
        onStart={(c) => {
          setPlayground(false);
          setCourse(c);
        }}
        onPlayground={(c) => {
          setPlayground(true);
          setCourse(c);
        }}
      />
    );
  }

  const back = () => {
    setCourse(null);
    setPlayground(false);
  };
  return (
    <ClockContext value={clock}>
      <LoginScreen key={course.slug} user={company.user} machine={company.machine} onBack={back}>
        {desktop.render(back, { on: playground, enter: () => setPlayground(true) })}
      </LoginScreen>
    </ClockContext>
  );
}
