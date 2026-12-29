interface Timer {
  id: number;
  at: number;
  every: number | undefined;
  run: () => void;
}

/**
 * Timers in simulated time: nothing waits. When a test or a call is waiting for one, it fires at
 * once and the clock jumps to its time.
 */
export class Timers {
  /** Simulated ms spent waiting. */
  elapsed = 0;
  /** With `vi.useFakeTimers()`, what is scheduled never fires on its own. */
  fake = false;
  private nextId = 1;
  private pending: Timer[] = [];

  add(callback: unknown, delay: number, args: unknown[], repeat: boolean): number {
    const id = this.nextId++;
    if (this.fake) return id;
    const wait = delay >= 1 ? Math.trunc(delay) : 1; // Node: 0, negative or NaN wait 1 ms
    const run = () => {
      if (typeof callback === 'function') (callback as (...a: unknown[]) => void)(...args);
    };
    this.pending.push({ id, at: this.elapsed + wait, every: repeat ? wait : undefined, run });
    return id;
  }

  clear(id: unknown): void {
    this.pending = this.pending.filter((timer) => timer.id !== id);
  }

  /** Fires the next timer that is due before `limit`. False when there is none. */
  fireNext(limit: number): boolean {
    const next = this.pending.reduce<Timer | undefined>(
      (first, timer) => (first === undefined || timer.at < first.at ? timer : first),
      undefined,
    );
    if (!next || next.at > limit) return false;
    this.clear(next.id);
    this.elapsed = Math.max(this.elapsed, next.at);
    if (next.every !== undefined) this.pending.push({ ...next, at: next.at + next.every });
    next.run();
    return true;
  }

  reset(): void {
    this.elapsed = 0;
    this.fake = false;
    this.pending = [];
  }
}
