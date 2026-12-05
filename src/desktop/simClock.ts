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
}

export function createSimClock(start: number, realNow: () => number = Date.now): SimClock {
  let origin = start - realNow();
  const now = () => origin + realNow();
  return {
    now,
    advanceTo: (time) => {
      if (time > now()) origin += time - now();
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
    const timer = setInterval(() => setNow(new Date(clock.now())), everyMs);
    return () => clearInterval(timer);
  }, [clock, everyMs]);
  return now;
}
