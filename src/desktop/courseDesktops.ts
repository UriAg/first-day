/**
 * The desktop of each available course: its simulators, worlds and content. It is the heavy part
 * of the app, so the catalog loads it in the background (`App`) and shows first.
 */
import { createElement, type ReactNode } from 'react';
import { dockerChapter, playgroundOpen } from '../chapters/docker';
import type { EngineState } from '../engine';
import { ACT1_START } from '../chapters/docker/world/act1';
import { PLAYGROUND_START } from '../chapters/docker/world/act3';
import { DockerDesktop } from './DockerDesktop';
import { actChoices, jumpToAct, type ActChoice } from './jumpToAct';

export interface CourseDesktop {
  /** Simulated time (UTC ms) at which the course starts. */
  start: number;
  /** Where its Playground's clock starts, if it has one. */
  playgroundStart?: number;
  /** Whether a saved progress opens the Playground. */
  playgroundOpen?: (engine: EngineState<never, never>) => boolean;
  /** Acts the catalog lets the user jump to, and how to leave the course saved at one. */
  acts?: ActChoice[];
  jump?: (act: number) => void;
  /** `logout` goes back to the catalog; `playground.enter` switches to the Playground. */
  render: (logout: () => void, playground: { on: boolean; enter: () => void }) => ReactNode;
}

export type CourseDesktops = Readonly<Record<string, CourseDesktop>>;

export const DESKTOPS: CourseDesktops = {
  docker: {
    start: ACT1_START,
    playgroundStart: PLAYGROUND_START,
    playgroundOpen: (engine) => playgroundOpen(dockerChapter, engine),
    acts: actChoices(dockerChapter),
    jump: (act) => jumpToAct(dockerChapter, act),
    render: (logout, playground) =>
      createElement(DockerDesktop, {
        key: playground.on ? 'playground' : 'acts',
        onLogout: logout,
        playground: playground.on,
        onPlayground: playground.enter,
      }),
  },
};
