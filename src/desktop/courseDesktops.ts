/**
 * The available courses: what the catalog needs of each one, which is light and always there,
 * and how to load its desktop (simulators, worlds and content), which is heavy and loads on its
 * own when the course is opened. Nothing here may import a course's chapter statically.
 */
import type { ReactNode } from 'react';
import { DOCKER_ACTS, PLAYGROUND_ACT } from '../chapters/docker/actCards';
import { PLAYGROUND_ACT as SOLID_PLAYGROUND_ACT, SOLID_ACTS } from '../chapters/solid/actCards';
import type { ActChoice } from '../engine';

export interface CourseDesktop {
  /** Simulated time (UTC ms) at which the course starts. */
  start: number;
  /** Starts bringing what is heavy, while the player is still at the login screen. */
  preload?: () => void;
  /** Its Playground's clock, if it has one: where it starts, and where it was left. */
  playground?: { start: number; savedNow: () => number | undefined };
  /** Leaves the course saved at the start of an act (its place in the chapter). */
  jump: (act: number) => void;
  /** `logout` goes back to the catalog; `playground.enter` switches to the Playground. */
  render: (logout: () => void, playground: { on: boolean; enter: () => void }) => ReactNode;
}

export interface CourseEntry {
  /** Acts the catalog lets the user jump to. */
  acts: ActChoice[];
  /** The act (its place in the chapter) that opens the Playground once done, if it has one. */
  playgroundAct?: number;
  load: () => Promise<CourseDesktop>;
}

export type CourseEntries = Readonly<Record<string, CourseEntry>>;

export const COURSES: CourseEntries = {
  docker: {
    acts: DOCKER_ACTS,
    playgroundAct: PLAYGROUND_ACT,
    load: () => import('./dockerCourse').then((m) => m.dockerCourse),
  },
  solid: {
    acts: SOLID_ACTS,
    ...(SOLID_PLAYGROUND_ACT === undefined ? {} : { playgroundAct: SOLID_PLAYGROUND_ACT }),
    load: () => import('./solidCourse').then((m) => m.solidCourse),
  },
};
