/**
 * The server the terminals connect to: one Docker world and one filesystem shared by every
 * Terminal window and the Browser, advanced by the simulated clock.
 */
import {
  type BuildHooks,
  advanceWorld,
  advanceWorldEvents,
  worldRequest,
  type Behaviors,
  type DockerWorld,
  type HttpRequest,
  type HttpResponse,
  type SimEvent,
} from '../simulators/docker';
import type { VirtualFS } from '../simulators/shell';

export class DockerServer {
  world: DockerWorld;
  /** The server's disk (`/srv/lumen/.env`…): what one Terminal changes, the others see. */
  files: VirtualFS;
  /** Seq of the last world effect (of the engine's transcript) already applied to `files`. */
  effectSeq: number;
  readonly behaviors: Behaviors;
  /** What the chapter says `RUN` steps do in `docker build` (Acts 4 and 5). */
  readonly hooks: BuildHooks | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(
    world: DockerWorld,
    files: VirtualFS,
    behaviors: Behaviors,
    effectSeq = 0,
    hooks?: BuildHooks,
  ) {
    this.world = world;
    this.files = files;
    this.effectSeq = effectSeq;
    this.behaviors = behaviors;
    this.hooks = hooks;
  }

  /** A command changed the disk. */
  replaceFiles(files: VirtualFS): void {
    this.files = files;
  }

  /**
   * Applies the world effects of the transcript that are newer than the last one applied: to the
   * disk, and to the Docker world if `applyWorld` is given (a push to the repo's remote).
   */
  applyEffects(
    entries: readonly { kind: string; seq: number; effect?: string }[],
    apply: (files: VirtualFS, effect: string, now: number) => VirtualFS,
    applyWorld?: (world: DockerWorld, effect: string) => DockerWorld,
  ): void {
    let changed = false;
    for (const entry of entries) {
      if (entry.kind !== 'effect' || entry.effect === undefined || entry.seq <= this.effectSeq) {
        continue;
      }
      this.files = apply(this.files, entry.effect, this.world.now);
      if (applyWorld) {
        const world = applyWorld(this.world, entry.effect);
        changed ||= world !== this.world;
        this.world = world;
      }
      this.effectSeq = entry.seq;
    }
    if (changed) for (const listener of this.listeners) listener();
  }

  /**
   * Brings the world up to `now` (simulated ms) and tells the terminals. Returns what happened on
   * its own meanwhile (an OOM kill, a restart by the policy…), for the missions and the Map.
   */
  tick(now: number): SimEvent[] {
    if (now <= this.world.now) return [];
    const advanced = advanceWorldEvents(this.world, this.behaviors, now - this.world.now);
    this.world = advanced.world;
    for (const listener of this.listeners) listener();
    return advanced.events;
  }

  /** A command changed the world. */
  replaceWorld(world: DockerWorld): void {
    this.world = world;
  }

  /**
   * Back to a snapshot ("Reiniciar acto"), keeping the current time: the snapshot is brought up
   * to now, as if the server had been in that state all along.
   */
  reset(snapshot: DockerWorld, files?: VirtualFS, effectSeq?: number): void {
    if (files) this.files = files;
    if (effectSeq !== undefined) this.effectSeq = effectSeq;
    const now = this.world.now;
    this.world =
      now > snapshot.now ? advanceWorld(snapshot, this.behaviors, now - snapshot.now) : snapshot;
    for (const listener of this.listeners) listener();
  }

  /** A request from outside (the notebook's Browser) to a published port. */
  request(
    port: number,
    req: Omit<HttpRequest, 'from' | 'host'>,
  ): { response: HttpResponse | null; events: SimEvent[] } {
    const result = worldRequest(this.world, this.behaviors, port, req);
    this.world = result.world;
    return { response: result.response, events: result.events };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
