import { useMemo, useState } from 'react';
import { courses as allCourses, offered, type Course } from '../chapters/catalog';
import { Catalog, type CourseProgress } from '../catalog/Catalog';
import { companies } from '../companies';
import { loadProgress } from '../engine';
import { COURSES, type CourseDesktop } from './courseDesktops';
import { LoginScreen } from './LoginScreen';
import { send } from './metrics/send';
import { ScreenGate } from './ScreenGate';
import { SessionNotice } from './SessionNotice';
import { ClockContext, createSimClock } from './simClock';
import { storage } from './storage';

const ACTS = Object.fromEntries(Object.entries(COURSES).map(([slug, c]) => [slug, c.acts]));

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
  // A course that was finished may have more acts now.
  const last = COURSES[slug]?.acts.at(-1)?.index ?? 0;
  return {
    act: engine.act,
    finished: engine.finished && engine.act >= last,
    actDone: engine.actDone,
  };
}

/** The course's saved progress opens its Playground: the act that opens it is done. */
function playgroundOpen(saved: CourseProgress | undefined, act: number | undefined): boolean {
  if (!saved || act === undefined) return false;
  return saved.act > act || (saved.act === act && (saved.finished || !!saved.actDone));
}

/** Without a course open, the notice of a small screen speaks of the first one there is. */
const courses = offered(allCourses, !!import.meta.env.VITE_PREVIEW);

const WORKSPACE = courses.flatMap((c) => c.workspace ?? [])[0] ?? {
  tools: 'las herramientas del trabajo',
  main: 'las ventanas',
};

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

/** The course picked in the catalog. Its desktop is there once its chunk has loaded. */
interface Opened {
  course: Course;
  playground: boolean;
  desktop?: CourseDesktop;
  failed?: boolean;
}

/**
 * First the Primer Día catalog (outside the story); picking a course turns on its company's
 * notebook. Logging out goes back to the catalog.
 */
export function App() {
  const [opened, setOpened] = useState<Opened | null>(null);
  return (
    <ScreenGate workspace={opened?.course.workspace ?? WORKSPACE}>
      {opened ? (
        <OpenCourse
          opened={opened}
          onBack={() => setOpened(null)}
          onPlayground={() => setOpened({ ...opened, playground: true })}
        />
      ) : (
        <CourseCatalog onOpen={setOpened} />
      )}
    </ScreenGate>
  );
}

function CourseCatalog({ onOpen }: { onOpen: (opened: Opened) => void }) {
  /** Its desktop loads now, not before: `act`, if the user jumps to one, is saved first. */
  const open = (course: Course, playground: boolean, act?: number) => {
    const entry = COURSES[course.slug];
    if (!entry) return;
    onOpen({ course, playground });
    entry
      .load()
      .then((desktop) => {
        if (act !== undefined) desktop.jump(act);
        onOpen({ course, playground, desktop });
        desktop.preload?.();
      })
      .catch(() => onOpen({ course, playground, failed: true }));
  };
  const saved = courses.flatMap((c) => {
    const progress = savedProgress(c.slug);
    return progress ? [[c.slug, progress] as const] : [];
  });
  return (
    <Catalog
      courses={courses}
      progress={Object.fromEntries(saved)}
      playgrounds={
        new Set(
          saved
            .filter(([slug, progress]) => playgroundOpen(progress, COURSES[slug]?.playgroundAct))
            .map(([slug]) => slug),
        )
      }
      onStart={(c) => {
        if (saved.some(([slug]) => slug === c.slug)) send(c.slug, 'resume');
        open(c, false);
      }}
      onPlayground={(c) => {
        send(c.slug, 'playground');
        open(c, true);
      }}
      acts={ACTS}
      onJump={(c, act) => open(c, false, act)}
    />
  );
}

function OpenCourse({
  opened: { course, playground, desktop, failed },
  onBack,
  onPlayground,
}: {
  opened: Opened;
  onBack: () => void;
  onPlayground: () => void;
}) {
  const company = course.company ? companies[course.company] : undefined;
  // Each course starts its own clock at its own simulated time, or where the user left it.
  // The Playground has its own clock, from its saved world or its snapshot's time.
  const clock = useMemo(() => {
    if (!desktop) return undefined;
    if (playground && desktop.playground) {
      return createSimClock(resumeAt(desktop.playground.start, desktop.playground.savedNow()));
    }
    return createSimClock(resumeAt(desktop.start, savedNow(course.slug)));
  }, [course, desktop, playground]);

  if (failed) {
    // No connection, or a page open since before the last deploy, which asks for a file that is
    // no longer there: loading the page again gets the current one.
    return (
      <SessionNotice
        title="No pudimos abrir el curso"
        actions={[
          { label: 'Recargar la página', onClick: () => window.location.reload() },
          { label: 'Volver al catálogo', onClick: onBack },
        ]}
      >
        Puede ser la conexión, o que haya salido una versión nueva mientras tenías la página
        abierta. Tu progreso está guardado.
      </SessionNotice>
    );
  }
  if (!company || !desktop || !clock) {
    return (
      <main className="loading" aria-busy="true">
        <p>Encendiendo la notebook{company ? ` de ${company.name}` : ''}…</p>
      </main>
    );
  }
  return (
    <ClockContext value={clock}>
      <LoginScreen key={course.slug} user={company.user} machine={company.machine} onBack={onBack}>
        {desktop.render(onBack, { on: playground, enter: onPlayground })}
      </LoginScreen>
    </ClockContext>
  );
}
