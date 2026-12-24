/**
 * Scenario harness: a real workstation (the notebook, `ssh` to prod-01 with an act's world)
 * driven together with the mission engine, as the desktop does it: guards before a line runs,
 * the line's events, then what the Terminal showed; the world effects of the transcript applied
 * to the server's files; the clock ticking every second; purchases from the Browser's store.
 */
import {
  answer,
  blocked,
  createEngine,
  currentMission,
  guard,
  observe,
  pendingQuestion,
  startAct,
  type EngineState,
} from '../../../engine';
import {
  advance as advanceMachine,
  cancelQuestion,
  createMachine,
  pendingQuestion as machineQuestion,
  worldRequest,
  type DockerWorld,
  type SimEvent,
} from '../../../simulators/docker';
import { createFS, createShell } from '../../../simulators/shell';
import {
  activeMachine,
  closeEditor,
  createWorkstation,
  editing,
  interrupt,
  isStreaming,
  machineOf,
  poll,
  run,
  saveEditor,
  withMachine,
  type Workstation,
} from '../../../simulators/ssh';
import { STAGING, lumenView } from '../acts/servers';
import type { OutputChunk } from '../../../simulators/shell';
import { lumenBuildHooks } from '../apps/build';
import { lumenBehaviors } from '../apps/lumen';
import type { DesktopEvent, LumenEvent } from '../events';
import { dockerChapter } from '../index';
import { WIKI_ONBOARDING_URL } from '../wiki';
import { act1World } from '../world/act1';
import { act2World } from '../world/act2';
import { act3World } from '../world/act3';
import { browseServer, storeProduct } from '../browser';
import { act4World, act5World } from '../world/act4';
import {
  ENV_PATH,
  WORLD_EFFECTS,
  addLogging,
  addMemLimits,
  applyEffect,
  applyWorldEffect,
  setRecosImage,
} from '../world/effects';
import { act6Prod, applyStagingEffect, isStagingEffect, stagingHost } from '../world/act6';
import { act7Prod, staging7Host } from '../world/act7';
import {
  PLAYGROUND8_ID,
  act8Prod,
  playground8Prod,
  playground8StagingHost,
  staging8Host,
} from '../world/act8';
import { act9Prod, staging9Host } from '../world/act9';
import { serverFiles } from '../world/files';
import {
  LAST_LOGIN,
  NOTEBOOK_ADDRESS,
  NOTEBOOK_HOST,
  PROD_01,
  lastLoginOf,
  notebookDirs,
  notebookFiles,
  notebookFilesWithStaging,
  notebookMeta,
} from '../world/notebook';

export type State = EngineState<DockerWorld, LumenEvent>;

export interface Play {
  ws: Workstation;
  state: State;
  /** What the last line printed (or the guard's notice). */
  output: string;
  exitCode: number;
  /** The last transcript entry whose world effect was applied to the server's files. */
  appliedSeq?: number;
}

export function workstation(world: DockerWorld = act1World(), actId = 'act1'): Workstation {
  const shell = (host: string, files: Record<string, string>, dirs: string[], meta = {}) =>
    createShell({ user: 'dev', host, home: '/home/dev', fs: createFS(files, dirs, meta) });
  const server = serverFiles(actId);
  return createWorkstation(
    shell(NOTEBOOK_HOST, notebookFiles, notebookDirs, notebookMeta),
    createMachine(
      // Ubuntu: `dev`'s umask is 002.
      { ...shell('prod-01', server.files, server.dirs, server.meta), umask: '002' },
      world,
      lumenBehaviors,
      lumenBuildHooks,
    ),
    PROD_01,
    LAST_LOGIN,
    NOTEBOOK_ADDRESS,
  );
}

/**
 * The transcript's world effects not applied yet go to the server's files, at the server's time
 * (Lucía edits `.env` when a trigger fires, before her first line).
 */
function withEffects(play: Play): Play {
  let ws = play.ws;
  let applied = play.appliedSeq ?? 0;
  for (const entry of play.state.transcript) {
    if (entry.kind !== 'effect' || entry.seq <= applied) continue;
    applied = entry.seq;
    const staging = machineOf(ws, STAGING);
    if (isStagingEffect(entry.effect)) {
      if (staging)
        ws = syncClocks(withMachine(ws, STAGING, applyStagingEffect(staging, entry.effect))).ws;
      continue;
    }
    const host = ws.remote.host;
    const fs = applyEffect(host.fs, entry.effect, ws.remote.world.now);
    const world = applyWorldEffect(ws.remote.world, entry.effect);
    ws = { ...ws, remote: { ...ws.remote, world, host: { ...host, fs } } };
  }
  return applied === (play.appliedSeq ?? 0) ? play : { ...play, ws, appliedSeq: applied };
}

export const start = (): Play => ({
  ws: workstation(),
  state: createEngine(dockerChapter),
  output: '',
  exitCode: 0,
});

/** Act 2 from its snapshot, as a user who jumps straight to it (the Terminal on the notebook). */
export const startAct2 = (): Play =>
  withEffects({
    ws: workstation(act2World(), 'act2'),
    state: startAct(dockerChapter, createEngine(dockerChapter), 2),
    output: '',
    exitCode: 0,
  });

/** What the Terminal showed: the desktop reports it after the line (or a stream's new lines). */
const showed = (play: Play, line: string | null, output: OutputChunk[]): Play =>
  output.length === 0
    ? play
    : {
        ...play,
        state: observe(dockerChapter, play.state, lumenView(play.ws), [
          {
            type: 'terminal.output',
            line,
            chunks: output.map((c) => ({ stream: c.stream, text: c.text })),
          },
        ]),
      };

/**
 * One clock for every server: a command that took its time on one of them (a dump, Nico's wipe)
 * moves the others' clocks to the same moment.
 */
function syncClocks(ws: Workstation): { ws: Workstation; events: SimEvent[] } {
  const machines = [ws.remote, ...(ws.others ?? []).map((o) => o.machine)];
  const now = Math.max(...machines.map((m) => m.world.now));
  let next = ws;
  const events: SimEvent[] = [];
  for (const [hostname, machine] of [
    [ws.server.hostname, ws.remote] as const,
    ...(ws.others ?? []).map((o) => [o.server.hostname, o.machine] as const),
  ]) {
    if (machine.world.now >= now) continue;
    const moved = advanceMachine(machine, now - machine.world.now);
    next = withMachine(next, hostname, moved.machine);
    events.push(...moved.events);
  }
  return { ws: next, events };
}

/** A `logs -f` holding the Terminal prints what arrived since. */
function pollStream(play: Play): Play {
  if (!isStreaming(play.ws)) return play;
  const result = poll(play.ws);
  return withEffects(showed({ ...play, ws: result.workstation }, null, result.output));
}

/** A line typed in the Terminal: the guards first, as the desktop does, then the simulator. */
export function sh(play: Play, line: string): Play {
  const stop = guard(dockerChapter, play.state, lumenView(play.ws), line);
  if (stop) {
    // A stopped answer to a `[y/N]` question: the question ends without it, as the desktop does.
    const asked = play.ws.connected && machineQuestion(activeMachine(play.ws));
    const ws = asked
      ? withMachine(
          play.ws,
          play.ws.at ?? play.ws.server.hostname,
          cancelQuestion(activeMachine(play.ws)),
        )
      : play.ws;
    return {
      ...play,
      ws,
      state: blocked(play.state, stop.say),
      output: stop.notice ?? '',
      exitCode: 1,
    };
  }
  // A `logs -f` holds this Terminal: the user presses Ctrl+C before typing.
  if (isStreaming(play.ws)) play = ctrlC(play);
  const ws = play.ws;
  const result = run(ws, line);
  const synced = syncClocks(result.workstation);
  const ran: Play = {
    ...play,
    ws: synced.ws,
    state: observe(dockerChapter, play.state, lumenView(synced.ws), [
      ...result.events,
      ...synced.events,
    ]),
    output: result.output.map((c) => c.text).join(''),
    exitCode: result.exitCode,
  };
  return withEffects(showed(ran, line, result.output));
}

/**
 * The terminal's editor: `nano <path>`, its whole text replaced (or changed from what it opened
 * with), saved, closed. `output` is nano's error when it could not write (the editor then closes
 * without saving).
 */
export function edit(
  play: Play,
  path: string,
  content: string | ((current: string) => string),
): Play {
  const opened = sh(play, `nano ${path}`);
  const open = editing(opened.ws);
  if (!open) return opened;
  const text = typeof content === 'string' ? content : content(open.content);
  const saved = saveEditor(opened.ws, text);
  const ws = closeEditor(saved.workstation);
  return withEffects({
    ...opened,
    ws,
    state: observe(dockerChapter, opened.state, lumenView(ws), saved.events),
    output: saved.error ?? '',
    exitCode: saved.error === undefined ? 0 : 1,
  });
}

/** Ctrl+C in the Terminal: what held it stops, and the desktop tells the missions. */
export function ctrlC(play: Play): Play {
  if (!isStreaming(play.ws)) return play;
  const stopped = pollStream({ ...play, ws: interrupt(play.ws) });
  return desk(stopped, { type: 'terminal.interrupted' });
}

/**
 * Time goes by: the server's clock advances second by second, as the desktop's clock ticks, and
 * the engine checks its conditions on each tick, with what happened on its own meanwhile (an OOM
 * kill, a restart by the policy).
 */
export function wait(play: Play, ms: number): Play {
  let next = play;
  for (let left = ms; left > 0; left -= 1_000) {
    const step = Math.min(1_000, left);
    const result = advanceMachine(next.ws.remote, step);
    let advanced: Workstation = { ...next.ws, remote: result.machine };
    let output = next.ws.at === undefined ? result.output : [];
    const events: SimEvent[] = [...result.events];
    // Every other server's clock goes on too (staging-01); the Terminal shows the one it is on.
    for (const other of next.ws.others ?? []) {
      // To prod-01's time (a server ahead after a slow command waits for the clock).
      const moved = advanceMachine(
        other.machine,
        Math.max(0, result.machine.world.now - other.machine.world.now),
      );
      advanced = withMachine(advanced, other.server.hostname, moved.machine);
      events.push(...moved.events);
      if (next.ws.at === other.server.hostname) output = moved.output;
    }
    next = {
      ...next,
      ws: advanced,
      state: observe(dockerChapter, next.state, lumenView(advanced), events),
    };
    // What a stream holding the Terminal printed meanwhile (the advance already polled it).
    if (next.ws.connected) next = showed(next, null, output);
    next = pollStream(withEffects(next));
  }
  return next;
}

/**
 * The Browser loads a prod-01 address (M3.5): the page's requests reach the server, then the
 * desktop reports the visit with its outcome.
 */
export function visit(play: Play, url: string): Play {
  const result = browseServer(play.ws.remote.world, url, lumenBehaviors);
  if (!result) throw new Error(`not a prod-01 address: ${url}`);
  const ws = { ...play.ws, remote: { ...play.ws.remote, world: result.world } };
  let next: Play = {
    ...play,
    ws,
    state: observe(dockerChapter, play.state, lumenView(ws), result.events),
  };
  next = desk(next, result.visit);
  return pollStream(next);
}

/** «Comprar» in the Browser's store: `POST /api/checkout` through lumen-web. */
export function buy(play: Play): Play {
  const result = worldRequest(play.ws.remote.world, lumenBehaviors, 80, {
    method: 'POST',
    path: '/api/checkout',
    client: { address: NOTEBOOK_ADDRESS, agent: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64)' },
  });
  const ws = { ...play.ws, remote: { ...play.ws.remote, world: result.world } };
  let next: Play = {
    ...play,
    ws,
    state: observe(dockerChapter, play.state, lumenView(ws), result.events),
  };
  next = desk(next, { type: 'store.checkout', status: result.response?.status ?? null });
  return pollStream(next);
}

/** A product page of the Browser's store (Act 7): through lumen-web, then the desktop's event. */
export function product(play: Play, id: number): Play {
  const result = storeProduct(play.ws.remote.world, id, lumenBehaviors);
  const ws = { ...play.ws, remote: { ...play.ws.remote, world: result.world } };
  let next: Play = {
    ...play,
    ws,
    state: observe(dockerChapter, play.state, lumenView(ws), result.events),
  };
  next = desk(next, result.visit);
  return pollStream(next);
}

/** Events from the desktop (Charla read, the Wiki, a Primer Día tab…). */
export const desk = (play: Play, ...events: (DesktopEvent | LumenEvent)[]): Play =>
  withEffects({
    ...play,
    state: observe(dockerChapter, play.state, lumenView(play.ws), events),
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
    next = { ...next, ws, state: observe(dockerChapter, next.state, lumenView(ws), result.events) };
  }
  return pollStream(desk(next, { type: 'browser.visit', url: 'https://lumen.example' }));
}

/** A second Terminal window: its own notebook shell and ssh session, the same prod-01. */
export function otherTerminal(play: Play, ...lines: string[]): Play {
  // A new window: the server's files as they are now (Lucía's edits included).
  const fresh = workstation(play.ws.remote.world);
  const ws = {
    ...fresh,
    remote: { ...fresh.remote, host: { ...fresh.remote.host, fs: play.ws.remote.host.fs } },
  };
  let other: Play = { ...play, ws };
  for (const line of lines) other = sh(other, line);
  return {
    ...other,
    // One server: its world and its disk are shared by both windows.
    ws: {
      ...play.ws,
      remote: {
        ...play.ws.remote,
        world: other.ws.remote.world,
        host: { ...play.ws.remote.host, fs: other.ws.remote.host.fs },
      },
    },
  };
}

export const reply = (play: Play, questionId: string, optionId: string): Play =>
  withEffects({
    ...play,
    state: answer(dockerChapter, play.state, lumenView(play.ws), questionId, optionId),
  });

/** Lines of the chat since `since` (a transcript length). */
export const saidSince = (play: Play, since: number): string[] =>
  play.state.transcript
    .slice(since)
    .flatMap((e) => (e.kind === 'message' && e.from !== 'me' ? [e.text] : []));

/** The characters' lines since `since`, with who said them and where (a channel id, or none: a DM). */
export const linesSince = (
  play: Play,
  since: number,
): { from: string; text: string; to: string | undefined }[] =>
  play.state.transcript
    .slice(since)
    .flatMap((e) =>
      e.kind === 'message' && e.from !== 'me' ? [{ from: e.from, text: e.text, to: e.to }] : [],
    );

export const missionId = (play: Play): string | undefined =>
  currentMission(dockerChapter, play.state)?.id;

export const pending = (play: Play) =>
  pendingQuestion(dockerChapter, play.state, lumenView(play.ws));

/** An action of a path: a Terminal line, an answer, a desktop event or a store visit. */
export type Action =
  | string
  | { answer: [string, string] }
  | { desk: DesktopEvent }
  | { browse: string[] }
  | { other: string[] }
  | { wait: number }
  | { visit: string }
  | { product: number }
  /** `nano <path>`, the text replaced by `content`, saved and closed (Ctrl+O, Ctrl+X). */
  | { edit: [string, string | ((current: string) => string)] }
  | 'buy';

export function act(play: Play, action: Action): Play {
  if (action === 'buy') return buy(play);
  if (typeof action === 'string') return sh(play, action);
  if ('answer' in action) return reply(play, ...action.answer);
  if ('desk' in action) return desk(play, action.desk);
  if ('browse' in action) return browse(play, ...action.browse);
  if ('wait' in action) return wait(play, action.wait);
  if ('visit' in action) return visit(play, action.visit);
  if ('product' in action) return product(play, action.product);
  if ('edit' in action) return edit(play, ...action.edit);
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
  'M1.1': ['docker ps', { answer: ['m11-door', 'web'] }],
  'M1.2': ['docker ps -a', { answer: ['m12-broken', 'nothing'] }],
  'M1.3': ['docker images', { answer: ['m13-version', '4f2a91c'] }],
  'M1.4': [
    'docker inspect lumen-api',
    "docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-api",
    { answer: ['m14-care', 'unless-stopped-healthy'] },
  ],
  'M1.5': [
    'docker logs lumen-api --tail 20',
    'docker logs -f lumen-api',
    { browse: ['/', '/api/products'] },
  ],
  'M1.6': [
    'docker exec lumen-api printenv',
    { answer: ['m16-host', 'db'] },
    { answer: ['m16-why', 'own-localhost'] },
  ],
  'M1.7': [
    "docker inspect -f '{{json .Config.Labels}}' lumen-api",
    'cd /srv/lumen',
    'cat compose.yaml',
    'docker compose ps',
    { answer: ['m17-reboot', 'docker'] },
  ],
  'M1.challenge': [
    'docker inspect lumen-worker',
    { answer: ['r-worker', '4f2a91c-unless-stopped'] },
    'docker ps',
    { answer: ['r-untouched', 'redis-db'] },
    'docker images',
    { answer: ['r-unused', '9c1d2e0'] },
    // The act closes on the next command or 10 s later (D238).
    { wait: 10_000 },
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

// --- Act 2 ------------------------------------------------------------------------------------

/** The expected path of each Act 2 mission, as the script gives it. */
export const EXPECTED2: Record<string, Action[]> = {
  'M2.1': ['ssh prod-01', 'buy', 'docker logs lumen-api --since 10m'],
  'M2.2': [
    'docker exec lumen-api printenv | grep PAYMENT',
    'cd /srv/lumen',
    'cat compose.yaml',
    'cat .env',
    { answer: ['m22-source', 'env'] },
  ],
  // Branch B, the correct path (`cd /srv/lumen` already done), and its follow-up question.
  'M2.3': ['docker compose up -d', { answer: ['m23-restart', 'same-container'] }],
  'M2.4': [
    { wait: 5_000 },
    'buy',
    'docker logs lumen-api --tail 5',
    // Lucía's closing: 10 s after Caro's line, or the next command (D238).
    { wait: 10_000 },
  ],
  'M2.challenge': [{ answer: ['ch-predict', 'worker'] }, 'docker compose up -d', { wait: 10_000 }],
};

const ORDER2 = Object.keys(EXPECTED2);

/** Act 2 positioned at the start of a mission, the previous ones by their expected paths. */
export function reach2(id: string, paths: Record<string, Action[]> = {}): Play {
  let play = startAct2();
  for (const mission of ORDER2) {
    if (mission === id) break;
    play = playAll(play, paths[mission] ?? EXPECTED2[mission] ?? []);
  }
  if (missionId(play) !== id) throw new Error(`expected to be at ${id}, at ${missionId(play)}`);
  return play;
}

// --- Act 3 ------------------------------------------------------------------------------------

/** Act 3 from its snapshot, as a user who jumps straight to it (the Terminal on the notebook). */
export const startAct3 = (): Play =>
  withEffects({
    ws: workstation(act3World(), 'act3'),
    state: startAct(dockerChapter, createEngine(dockerChapter), 3),
    output: '',
    exitCode: 0,
  });

/** M3.3's and M3.5's lines 2 and 3, each 8 s after the one before (D238), and a tick. */
export const M33_LINES = 17_000;
export const M35_LINES = 17_000;

/** The worker's `mem_limit` in the server's file, as the user writes it in M3.4. */
export const setWorkerMemory = (value: string): Action => ({
  edit: [
    '/srv/lumen/compose.yaml',
    (c: string) => c.replace(/mem_limit: .*/, () => `mem_limit: ${value}`),
  ],
});
const RAISE_MEMORY = setWorkerMemory('512m');

/** The expected path of each Act 3 mission, as the script gives it. */
export const EXPECTED3: Record<string, Action[]> = {
  'M3.1': ['ssh prod-01', 'docker ps', "docker inspect -f '{{.RestartCount}}' lumen-worker"],
  'M3.2': [
    'docker logs lumen-worker --tail 30',
    "docker inspect -f '{{.State.OOMKilled}}' lumen-worker",
    { answer: ['m32-cause', 'limit'] },
    // M3.3 opens on the next command or 10 s after the closing (D238).
    { wait: 10_000 },
  ],
  'M3.3': [
    // Lines 2 and 3 arrive with the reading time (D238).
    { wait: M33_LINES },
    'docker update --restart=no lumen-worker',
    { wait: 10_000 },
  ],
  // The user edits the file (D252); measured during the batch (D240), then the emails.
  'M3.4': [
    'cd /srv/lumen',
    RAISE_MEMORY,
    'docker compose up -d worker',
    { wait: 10_000 },
    'docker stats --no-stream',
    { wait: 40_000 },
    'docker logs lumen-worker',
    // The closing 10 s after Caro's line, and M3.5 10 s after it (D238).
    { wait: 10_000 },
    { wait: 10_000 },
  ],
  // Branch A, the intuitive path, and the cleanup.
  'M3.5': [
    { wait: M35_LINES },
    'docker run -d --name status -p 80:80 nginx',
    'docker ps',
    'docker rm status',
    'docker run -d --name status -p 8080:80 nginx',
    { visit: 'http://prod-01.lumen.example:8080' },
    'docker rm -f status',
  ],
  'M3.challenge': ['docker ps', 'docker stats --no-stream', { answer: ['h-memory', 'lumen-db'] }],
  'M3.wiki': [{ wait: 11_000 }],
};

const ORDER3 = Object.keys(EXPECTED3);

/**
 * Act 3 positioned at the start of a mission, the previous ones by their expected paths (or by
 * the paths given). Also the way to dump a save to playtest Act 3 in the browser.
 */
export function reach3(id: string, paths: Record<string, Action[]> = {}): Play {
  let play = startAct3();
  for (const mission of ORDER3) {
    if (mission === id) break;
    play = playAll(play, paths[mission] ?? EXPECTED3[mission] ?? []);
  }
  if (missionId(play) !== id) throw new Error(`expected to be at ${id}, at ${missionId(play)}`);
  return play;
}

/**
 * A save of the play for the browser (`localStorage['primer-dia.progress']`), as the desktop
 * writes it: the engine state without the act's snapshot, and the simulated time.
 */
export function progressSave(play: Play): string {
  const engine: Partial<State> = { ...play.state };
  delete engine.initial;
  return JSON.stringify({
    version: 1,
    chapters: { docker: { engine, replay: [], now: play.ws.remote.world.now } },
  });
}

// --- Acts 4 and 5 -------------------------------------------------------------------------------

/** An act from its snapshot, as a user who jumps straight to it: an empty chat. */
const jumpTo = (world: DockerWorld, actId: string, index: number): Play =>
  withEffects({
    ws: workstation(world, actId),
    state: startAct(dockerChapter, { ...createEngine(dockerChapter), transcript: [] }, index),
    output: '',
    exitCode: 0,
  });

export const startAct4 = (): Play => jumpTo(act4World(), 'act4', 4);
export const startAct5 = (): Play => jumpTo(act5World(), 'act5', 5);

/** The expected path of each Act 4 mission, as the script gives it. */
export const EXPECTED4: Record<string, Action[]> = {
  'M4.1': [
    'ssh prod-01',
    'cd /srv/build/lumen/api',
    'git log --oneline -1',
    'cat Dockerfile',
    'git pull',
    'docker build -t lumen-api:b81e4d7 .',
    'docker images lumen-api',
    { answer: ['m41-why-commit', 'can-move'] },
    // M4.2 (Nico) opens on the next command or 10 s after the closing (D238).
    { wait: 10_000 },
  ],
  'M4.2': [
    'ls -la',
    'cat .gitignore',
    'docker history lumen-api:b81e4d7',
    'docker run --rm lumen-api:b81e4d7 ls -la /app',
    // v0.19: Lucía asks what the file has, and the user reads it.
    'docker run --rm lumen-api:b81e4d7 cat /app/.env',
    // Each question on the next command or 10 s after Nico's line (D238).
    { wait: 10_000 },
    { answer: ['m42-rm', 'copy-layer'] },
    { wait: 10_000 },
    { answer: ['m42-rotate', 'rotate'] },
    'docker rmi lumen-api:b81e4d7',
    // The challenge opens on the next command or 10 s after the closing (D238).
    { wait: 10_000 },
  ],
  'M4.challenge': [
    'git pull',
    'docker build -t lumen-api:c5a09f3 .',
    'docker run --rm lumen-api:c5a09f3 ls -la /app',
  ],
  'M4.close': ['cat .dockerignore', 'cat Dockerfile'],
};

/** M5.3's opening lines, all said (D238). */
export const M53_LINES = 30_000;

/** `API_TAG` written in `.env`, as the user edits its line. */
export const setTag = (tag: string) => (content: string) =>
  /^API_TAG=/m.test(content)
    ? content.replace(/^API_TAG=.*$/m, `API_TAG=${tag}`)
    : `${content.trimEnd()}\nAPI_TAG=${tag}\n`;

/** The expected path of each Act 5 mission, as the script gives it. */
export const EXPECTED5: Record<string, Action[]> = {
  'M5.1': [
    'ssh prod-01',
    'cd /srv/lumen',
    // v0.19: the user writes the version.
    { edit: [ENV_PATH, setTag('c5a09f3')] },
    'docker compose up -d --wait api worker',
    { wait: 100_000 },
    'docker ps',
    { answer: ['m51-state', 'v2-unhealthy'] },
    // State step: the ECONNREFUSED line on screen.
    'docker logs lumen-api --tail 20',
  ],
  'M5.2': [
    'API_TAG=4f2a91c docker compose up -d --wait api worker',
    { wait: 40_000 },
    'docker compose config --images',
    { edit: [ENV_PATH, setTag('4f2a91c')] },
    // M5.3 opens on the next command or 10 s after the closing (D238).
    { wait: 10_000 },
  ],
  'M5.3': [
    // Lines 2–3 (4 s apart), line 4 10 s after line 3, line 5 8 s later (D238).
    { wait: M53_LINES },
    'docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite',
    'docker run --rm lumen-api:4f2a91c npm ls dbpool-lite',
    'docker history lumen-api:4f2a91c',
    'docker history lumen-api:c5a09f3',
    { answer: ['m53-why-v1', 'cache'] },
    'cat /srv/build/lumen/api/Dockerfile',
    // The closing 4 s after Nico's line; the challenge, on the next command or 10 s later.
    { wait: 15_000 },
  ],
  'M5.challenge': [
    'cd /srv/build/lumen/api',
    'git pull',
    'docker build -t lumen-api:d2f6b18 .',
    'docker run --rm lumen-api:d2f6b18 ls -la /app',
    'docker run --rm lumen-api:d2f6b18 npm ls dbpool-lite',
    'cd /srv/lumen',
    { edit: [ENV_PATH, setTag('d2f6b18')] },
    'docker compose up -d --wait api worker',
    { wait: 40_000 },
    'buy',
  ],
  // Nothing is asked: the act closes on the next command or 10 s later.
  'M5.wiki': [{ wait: 11_000 }],
};

function reachIn(
  play: Play,
  expected: Record<string, Action[]>,
  id: string,
  paths: Record<string, Action[]>,
): Play {
  let next = play;
  for (const mission of Object.keys(expected)) {
    if (mission === id) break;
    next = playAll(next, paths[mission] ?? expected[mission] ?? []);
  }
  if (missionId(next) !== id) throw new Error(`expected to be at ${id}, at ${missionId(next)}`);
  return next;
}

/** Act 4 positioned at the start of a mission, the previous ones by their expected paths. */
export const reach4 = (id: string, paths: Record<string, Action[]> = {}): Play =>
  reachIn(startAct4(), EXPECTED4, id, paths);

/** Act 5 positioned at the start of a mission, the previous ones by their expected paths. */
export const reach5 = (id: string, paths: Record<string, Action[]> = {}): Play =>
  reachIn(startAct5(), EXPECTED5, id, paths);

// --- Act 6 --------------------------------------------------------------------------------------

/**
 * Act 6's workstation: the notebook with the `staging-01` alias, prod-01 and staging-01 as the
 * snapshot built them (their disks, clocks and Ubuntu's umask).
 */
export function workstation6(): Workstation {
  const notebook = createShell({
    user: 'dev',
    host: NOTEBOOK_HOST,
    home: '/home/dev',
    fs: createFS(notebookFilesWithStaging, notebookDirs, notebookMeta),
  });
  return createWorkstation(notebook, act6Prod(), PROD_01, lastLoginOf('act6'), NOTEBOOK_ADDRESS, [
    stagingHost(),
  ]);
}

export const startAct6 = (): Play =>
  withEffects({
    ws: workstation6(),
    state: startAct(dockerChapter, { ...createEngine(dockerChapter), transcript: [] }, 6),
    output: '',
    exitCode: 0,
  });

/** The restore test's commands (M6.3's expected path). */
export const DUMP6 =
  'docker exec lumen-db sh -c \'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen\' > /srv/backups/lumen-2025-12-12.sql';
export const RESTORE6 =
  'docker exec -i restore-test sh -c \'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"\' < /srv/backups/lumen-2025-12-12.sql';
export const COUNT6 = (container: string) =>
  `docker exec ${container} sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "SELECT COUNT(*) FROM lumen.orders"'`;
export const STAGING_DUMP6 =
  'docker exec lumen-db sh -c \'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen\' > /srv/backups/staging.sql';
export const STAGING_RESTORE6 =
  'docker exec -i lumen-db sh -c \'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"\' < /srv/backups/staging.sql';

/** The expected path of each Act 6 mission, as the script gives it. */
export const EXPECTED6: Record<string, Action[]> = {
  // D238: lines 8–9, lines 11–12, line 13, the closing and M6.2 each wait for the next command or
  // 10 s.
  'M6.1': [
    'ssh staging-01',
    // State step (v0.19): the init lines on screen.
    'docker logs lumen-db',
    'docker volume ls',
    'docker volume inspect lumen_dbdata',
    { answer: ['m61-volume', 'deleted'] },
    { wait: 11_000 },
    { wait: 11_000 },
    "docker inspect -f '{{json .Mounts}}' lumen-db",
    { wait: 11_000 },
    { wait: 11_000 },
  ],
  // D241: lines 4 (4 s) and 5 (8 s), the dump, «Salió de una», line 8 (4 s), the question (4 s);
  // the closing's second line and M6.3 each on the next command or 10 s (D238).
  'M6.2': [
    'exit',
    'ssh prod-01',
    'ls -la /srv/backups',
    { wait: 5_000 },
    { wait: 9_000 },
    DUMP6,
    { wait: 5_000 },
    { wait: 5_000 },
    'ls -lh /srv/backups',
    'head -5 /srv/backups/lumen-2025-12-12.sql',
    'tail -1 /srv/backups/lumen-2025-12-12.sql',
    { answer: ['m62-where', 'recreated'] },
    { wait: 11_000 },
    { wait: 11_000 },
    { wait: 11_000 },
  ],
  // D238, D239: line 3 on the run, line 4 when MySQL is ready, line 5 after the restore; the
  // challenge on the next command or 10 s after the closing.
  'M6.3': [
    'docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba -v restore_test:/var/lib/mysql mysql:8.0',
    { wait: 20_000 },
    'docker logs restore-test',
    RESTORE6,
    { wait: 25_000 },
    COUNT6('restore-test'),
    // The store keeps selling meanwhile: prod's count is higher than the backup's.
    { wait: 55_000 },
    COUNT6('lumen-db'),
    'docker rm -f restore-test',
    'docker volume rm restore_test',
    'docker volume ls',
    { wait: 11_000 },
  ],
  'M6.challenge': [
    'exit',
    'ssh staging-01',
    STAGING_DUMP6,
    { wait: 25_000 },
    { wait: 20_000 },
    STAGING_RESTORE6,
    { wait: 5_000 },
    COUNT6('lumen-db'),
  ],
  'M6.wiki': [{ wait: 11_000 }],
};

/** Act 6 positioned at the start of a mission, the previous ones by their expected paths. */
export const reach6 = (id: string, paths: Record<string, Action[]> = {}): Play =>
  reachIn(startAct6(), EXPECTED6, id, paths);

// --- Act 7 --------------------------------------------------------------------------------------

/** Act 7's workstation: the notebook with both aliases, prod-01 and staging-01 on Monday 09:40. */
export function workstation7(): Workstation {
  const notebook = createShell({
    user: 'dev',
    host: NOTEBOOK_HOST,
    home: '/home/dev',
    fs: createFS(notebookFilesWithStaging, notebookDirs, notebookMeta),
  });
  return createWorkstation(notebook, act7Prod(), PROD_01, lastLoginOf('act7'), NOTEBOOK_ADDRESS, [
    staging7Host(),
  ]);
}

export const startAct7 = (): Play =>
  withEffects({
    ws: workstation7(),
    state: startAct(dockerChapter, { ...createEngine(dockerChapter), transcript: [] }, 7),
    output: '',
    exitCode: 0,
  });

/** The API's deploy of the runbook (W7). */
export const DEPLOY7 = 'docker compose up -d --wait api worker';
/** The rollback of M7.1 with an override (Act 5's form): `.env` still says the v2.1. */
export const ROLLBACK7 = `API_TAG=d2f6b18 ${DEPLOY7}`;

/** The user's edits of Act 7 (v0.19), as the canonical files read after each. */
const userEdit = (effect: string): Action => {
  const edit = WORLD_EFFECTS[effect];
  if (!edit) throw new Error(`no such edit: ${effect}`);
  return { edit: [edit.path, edit.edit] };
};
export const EDITS7 = {
  tagV2: userEdit('env.api-tag-d2f6b18'),
  tagV21: userEdit('env.api-tag-7b3e5a0'),
  name: userEdit('compose.name-lumen'),
  network: userEdit('compose.network-lumen'),
  recos: userEdit('compose.recos-service'),
};

/** The expected path of each Act 7 mission, as the script gives it. */
export const EXPECTED7: Record<string, Action[]> = {
  'M7.1': [
    'ssh prod-01',
    'docker ps -a',
    'cd /srv/lumen',
    'docker compose up -d',
    { answer: ['m71-web', 'down-removed'] },
    { product: 1042 },
    'docker logs lumen-api --tail 20',
    EDITS7.tagV2,
    DEPLOY7,
    // The ~34 s of `--wait`, Caro's question about the orders and Lucía's ask, 4 s apart.
    { wait: 45_000 },
    'docker volume inspect lumen_dbdata',
    // M7.2 on the next command or 10 s after the closing (D238).
    { wait: 11_000 },
  ],
  'M7.2': [
    'docker exec lumen-api printenv RECOS_URL',
    'docker exec lumen-api curl -s http://recos:4000/health',
    // M7.3 on the next command or 10 s after Nico's line (D238).
    { wait: 11_000 },
  ],
  // Lucía's ask 4 s after her reply; Nico's push 4 s after the save; the closing 4 s after it; M7.4
  // on the next command (D239).
  'M7.3': [
    'docker network inspect lumen_default',
    'docker inspect lumen-recos-1',
    { answer: ['m73-why', 'same-folder'] },
    { wait: 5_000 },
    EDITS7.name,
    { wait: 10_000 },
    'docker ps',
  ],
  // The canonical path (D223): the block, who is on the old network, Nico's stray out, then every
  // container recreated on `lumen` (Compose removes `lumen_default`). The closing's two messages
  // are 3 s apart; the challenge opens on the next command.
  'M7.4': [
    EDITS7.network,
    // Line 2 (4 s) and the heads-up to Caro (3 s more).
    { wait: 9_000 },
    'docker network inspect lumen_default',
    'docker rm -f lumen-recos-1',
    'docker compose up -d --force-recreate',
    { wait: 4_000 },
    'docker ps',
  ],
  // The four edits, then the runbook's deploy: recos is created as a dependency of the API (D215).
  'M7.challenge': [
    EDITS7.tagV21,
    EDITS7.recos,
    DEPLOY7,
    { wait: 40_000 },
    { product: 1042 },
    { wait: 5_000 },
    { answer: ['ch7-nico', 'own-network'] },
  ],
  'M7.wiki': [{ wait: 11_000 }],
};

/** Act 7 positioned at the start of a mission, the previous ones by their expected paths. */
export const reach7 = (id: string, paths: Record<string, Action[]> = {}): Play =>
  reachIn(startAct7(), EXPECTED7, id, paths);

// --- Act 8 --------------------------------------------------------------------------------------

/** The notebook with both aliases; `dev` is not a sudoer there (D146). */
const notebook8 = () => ({
  ...createShell({
    user: 'dev',
    host: NOTEBOOK_HOST,
    home: '/home/dev',
    fs: createFS(notebookFilesWithStaging, notebookDirs, notebookMeta),
  }),
  sudoer: false,
});

/** Act 8's workstation: prod-01 (with `sudo`) and staging-01 on Wednesday 09:30. */
export const workstation8 = (): Workstation =>
  createWorkstation(notebook8(), act8Prod(), PROD_01, lastLoginOf('act8'), NOTEBOOK_ADDRESS, [
    staging8Host(),
  ]);

export const startAct8 = (): Play =>
  withEffects({
    ws: workstation8(),
    state: startAct(dockerChapter, { ...createEngine(dockerChapter), transcript: [] }, 8),
    output: '',
    exitCode: 0,
  });

/** The Playground after Act 8: both hosts as the act left them (no engine runs there). */
export const playground8Workstation = (): Workstation =>
  createWorkstation(
    notebook8(),
    playground8Prod(),
    PROD_01,
    lastLoginOf(PLAYGROUND8_ID),
    NOTEBOOK_ADDRESS,
    [playground8StagingHost()],
  );

/** The expected path of each Act 8 mission, as the script gives it. */
export const EXPECTED8: Record<string, Action[]> = {
  'M8.1': [
    'ssh prod-01',
    'df -h',
    // Each stage's evidence brings Lucía's next line (v0.19).
    'docker system df',
    'sudo du -h -d 1 /var/lib/docker/containers',
    'docker ps',
    'sudo du -ah /var/lib/docker/containers',
    // Nico, 8 s after the takeaway; M8.2 opens on the next command (D231).
    { wait: 9_000 },
    'cd /srv/lumen',
  ],
  'M8.2': [
    // Line 2, 8 s after line 1; the user takes the debug out and writes the four blocks (D252).
    { wait: 9_000 },
    { edit: ['/srv/lumen/compose.yaml', addLogging] },
    'docker compose up -d',
    { wait: 6_000 },
    'df -h',
    { answer: ['m82-daemon', 'until-recreated'] },
    // The closing 8 s after the reply; M8.3 4 s after it, without a command (D226).
    { wait: 9_000 },
    { wait: 5_000 },
  ],
  'M8.3': [
    // Line 2 (10 s), Nico (15 s), Lucía's «Probalo…» (3 s).
    { wait: 10_000 },
    { wait: 15_000 },
    { wait: 3_000 },
    'docker system prune -a',
    'N',
    { answer: ['m83-prune', 'unused'] },
    { wait: 5_000 },
    'docker images',
    'docker images -a',
    'docker image prune',
    'y',
    'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
    'docker builder prune -a',
    'y',
    // The challenge opens on the next command (D231).
    'cd /srv/build/lumen/api',
  ],
  'M8.challenge': [
    'docker build -t lumen-api:3d8f0a6 .',
    // Lucía's orphan line, after the build.
    { wait: 5_000 },
    'docker volume ls -f dangling=true',
    'docker volume prune',
    'y',
    'docker images lumen-api',
    { answer: ['ch8-rollback', 'kept'] },
    // The closing 3 s after the reply; the Wiki 10 s after it.
    { wait: 3_000 },
    { wait: 11_000 },
  ],
  'M8.wiki': [{ wait: 11_000 }],
};

/** Act 8 positioned at the start of a mission, the previous ones by their expected paths. */
export const reach8 = (id: string, paths: Record<string, Action[]> = {}): Play =>
  reachIn(startAct8(), EXPECTED8, id, paths);

// --- Act 9 --------------------------------------------------------------------------------------

/** Act 9's workstation: prod-01 (with `sudo`) and staging-01 on Thursday 15:20. */
export const workstation9 = (): Workstation =>
  createWorkstation(notebook8(), act9Prod(), PROD_01, lastLoginOf('act9'), NOTEBOOK_ADDRESS, [
    staging9Host(),
  ]);

export const startAct9 = (): Play =>
  withEffects({
    ws: workstation9(),
    state: startAct(dockerChapter, { ...createEngine(dockerChapter), transcript: [] }, 9),
    output: '',
    exitCode: 0,
  });

/** The expected path of each Act 9 mission, as the script's hints give it. */
export const EXPECTED9: Record<string, Action[]> = {
  'M9.1': [
    'ssh prod-01',
    // Lucía's statement, which is also the question (D218).
    'docker ps',
    'docker logs lumen-recos --since 1h',
    "docker inspect -f '{{.RestartCount}} {{.State.OOMKilled}} {{.HostConfig.Memory}}' lumen-recos",
    { answer: ['m91-why', 'memory-forgotten'] },
  ],
  'M9.2': [
    // The kill line is the gate (v0.19): the takeaway, and 4 s later who died.
    'sudo journalctl -k | grep -i oom',
    { wait: 5_000 },
    // The question is sent on this command.
    'free -h',
    { answer: ['m92-slow', 'one-memory'] },
    // M9.3 on the next command or 10 s after the reply (D238).
    { wait: 11_000 },
  ],
  'M9.3': [
    'docker stats --no-stream',
    { wait: 30_000 },
    // Seen growing: the takeaway, and Lucía's request 4 s later.
    'docker stats --no-stream',
    { wait: 5_000 },
    'docker update --memory 512m --memory-swap 512m lumen-recos',
    // The kernel kills it on the spot; Docker brings it back with the limit a moment later.
    { wait: 3_000 },
    // M9.4 opens on the next command (D238).
    'cd /srv/lumen',
  ],
  'M9.4': [
    'docker stats --no-stream',
    // The user writes every limit (v0.19); Lucía's two lines, 8 s apart.
    { edit: ['/srv/lumen/compose.yaml', (c) => addMemLimits(c)] },
    { wait: 9_000 },
    'docker compose up -d --no-deps web api worker recos',
    { wait: 6_000 },
    'docker stats --no-stream',
    // Nico about 20 s after Lucía's handover; the challenge on the next command (D217).
    { wait: 21_000 },
    'cd /srv/build/lumen',
  ],
  'M9.challenge': [
    'git pull',
    'cd recos',
    'docker build -t lumen-recos:f2d7a60 .',
    // recos's version is the user's to change (v0.19).
    { edit: ['/srv/lumen/compose.yaml', (c) => setRecosImage(c, 'f2d7a60')] },
    'cd /srv/lumen',
    'docker compose up -d recos',
    { wait: 3_000 },
    'docker stats --no-stream',
    { wait: 30_000 },
    'docker stats --no-stream',
    // «La memoria, quieta 👌», and Nico's question 4 s later.
    { wait: 5_000 },
    { answer: ['ch9-limit', 'keep'] },
  ],
  // Lucía's two lines, and the act's last ones 10 s later (nothing asked, D258).
  'M9.wiki': [{ wait: 11_000 }],
};

/** Act 9 positioned at the start of a mission, the previous ones by their expected paths. */
export const reach9 = (id: string, paths: Record<string, Action[]> = {}): Play =>
  reachIn(startAct9(), EXPECTED9, id, paths);
