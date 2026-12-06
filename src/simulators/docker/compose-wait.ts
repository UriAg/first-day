/**
 * `docker compose up --wait` (Compose v5.8, act4-26 to act4-28, act4-41 to act4-43): after the
 * containers are started, Compose waits until each one is ready — healthy if it has a
 * healthcheck, running if not (reported `Healthy` all the same) — and exits 0. It does not roll
 * anything back: a container that turns `unhealthy` ends the wait with
 * `container <name> is unhealthy` (exit 1), one that exits with `container <name> exited (<code>)`
 * (also a one-off service that exits 0), and `--wait-timeout` with
 * `application not healthy after <N>s`. The wait is a stream: it follows the world as simulated
 * time advances, and Ctrl+C ends it (exit 130) leaving the containers as they are.
 */
import { PROGRESS_FRAME_MS, ttyFrames, type ProgressEvent } from './progress';
import type { DockerWorld } from './types';

export interface WaitState {
  /** The containers waited for, by name, in the order of the frame. */
  names: string[];
  /** Already reported `Healthy`. */
  ready: string[];
  /** The progress events so far (the `up` phase, then `Waiting` and `Healthy`). */
  events: ProgressEvent[];
  /** When the wait began (the `--wait-timeout` counts from here). */
  since: number;
  /** ms; undefined waits forever. */
  timeout?: number;
  tty: boolean;
  columns: number;
  /** The last frame drawn and when. */
  frame: string[];
  drawnAt: number;
  /** The last time Compose looked at the containers. */
  checkedAt: number;
  /** Set when the wait ended: the exit code of the command. */
  exitCode?: number;
}

export interface WaitStep {
  state: WaitState;
  output: { stream: 'stdout' | 'stderr'; text: string; at?: number }[];
}

/** How often Compose looks at the containers while it waits. */
const CHECK_MS = 500;

const resource = (name: string) => `Container ${name}`;

/** The wait begins: every container shows `Waiting` (act4-27's plain lines, act4-28's frame). */
export function beginWait(
  names: string[],
  events: ProgressEvent[],
  options: { at: number; timeout?: number; tty: boolean; columns: number; frame: string[] },
): WaitStep {
  const waiting = names.map((name) => ({
    at: options.at,
    resource: resource(name),
    status: 'Waiting',
    done: false,
  }));
  const state: WaitState = {
    names,
    ready: [],
    events: [...events, ...waiting],
    since: options.at,
    ...(options.timeout !== undefined ? { timeout: options.timeout } : {}),
    tty: options.tty,
    columns: options.columns,
    frame: options.frame,
    drawnAt: options.at,
    checkedAt: options.at,
  };
  const output = options.tty
    ? []
    : waiting.map((e) => ({
        stream: 'stderr' as const,
        text: ` ${e.resource} ${e.status} \n`,
        at: e.at,
      }));
  return { state, output };
}

/** Follows the wait up to `world.now`: new `Healthy` rows, a failure, or the end. */
export function stepWait(world: DockerWorld, state: WaitState): WaitStep {
  if (state.exitCode !== undefined) return { state, output: [] };
  const now = world.now;
  const output: WaitStep['output'] = [];
  const events = [...state.events];
  const ready = [...state.ready];
  let failure: string | undefined;
  // Compose looks at the containers every half second while the wait is pending. Any waited
  // container found exited fails the wait at once, whatever its exit code and however long it
  // ran: a one-off service (migrations, exit 0) fails a plain `up -d --wait` (act4-26, act4-43).
  const tick = state.since + Math.floor((now - state.since) / CHECK_MS) * CHECK_MS;
  const check = tick > state.checkedAt ? tick : undefined;
  for (const name of check === undefined ? [] : state.names) {
    const c = world.containers.find((x) => x.name === name);
    if (!c || c.state.status === 'exited' || c.state.status === 'dead') {
      failure ??= `container ${name} exited (${c?.state.exitCode ?? 0})`;
      continue;
    }
    if (ready.includes(name)) continue;
    if (c.state.health === 'unhealthy') {
      failure ??= `container ${name} is unhealthy`;
      continue;
    }
    // A one-off (restart "no", no healthcheck) is never reported ready while it runs: in
    // act4-43 it ran for seconds next to `worker`, which was reported Healthy, and was not.
    const oneOff = c.config.healthcheck === undefined && c.config.restartPolicy.name === 'no';
    const isReady =
      !oneOff &&
      c.state.status === 'running' &&
      (c.config.healthcheck === undefined || c.state.health === 'healthy');
    if (!isReady) continue;
    ready.push(name);
    const at = check ?? now;
    const event = { at, resource: resource(name), status: 'Healthy', done: true };
    events.push(event);
    if (!state.tty) output.push({ stream: 'stderr', text: ` ${event.resource} Healthy \n`, at });
  }
  const timedOut =
    failure === undefined &&
    state.timeout !== undefined &&
    ready.length < state.names.length &&
    now - state.since >= state.timeout;
  if (timedOut)
    failure = `application not healthy after ${Math.round((state.timeout ?? 0) / 1000)}s`;
  const done = failure === undefined && ready.length === state.names.length;

  let frame = state.frame;
  let drawnAt = state.drawnAt;
  if (state.tty) {
    // The frame keeps redrawing (timers, spinners) until the end; on a failure it freezes as it
    // was (act4-28), with the spinner of the container that failed.
    const times: number[] = [];
    for (let t = drawnAt + PROGRESS_FRAME_MS; t < now; t += PROGRESS_FRAME_MS) times.push(t);
    if (failure === undefined) times.push(now);
    const drawn = ttyFrames(events, 'up', times, state.columns, frame);
    for (const chunk of drawn.chunks)
      output.push({ stream: 'stderr', text: chunk.text, at: chunk.at });
    frame = drawn.previous;
    drawnAt = times.length ? (times[times.length - 1] ?? now) : drawnAt;
  }
  if (failure !== undefined) output.push({ stream: 'stderr', text: `${failure}\n`, at: now });
  const exitCode = failure !== undefined ? 1 : done ? 0 : undefined;
  return {
    state: {
      ...state,
      events,
      ready,
      frame,
      drawnAt,
      checkedAt: check ?? state.checkedAt,
      ...(exitCode !== undefined ? { exitCode } : {}),
    },
    output,
  };
}
