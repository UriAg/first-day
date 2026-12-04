/**
 * The server the terminals connect to: one Docker world shared by every Terminal window and the
 * Browser, advanced by the simulated clock.
 */
import {
  advanceWorld,
  worldRequest,
  type Behaviors,
  type DockerWorld,
  type HttpRequest,
  type HttpResponse,
  type SimEvent,
} from '../simulators/docker';

export class DockerServer {
  world: DockerWorld;
  readonly behaviors: Behaviors;
  private readonly listeners = new Set<() => void>();

  constructor(world: DockerWorld, behaviors: Behaviors) {
    this.world = world;
    this.behaviors = behaviors;
  }

  /** Brings the world up to `now` (simulated ms) and tells the terminals. */
  tick(now: number): void {
    if (now <= this.world.now) return;
    this.world = advanceWorld(this.world, this.behaviors, now - this.world.now);
    for (const listener of this.listeners) listener();
  }

  /** A command changed the world. */
  replaceWorld(world: DockerWorld): void {
    this.world = world;
  }

  /**
   * Back to a snapshot ("Reiniciar acto"), keeping the current time: the snapshot is brought up
   * to now, as if the server had been in that state all along.
   */
  reset(snapshot: DockerWorld): void {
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
