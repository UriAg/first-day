/**
 * One tab per course. The course is saved in localStorage, which every tab shares: with two open,
 * the last one to save would erase what the user did in the other. The tab that plays holds a
 * lock (Web Locks: the browser frees it when the tab closes or crashes); another one can ask for
 * it, and then the first one saves, steps aside and lets it go.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { storage } from './storage';

/** `asking`: not known yet. `taking`: waiting for the other tab to save and let go. */
export type CourseTab = 'asking' | 'mine' | 'elsewhere' | 'taking';

const name = (slug: string) => `primer-dia.course.${slug}`;

/** What the tabs tell each other. `saved`: everything is written, `mark` last of all. */
type Message = { type: 'take' } | { type: 'saved'; mark: string };

const markKey = (slug: string) => `primer-dia.handoff.${slug}`;

/** How long the second tab waits for what the first one saved before it goes on without it. */
const HANDOFF_MS = 2_000;

/**
 * Another tab's writes to localStorage take a moment to be seen in this one. The first tab writes
 * a mark after everything else: once the mark is here, so is the rest.
 */
async function arrived(slug: string, mark: () => string | undefined): Promise<void> {
  const until = Date.now() + HANDOFF_MS;
  while (Date.now() < until) {
    const expected = mark();
    if (expected !== undefined && storage()?.getItem(markKey(slug)) === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

/** Browsers without the API (and tests) play as before, with no check. */
const supported = () =>
  typeof navigator !== 'undefined' &&
  'locks' in navigator &&
  typeof BroadcastChannel !== 'undefined';

export function useCourseTab(slug: string): { tab: CourseTab; take: () => void } {
  const [tab, setTab] = useState<CourseTab>(() => (supported() ? 'asking' : 'mine'));
  const ask = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!supported()) return;
    let live = true;
    let release: (() => void) | undefined;
    let mark: string | undefined;
    const channel = new BroadcastChannel(name(slug));
    const waiting = new AbortController();

    /** The lock is held until the returned promise ends. */
    const hold = () => {
      if (!live) return undefined;
      setTab('mine');
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    // After a tick, so an effect that is undone at once (StrictMode) never asks for the lock.
    const timer = setTimeout(() => {
      void navigator.locks.request(name(slug), { ifAvailable: true }, (lock) => {
        if (lock) return hold();
        if (live) setTab('elsewhere');
        return undefined;
      });
    }, 0);

    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.type === 'saved') {
        mark = data.mark;
        return;
      }
      if (!release) return;
      // The desktop closes first (it saves as it does), and only then the other tab starts.
      flushSync(() => setTab('elsewhere'));
      const saved = crypto.randomUUID();
      try {
        storage()?.setItem(markKey(slug), saved);
      } catch {
        // No room: the other tab waits its time and goes on.
      }
      channel.postMessage({ type: 'saved', mark: saved } satisfies Message);
      release();
      release = undefined;
    };
    ask.current = () => {
      setTab('taking');
      mark = undefined;
      channel.postMessage({ type: 'take' } satisfies Message);
      navigator.locks
        .request(name(slug), { signal: waiting.signal }, async () => {
          await arrived(slug, () => mark);
          return hold();
        })
        .catch(() => undefined /* The user left while waiting. */);
    };

    return () => {
      live = false;
      clearTimeout(timer);
      waiting.abort();
      channel.close();
      release?.();
    };
  }, [slug]);

  const take = useCallback(() => ask.current(), []);
  return { tab, take };
}
