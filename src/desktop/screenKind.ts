/** Narrower than this, the desktop does not fit: the Terminal and an app side by side. */
export const MIN_WIDTH = 1024;

export type ScreenKind = 'ok' | 'phone' | 'narrow';

/**
 * What the screen is: a phone or tablet (a touch screen with no mouse or trackpad), a computer
 * window too narrow, or fine. Not the user agent: what the device can do and the window's width.
 */
export function screenKind(win: Window | undefined = globalThis.window): ScreenKind {
  if (!win || typeof win.matchMedia !== 'function') return 'ok';
  const touchOnly =
    win.matchMedia('(pointer: coarse)').matches && !win.matchMedia('(any-pointer: fine)').matches;
  if (touchOnly) return 'phone';
  return win.innerWidth < MIN_WIDTH ? 'narrow' : 'ok';
}
