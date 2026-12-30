import { useEffect, useMemo, useState } from 'react';
import { courses, type Course } from '../chapters/catalog';
import { Catalog, type CourseProgress } from '../catalog/Catalog';
import { companies } from '../companies';
import { loadProgress } from '../engine';
import type { CourseDesktop, CourseDesktops } from './courseDesktops';
import { loadPlayground, PLAYGROUND_SLUG } from './serverState';
import { LoginScreen } from './LoginScreen';
import { send } from './metrics/send';
import { ClockContext, createSimClock } from './simClock';
import { storage } from './storage';

/** Saved simulated time of a course, so the clock goes on where it was left. */
function savedNow(slug: string): number | undefined {
  const store = storage();
  if (!store) return undefined;
  const loaded = loadProgress(store, slug);
  return loaded.status === 'ok' ? loaded.progress.now : undefined;
}

/** Where a course was left: its act and whether every act closed. */
function savedProgress(slug: string): CourseProgress | undefined {
  const store = storage();
  if (!store) return undefined;
  const loaded = loadProgress(store, slug);
  if (loaded.status !== 'ok') return undefined;
  const engine = loaded.progress.engine;
  return { act: engine.act, finished: engine.finished, actDone: engine.actDone };
}

/** The course's saved progress opens its Playground (by default, once every act is done). */
function playgroundOpen(slug: string, open?: CourseDesktop['playgroundOpen']): boolean {
  const store = storage();
  if (!store) return false;
  const loaded = loadProgress(store, slug);
  if (loaded.status !== 'ok') return false;
  const engine = loaded.progress.engine;
  return open ? open(engine as never) : engine.finished;
}

/**
 * Where the clock starts again. The world is rebuilt from the act's snapshot and simulates the
 * time in between, so a saved time that does not fit the course (before it starts, or more than
 * a month later: a broken save) starts at the beginning instead. A course's story spans days
 * (Lumen's, ten).
 */
function resumeAt(start: number, saved: number | undefined): number {
  const MONTH = 31 * 24 * 60 * 60 * 1000;
  return saved !== undefined && saved >= start && saved - start <= MONTH ? saved : start;
}

/**
 * First the Primer Día catalog (outside the story); picking a course turns on its company's
 * notebook. Logging out goes back to the catalog.
 */
export function App({ desktops: given }: { desktops?: CourseDesktops } = {}) {
  const [course, setCourse] = useState<Course | null>(null);
  const [playground, setPlayground] = useState(false);
  // The courses' desktops are the heavy part: the catalog shows while they load.
  const [desktops, setDesktops] = useState<CourseDesktops | undefined>(given);
  useEffect(() => {
    if (desktops) return;
    let live = true;
    void import('./courseDesktops').then((m) => {
      if (live) setDesktops(m.DESKTOPS);
    });
    return () => {
      live = false;
    };
  }, [desktops]);
  const company = course?.company ? companies[course.company] : undefined;
  const desktop = course ? desktops?.[course.slug] : undefined;
  // Each course starts its own clock at its own simulated time, or where the user left it.
  // The Playground has its own clock, from its saved server or its snapshot's time.
  const clock = useMemo(() => {
    if (!course || !desktop) return undefined;
    if (playground && desktop.playgroundStart !== undefined) {
      const saved = loadPlayground(PLAYGROUND_SLUG)?.world.now;
      return createSimClock(resumeAt(desktop.playgroundStart, saved));
    }
    return createSimClock(resumeAt(desktop.start, savedNow(course.slug)));
  }, [course, desktop, playground]);

  if (course && company && !desktops) {
    return (
      <main className="loading" aria-busy="true">
        <p>Encendiendo la notebook de {company.name}…</p>
      </main>
    );
  }

  if (!course || !company || !desktop || !clock) {
    const progress = Object.fromEntries(
      courses.flatMap((c) => {
        const saved = savedProgress(c.slug);
        return saved ? [[c.slug, saved] as const] : [];
      }),
    );
    const playgrounds = new Set(
      courses
        .filter((c) => {
          const d = desktops?.[c.slug];
          return d?.playgroundStart !== undefined && playgroundOpen(c.slug, d.playgroundOpen);
        })
        .map((c) => c.slug),
    );
    const acts = Object.fromEntries(
      courses.flatMap((c) => {
        const choices = desktops?.[c.slug]?.acts;
        return choices ? [[c.slug, choices] as const] : [];
      }),
    );
    return (
      <Catalog
        courses={courses}
        progress={progress}
        playgrounds={playgrounds}
        onStart={(c) => {
          if (progress[c.slug]) send(c.slug, 'resume');
          setPlayground(false);
          setCourse(c);
        }}
        onPlayground={(c) => {
          send(c.slug, 'playground');
          setPlayground(true);
          setCourse(c);
        }}
        acts={acts}
        onJump={(c, act) => {
          desktops?.[c.slug]?.jump?.(act);
          setPlayground(false);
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
