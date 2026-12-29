/**
 * The world's clock: the course starts at a fixed simulated time and then advances with real
 * time (1 simulated second = 1 real second). The lock screen, the panel, the chat and the
 * server all read the same clock. Without a provider it is the real clock.
 */
import { createContext, useContext, useEffect, useState } from 'react';

export interface SimClock {
  /** Simulated now, in ms since the epoch (UTC). */
  now(): number;
  /**
   * Jumps forward to `time` if it is later (a new act starts the next morning). The clock
   * never goes back.
   */
  advanceTo(time: number): void;
  /** Hears of the jumps. Returns how to stop. */
  onJump?(listener: () => void): () => void;
}

export function createSimClock(start: number, realNow: () => number = Date.now): SimClock {
  let origin = start - realNow();
  const now = () => origin + realNow();
  const listeners = new Set<() => void>();
  return {
    now,
    advanceTo: (time) => {
      if (time <= now()) return;
      origin += time - now();
      // It may be called while React draws: who listens is told after.
      queueMicrotask(() => listeners.forEach((listener) => listener()));
    },
    onJump: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const realClock: SimClock = { now: () => Date.now(), advanceTo: () => {} };

/** Provide it with `<ClockContext value={clock}>` around a course. */
export const ClockContext = createContext<SimClock>(realClock);

export function useSimClock(): SimClock {
  return useContext(ClockContext);
}

/** The current simulated date, refreshed every `everyMs`. */
export function useNow(everyMs = 15_000): Date {
  const clock = useSimClock();
  const [now, setNow] = useState(() => new Date(clock.now()));
  useEffect(() => {
    const refresh = () => setNow(new Date(clock.now()));
    const timer = setInterval(refresh, everyMs);
    // The next morning has to be seen at once: «Hoy» is another day.
    const stop = clock.onJump?.(refresh);
    return () => {
      clearInterval(timer);
      stop?.();
    };
  }, [clock, everyMs]);
  return now;
}
