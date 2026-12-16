/**
 * Commands that take time (`restart`, `compose up -d`…) run on a timeline: actions at simulated
 * instants, executed in order while the world advances between them. Apps keep ticking in
 * between, so what happens during those seconds is real in the world's history (the store's
 * visits that hit a recreation get nginx's 502). The command returns when the timeline is done,
 * with the world's clock at that moment.
 */
import { advanceWorldEvents } from './clock';
import {
  addContainer,
  exitContainer,
  removeContainer,
  startContainer,
  stopByUser,
  stopPlan,
  type Applied,
} from './daemon';
import type { VirtualFS } from '../shell';
import type { Behaviors, Container, DockerWorld, SimEvent } from './types';

/** The daemon starts containers one after another: each start takes this long. */
export const START_LATENCY = 200;

interface Action {
  at: number;
  seq: number;
  run: () => void;
}

export class Timeline {
  world: DockerWorld;
  readonly behaviors: Behaviors;
  readonly events: SimEvent[] = [];
  readonly start: number;
  private queue: Action[] = [];
  private seq = 0;
  /** When the daemon is free to start the next container. */
  private startsFreeAt = 0;

  /** The host's files, for what containers read through bind mounts (MySQL's init files). */
  readonly host: VirtualFS | undefined;

  constructor(world: DockerWorld, behaviors: Behaviors, host?: VirtualFS) {
    this.world = world;
    this.behaviors = behaviors;
    this.host = host;
    this.start = world.now;
  }

  get now(): number {
    return this.world.now;
  }

  /** Runs `fn` at `at` (or now, if `at` already passed). */
  at(at: number, fn: () => void): void {
    this.queue.push({ at: Math.max(at, this.now), seq: this.seq++, run: fn });
  }

  after(ms: number, fn: () => void): void {
    this.at(this.now + ms, fn);
  }

  /** Executes every action in time order (actions may schedule more). */
  run(): void {
    for (;;) {
      this.queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const next = this.queue.shift();
      if (!next) return;
      const advanced = advanceWorldEvents(this.world, this.behaviors, next.at - this.now);
      this.world = advanced.world;
      this.events.push(...advanced.events);
      next.run();
    }
  }

  find(id: string): Container | undefined {
    return this.world.containers.find((c) => c.id === id);
  }

  apply(applied: Applied): void {
    this.world = applied.world;
    this.events.push(...applied.events);
  }

  /**
   * `docker stop`: SIGTERM now; the app exits when it says (`AppBehavior.stop`), or SIGKILL at the
   * timeout. `done` runs when it exited. From now on the restart policy does not start it again;
   * a `restarting` container is stopped at once (it has no process). A container that is not
   * running is already stopped.
   */
  stop(id: string, done: () => void, timeoutSeconds = 10): void {
    const c = this.find(id);
    if (!c || (c.state.status !== 'running' && c.state.status !== 'restarting')) {
      done();
      return;
    }
    this.apply(stopByUser(this.world, id));
    if (c.state.status === 'restarting') {
      done();
      return;
    }
    const plan = stopPlan(this.behaviors, c, timeoutSeconds);
    this.after(plan.after, () => {
      // It may have died on its own in the meantime: then it already exited.
      this.apply(exitContainer(this.world, id, plan.exitCode));
      done();
    });
  }

  /**
   * `docker kill` (as `rm -f` does): SIGKILL, the process ends at once with 137, and the policy
   * does not restart it (a kill by the user counts as stopped by the user).
   */
  kill(id: string): void {
    this.apply(stopByUser(this.world, id));
    this.apply(exitContainer(this.world, id, 137));
  }

  /**
   * The daemon starts the container: it waits its turn (starts are serialized) and takes
   * `START_LATENCY`. `done` gets the error text if the start failed.
   */
  startContainer(
    id: string,
    done: (error?: string) => void,
    manual = true,
    /** Checked when the daemon's turn comes: false, the start was cancelled (no call). */
    proceed: () => boolean = () => true,
  ): void {
    const begin = Math.max(this.now, this.startsFreeAt);
    this.startsFreeAt = begin + START_LATENCY;
    this.at(begin + START_LATENCY, () => {
      if (!proceed()) return;
      const result = startContainer(this.world, this.behaviors, id, manual, this.host);
      this.world = result.world;
      this.events.push(...result.events);
      done(result.ok ? undefined : result.error);
    });
  }

  /** `volumes`: its anonymous volumes go too (`rm -v`, `down -v`). */
  remove(id: string, volumes = false): void {
    this.apply(removeContainer(this.world, id, volumes));
  }

  add(container: Container): void {
    this.apply(addContainer(this.world, container));
  }
}
