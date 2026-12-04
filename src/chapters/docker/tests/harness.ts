/**
 * Scenario harness: a real workstation (the notebook, `ssh` to prod-01 with the Act 1 world)
 * driven together with the mission engine, as the desktop does it.
 */
import {
  answer,
  blocked,
  createEngine,
  currentMission,
  guard,
  observe,
  pendingQuestion,
  type EngineState,
} from '../../../engine';
import { createMachine, worldRequest, type DockerWorld } from '../../../simulators/docker';
import { createFS, createShell } from '../../../simulators/shell';
import {
  createWorkstation,
  interrupt,
  isStreaming,
  run,
  type Workstation,
} from '../../../simulators/ssh';
import { lumenBehaviors } from '../apps/lumen';
import type { DesktopEvent, LumenEvent } from '../events';
import { dockerChapter } from '../index';
import { WIKI_ONBOARDING_URL } from '../wiki';
import { act1World } from '../world/act1';
import { baseDirs, baseFiles, baseMeta } from '../world/files';
import {
  LAST_LOGIN,
  NOTEBOOK_ADDRESS,
  NOTEBOOK_HOST,
  PROD_01,
  notebookDirs,
  notebookFiles,
  notebookMeta,
} from '../world/notebook';

export type State = EngineState<DockerWorld, LumenEvent>;

export interface Play {
  ws: Workstation;
  state: State;
  /** What the last line printed (or the guard's notice). */
  output: string;
  exitCode: number;
}

export function workstation(world: DockerWorld = act1World()): Workstation {
  const shell = (host: string, files: Record<string, string>, dirs: string[], meta = {}) =>
    createShell({ user: 'dev', host, home: '/home/dev', fs: createFS(files, dirs, meta) });
  return createWorkstation(
    shell(NOTEBOOK_HOST, notebookFiles, notebookDirs, notebookMeta),
    createMachine(shell('prod-01', baseFiles, baseDirs, baseMeta), world, lumenBehaviors),
    PROD_01,
    LAST_LOGIN,
    NOTEBOOK_ADDRESS,
  );
}

export const start = (): Play => ({
  ws: workstation(),
  state: createEngine(dockerChapter),
  output: '',
  exitCode: 0,
});

/** A line typed in the Terminal: the guards first, as the desktop does, then the simulator. */
export function sh(play: Play, line: string): Play {
  const stop = guard(dockerChapter, play.state, play.ws.remote.world, line);
  if (stop) {
    return {
      ...play,
      state: blocked(play.state, stop.say),
      output: stop.notice ?? '',
      exitCode: 1,
    };
  }
  // A `logs -f` holds this Terminal: the user presses Ctrl+C before typing.
  const ws = isStreaming(play.ws) ? interrupt(play.ws) : play.ws;
  const result = run(ws, line);
  return {
    ws: result.workstation,
    state: observe(dockerChapter, play.state, result.workstation.remote.world, result.events),
    output: result.output.map((c) => c.text).join(''),
    exitCode: result.exitCode,
  };
}

/** Events from the desktop (Charla read, the Wiki, a Primer Día tab…). */
export const desk = (play: Play, ...events: (DesktopEvent | LumenEvent)[]): Play => ({
  ...play,
  state: observe(dockerChapter, play.state, play.ws.remote.world, events),
});

/** The Browser loads a page of the store (it reaches lumen-web, which proxies /api/ to api). */
export function browse(play: Play, ...paths: string[]): Play {
  let next = play;
  for (const path of paths) {
    const result = worldRequest(next.ws.remote.world, lumenBehaviors, 80, {
      method: 'GET',
      path,
      client: { address: NOTEBOOK_ADDRESS, agent: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64)' },
    });
    const ws = { ...next.ws, remote: { ...next.ws.remote, world: result.world } };
    next = { ...next, ws, state: observe(dockerChapter, next.state, result.world, result.events) };
  }
  return desk(next, { type: 'browser.visit', url: 'https://lumen.example' });
}

/** A second Terminal window: its own notebook shell and ssh session, the same prod-01. */
export function otherTerminal(play: Play, ...lines: string[]): Play {
  let other: Play = { ...play, ws: workstation(play.ws.remote.world) };
  for (const line of lines) other = sh(other, line);
  return {
    ...other,
    ws: { ...play.ws, remote: { ...play.ws.remote, world: other.ws.remote.world } },
  };
}

export const reply = (play: Play, questionId: string, optionId: string): Play => ({
  ...play,
  state: answer(dockerChapter, play.state, play.ws.remote.world, questionId, optionId),
});

/** Lines of the chat since `since` (a transcript length). */
export const saidSince = (play: Play, since: number): string[] =>
  play.state.transcript
    .slice(since)
    .flatMap((e) => (e.kind === 'message' && e.from !== 'me' ? [e.text] : []));

export const missionId = (play: Play): string | undefined =>
  currentMission(dockerChapter, play.state)?.id;

export const pending = (play: Play) =>
  pendingQuestion(dockerChapter, play.state, play.ws.remote.world);

/** An action of a path: a Terminal line, an answer, a desktop event or a store visit. */
export type Action =
  | string
  | { answer: [string, string] }
  | { desk: DesktopEvent }
  | { browse: string[] }
  | { other: string[] };

export function act(play: Play, action: Action): Play {
  if (typeof action === 'string') return sh(play, action);
  if ('answer' in action) return reply(play, ...action.answer);
  if ('desk' in action) return desk(play, action.desk);
  if ('browse' in action) return browse(play, ...action.browse);
  return otherTerminal(play, ...action.other);
}

export const playAll = (play: Play, actions: Action[]): Play => actions.reduce(act, play);

/** The expected path of each mission, as the script gives it. */
export const EXPECTED: Record<string, Action[]> = {
  'P.1': [
    { desk: { type: 'chat.caughtUp' } },
    { desk: { type: 'wiki.read', url: WIKI_ONBOARDING_URL } },
    'help',
    'ssh prod-01',
    { desk: { type: 'guide.tab', tab: 'manual' } },
  ],
  'P.2': [{ answer: ['p-ready', 'yes'] }],
  'M1.1': ['docker ps', { answer: ['m11-running', '5'] }],
  'M1.2': ['docker ps -a', { answer: ['m12-broken', 'no-exit-0'] }],
  'M1.3': ['docker images', { answer: ['m13-version', '4f2a91c'] }],
  'M1.4': [
    'docker inspect lumen-api',
    "docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-api",
    { answer: ['m14-policy', 'unless-stopped'] },
    "docker inspect -f '{{.State.Health.Status}}' lumen-api",
    { answer: ['m14-health', 'healthy'] },
  ],
  'M1.5': [
    'docker logs lumen-api --tail 20',
    'docker logs -f lumen-api',
    { browse: ['/', '/api/products'] },
  ],
  'M1.6': [
    'docker exec lumen-api printenv',
    { answer: ['m16-db-host', 'db'] },
    { answer: ['m16-why', 'own-localhost'] },
  ],
  'M1.7': [
    "docker inspect -f '{{json .Config.Labels}}' lumen-api",
    'cd /srv/lumen',
    'cat compose.yaml',
    'docker compose ps',
  ],
  'M1.challenge': [
    'docker inspect lumen-worker',
    { answer: ['r-worker', '4f2a91c-unless-stopped'] },
    'docker ps',
    { answer: ['r-untouched', 'redis-db'] },
    'docker images',
    { answer: ['r-unused', '9c1d2e0'] },
  ],
};

const ORDER = Object.keys(EXPECTED);

/**
 * A play positioned at the start of a mission, every previous one done by its expected path
 * (or by the path given in `paths`).
 */
export function reach(id: string, paths: Record<string, Action[]> = {}): Play {
  let play = start();
  for (const mission of ORDER) {
    if (mission === id) break;
    play = playAll(play, paths[mission] ?? EXPECTED[mission] ?? []);
  }
  if (missionId(play) !== id) throw new Error(`expected to be at ${id}, at ${missionId(play)}`);
  return play;
}
