/**
 * The Playground after Act 9 (script, section 12, "The Playground after Act 9"; D175, D190):
 * prod-01 and staging-01 as Act 9's canonical path leaves them, pinned at Thursday 18 December,
 * 16:30. recos runs the fix (`f2d7a60`) with its ceiling, like web, api and worker; the database
 * and Redis still wait for tonight's (D191).
 */
import { advance, run, type Machine } from '../../../simulators/docker';
import type { ShellState } from '../../../simulators/shell';
import type { RemoteHost } from '../../../simulators/ssh';
import { at } from './base';
import { CLONE } from './clone';
import { PUSH_BOUNDED, applyEffect, applyWorldEffect } from './effects';
import { registerServerFiles } from './files';
import { STAGING_01, flatten, registerStaging } from './act6';
import { act9Prod, act9Staging, STAGING9_LAST_LOGIN } from './act9';

/** Thursday 18 December, 16:30:00. */
export const PLAYGROUND9_START = at(18, 16, 30);
export const PLAYGROUND9_ID = 'playground-act9';

/** Act 9's canonical path (section 12): the times of its steps. */
// script gap: only the end (16:30) is given; the steps follow each mission's estimated length.
export const ACT9_END = {
  cap: at(18, 15, 30),
  edit: at(18, 15, 40),
  limits: at(18, 15, 42),
  push: at(18, 15, 50),
  pull: at(18, 15, 55),
  build: at(18, 15, 56),
  deploy: at(18, 15, 58),
};

const to = (m: Machine, t: number): Machine =>
  t > m.world.now ? advance(m, t - m.world.now).machine : m;

const sh = (m: Machine, line: string): Machine => run(m, line, {}, { tty: false }).machine;

function effect(m: Machine, id: string): Machine {
  return {
    ...m,
    world: applyWorldEffect(m.world, id),
    host: { ...m.host, fs: applyEffect(m.host.fs, id, m.world.now) },
  };
}

const fresh = (shell: ShellState, sudoer: boolean): ShellState => ({
  ...shell,
  cwd: shell.home,
  history: [],
  umask: '002',
  env: { ...shell.env, PWD: shell.home },
  sudoer,
});

function playground9Machine(): Machine {
  // M9.3: recos capped on the spot.
  let m = sh(
    to(act9Prod(), ACT9_END.cap),
    'docker update --memory 512m --memory-swap 512m lumen-recos',
  );
  // M9.4: the limits in the file (Lucía's and the user's), applied to the four stateless services.
  m = effect(to(m, ACT9_END.edit), 'compose.mem-limits');
  // The database's line, the user's (D242): in the file, applied at its next recreation.
  m = effect(m, 'compose.db-mem-limit');
  m = sh(to(m, ACT9_END.limits), 'cd /srv/lumen');
  m = sh(m, 'docker compose up -d --no-deps web api worker recos');
  // The challenge: Nico's fix, built with its commit and deployed.
  m = effect(to(m, ACT9_END.push), PUSH_BOUNDED);
  m = sh(to(m, ACT9_END.pull), `cd ${CLONE}`);
  m = sh(m, 'git pull');
  m = sh(to(m, ACT9_END.build), `cd ${CLONE}/recos`);
  m = sh(m, 'docker build -t lumen-recos:f2d7a60 .');
  m = effect(to(m, ACT9_END.deploy), 'compose.recos-f2d7a60');
  m = sh(m, 'cd /srv/lumen');
  m = sh(m, 'docker compose up -d recos');
  m = to(m, PLAYGROUND9_START);
  return { ...m, host: fresh(m.host, true) };
}

let prodCache: Machine | undefined;
export const playground9Prod = (): Machine => (prodCache ??= playground9Machine());
registerServerFiles(PLAYGROUND9_ID, () => flatten(playground9Prod().host.fs));

let stagingCache: Machine | undefined;
/** staging-01 for the Playground: as Act 9 found it, at 16:30 (it resets with prod-01). */
export const playground9Staging = (): Machine =>
  (stagingCache ??= (() => {
    const m = to(act9Staging(), PLAYGROUND9_START);
    return { ...m, host: fresh(m.host, false) };
  })());

export const playground9StagingHost = (): RemoteHost => ({
  server: STAGING_01,
  machine: playground9Staging(),
  lastLogin: STAGING9_LAST_LOGIN,
});

registerStaging(PLAYGROUND9_ID, playground9StagingHost);
