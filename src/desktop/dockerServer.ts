/**
 * The server the terminals connect to: one Docker world shared by every Terminal window,
 * advanced by the simulated clock. In B3 this moves to a store shared with the mission engine.
 */
import { advanceWorld, type Behaviors, type DockerWorld } from '../simulators/docker';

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

  /** A command changed the world (in B2, only reads: `exec` sessions and printed logs). */
  replaceWorld(world: DockerWorld): void {
    this.world = world;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
