/** The Docker course's desktop, in its own chunk (`courseDesktops.ts` loads it). */
import { createElement } from 'react';
import { dockerChapter } from '../chapters/docker';
import { ACT1_START } from '../chapters/docker/world/act1';
import { PLAYGROUND_START } from '../chapters/docker/world/act3';
import type { CourseDesktop } from './courseDesktops';
import { DockerSession } from './DockerSession';
import { jumpToAct } from './jumpToAct';
import { forgetServer, loadPlayground, PLAYGROUND_SLUG, stagingSlugOf } from './serverState';

/** Both servers' saved state (the Playground's stays). */
function forgetServers(): void {
  forgetServer(dockerChapter.slug);
  forgetServer(stagingSlugOf(dockerChapter.slug));
}

export const dockerCourse: CourseDesktop = {
  start: ACT1_START,
  playground: {
    start: PLAYGROUND_START,
    savedNow: () => loadPlayground(PLAYGROUND_SLUG)?.world.now,
  },
  jump: (act) => jumpToAct(dockerChapter, act, forgetServers),
  render: (logout, playground) =>
    createElement(DockerSession, {
      onLogout: logout,
      playground: playground.on,
      onPlayground: playground.enter,
    }),
};
