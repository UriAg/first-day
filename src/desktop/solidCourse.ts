/** The SOLID course's desktop, in its own chunk (`courseDesktops.ts` loads it). */
import { createElement } from 'react';
import { judgeSource, solidChapter, solidPlayground } from '../chapters/solid';
import type { CourseDesktop } from './courseDesktops';
import { jumpToAct } from './jumpToAct';
import { forgetWorkspace, loadPlayground } from './solid/savedWorkspace';
import { SolidSession } from './SolidSession';

export const solidCourse: CourseDesktop = {
  start: solidChapter.acts[0]?.initialState().now ?? 0,
  // If it fails, the desktop asks again and says so.
  preload: () => void judgeSource().catch(() => undefined),
  playground: {
    start: solidPlayground.start,
    savedNow: () => loadPlayground()?.world.now,
  },
  // The Playground's project stays.
  jump: (act) => jumpToAct(solidChapter, act, () => forgetWorkspace(solidChapter.slug)),
  render: (logout, playground) =>
    createElement(SolidSession, {
      onLogout: logout,
      playground: playground.on,
      onPlayground: playground.enter,
    }),
};
