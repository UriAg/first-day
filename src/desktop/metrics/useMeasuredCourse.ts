import { useCallback, useEffect, useRef } from 'react';
import type { Chapter, EngineEvent, EngineState } from '../../engine';
import { minutesRange, PAUSE_MS, readActive, writeActive } from './activeTime';
import { send } from './send';
import { stepsBetween } from './steps';

/**
 * Measures a course from its engine's state. `useMissions` calls it, so every course has it.
 * `fresh`: nothing was saved, so the first act starts now. Returns what to call on a restart,
 * which the state alone does not tell from other changes.
 */
export function useMeasuredCourse<W, E extends EngineEvent>(
  chapter: Chapter<W, E>,
  state: EngineState<W, E>,
  fresh: boolean,
): () => void {
  const { slug, acts } = chapter;
  const before = useRef<EngineState<W, E> | null>(null);
  const active = useRef({ act: -1, ms: 0, at: 0 });

  useEffect(() => {
    const last = before.current;
    before.current = state;
    const act = acts[state.act]?.id ?? 'act';
    const time = active.current;
    if (time.act !== state.act) {
      active.current = { ...time, act: state.act, ms: readActive(slug, state.act) };
    }
    if (last === null) {
      if (fresh) send(slug, act, 'start');
      return;
    }
    if (last === state) return;
    for (const step of stepsBetween(last, state, act)) send(slug, ...step);
    if (state.actDone && !last.actDone) {
      send(slug, act, 'minutes', minutesRange(active.current.ms));
    }
  }, [slug, acts, state, fresh]);

  useEffect(() => {
    const onInput = () => {
      const time = active.current;
      const now = Date.now();
      // Once a second is enough, and the first one only starts the count.
      if (now - time.at < 1000) return;
      if (time.at > 0) time.ms += Math.min(now - time.at, PAUSE_MS);
      time.at = now;
      writeActive(slug, time.act, time.ms);
    };
    window.addEventListener('keydown', onInput, true);
    window.addEventListener('pointerdown', onInput, true);
    return () => {
      window.removeEventListener('keydown', onInput, true);
      window.removeEventListener('pointerdown', onInput, true);
    };
  }, [slug]);

  return useCallback(() => {
    const time = active.current;
    time.ms = 0;
    writeActive(slug, time.act, 0);
    send(slug, acts[time.act]?.id ?? 'act', 'restart');
  }, [slug, acts]);
}
