import { useCallback, useEffect, useState } from 'react';

/**
 * Keyboard Lock API (Chromium only, not in the TS DOM lib yet). While the page is in fullscreen
 * it receives the keys the operating system would take (Alt+Tab, the Windows key, Ctrl+Alt+T on
 * desktops that bind it), so the simulated desktop can use them. Holding Esc always leaves.
 */
interface KeyboardLock {
  lock: (codes?: string[]) => Promise<void>;
  unlock: () => void;
}

const keyboardOf = (): KeyboardLock | undefined =>
  (navigator as Navigator & { keyboard?: Partial<KeyboardLock> }).keyboard?.lock
    ? (navigator as Navigator & { keyboard: KeyboardLock }).keyboard
    : undefined;

/** The browser can capture the system shortcuts (only in fullscreen). */
export const canLockKeyboard = (): boolean => keyboardOf() !== undefined;

const canFullscreen = (): boolean =>
  typeof document !== 'undefined' &&
  typeof document.documentElement.requestFullscreen === 'function';

/**
 * Fullscreen with the keyboard locked: the "immersive" mode of the simulated computer.
 * Entering needs a user gesture (a click). Leaving fullscreen (Esc held, F11) releases the lock.
 */
export function useImmersive() {
  const [active, setActive] = useState(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );

  useEffect(() => {
    const onChange = () => {
      const on = Boolean(document.fullscreenElement);
      setActive(on);
      if (!on) keyboardOf()?.unlock();
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        keyboardOf()?.unlock();
        await document.exitFullscreen();
        return;
      }
      await document.documentElement.requestFullscreen();
      // With no list it locks every key the browser can lock.
      await keyboardOf()?.lock();
    } catch {
      // The browser refused (no gesture, an iframe without permission): stay as we are.
    }
  }, []);

  return { supported: canFullscreen(), active, locks: canLockKeyboard(), toggle };
}
