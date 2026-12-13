import { describe, expect, it } from 'vitest';
import {
  createDesktop,
  onScreenApps,
  visibleRect,
  windowsReducer,
  type DesktopState,
  type WindowAction,
} from './windowManager';

const AREA = { width: 1200, height: 800 };

function nth(state: DesktopState, index: number) {
  const win = state.windows[index];
  if (!win) throw new Error(`no hay ventana ${index}`);
  return win;
}

function apply(...actions: WindowAction[]): DesktopState {
  return actions.reduce(windowsReducer, createDesktop(AREA));
}

const open = (id: string): WindowAction => ({
  type: 'open',
  id,
  rect: { x: 100, y: 100, width: 600, height: 400 },
});

describe('window manager', () => {
  it('an app is on screen unless minimized or mostly covered by a window in front', () => {
    const side: WindowAction = {
      type: 'open',
      id: 'terminal',
      rect: { x: 700, y: 100, width: 450, height: 400 },
    };
    // Beside each other: both seen, whichever has the focus.
    expect(onScreenApps(apply(open('charla'), side))).toEqual(['charla', 'terminal']);
    // The Terminal right on top of Charla: Charla is not seen.
    expect(onScreenApps(apply(open('charla'), open('terminal')))).toEqual(['terminal']);
    expect(onScreenApps(apply(open('charla'), { type: 'minimize', id: 'charla' }))).toEqual([]);
  });

  it('opening focuses the new window and brings it to the front', () => {
    const s = apply(open('terminal'), open('charla'));
    expect(s.focusedId).toBe('charla');
    expect(s.windows.find((w) => w.id === 'charla')?.z).toBeGreaterThan(
      s.windows.find((w) => w.id === 'terminal')?.z ?? Infinity,
    );
  });

  it('opening an app that is already open does not duplicate it: it shows and focuses it', () => {
    const s = apply(
      open('terminal'),
      open('charla'),
      { type: 'minimize', id: 'terminal' },
      open('terminal'),
    );
    expect(s.windows).toHaveLength(2);
    expect(s.windows.find((w) => w.id === 'terminal')?.minimized).toBe(false);
    expect(s.focusedId).toBe('terminal');
  });

  it('minimizing moves focus to the topmost visible window', () => {
    const s = apply(open('a'), open('b'), open('c'), { type: 'minimize', id: 'c' });
    expect(s.focusedId).toBe('b');
  });

  it('the panel button minimizes the focused window and restores the others', () => {
    let s = apply(open('a'), open('b'));
    s = windowsReducer(s, { type: 'activate', id: 'b' });
    expect(s.windows.find((w) => w.id === 'b')?.minimized).toBe(true);
    s = windowsReducer(s, { type: 'activate', id: 'b' });
    expect(s.windows.find((w) => w.id === 'b')?.minimized).toBe(false);
    expect(s.focusedId).toBe('b');
    s = windowsReducer(s, { type: 'activate', id: 'a' });
    expect(s.focusedId).toBe('a');
  });

  it('closing removes the window and focuses the next one', () => {
    const s = apply(open('a'), open('b'), { type: 'close', id: 'b' });
    expect(s.windows.map((w) => w.id)).toEqual(['a']);
    expect(s.focusedId).toBe('a');
  });

  it('maximizing fills the area and restoring brings back the previous size', () => {
    let s = apply(open('a'), { type: 'toggleMaximize', id: 'a' });
    const win = () => nth(s, 0);
    expect(visibleRect(win(), AREA)).toEqual({ x: 0, y: 0, width: 1200, height: 800 });
    s = windowsReducer(s, { type: 'toggleMaximize', id: 'a' });
    expect(visibleRect(win(), AREA)).toEqual({ x: 100, y: 100, width: 600, height: 400 });
  });

  it('snapped halves adapt when the desktop size changes', () => {
    let s = apply(
      open('a'),
      open('b'),
      { type: 'snap', id: 'a', layout: 'left' },
      {
        type: 'snap',
        id: 'b',
        layout: 'right',
      },
    );
    expect(visibleRect(nth(s, 0), s.area)).toEqual({ x: 0, y: 0, width: 600, height: 800 });
    s = windowsReducer(s, { type: 'setArea', area: { width: 1001, height: 700 } });
    expect(visibleRect(nth(s, 1), s.area)).toEqual({ x: 500, y: 0, width: 501, height: 700 });
  });

  it('dragging a snapped window releases it with its free size', () => {
    const s = apply(
      open('a'),
      { type: 'snap', id: 'a', layout: 'left' },
      { type: 'move', id: 'a', x: 50, y: 60 },
    );
    expect(s.windows[0]).toMatchObject({
      layout: 'normal',
      rect: { x: 50, y: 60, width: 600, height: 400 },
    });
  });

  it('the title bar never goes out of reach', () => {
    const s = apply(open('a'), { type: 'move', id: 'a', x: -5000, y: -50 });
    expect(nth(s, 0).rect.x).toBe(80 - 600);
    expect(nth(s, 0).rect.y).toBe(0);
    const t = windowsReducer(s, { type: 'move', id: 'a', x: 5000, y: 5000 });
    expect(nth(t, 0).rect).toMatchObject({ x: 1200 - 80, y: 800 - 36 });
  });

  it('resizing respects the minimum size', () => {
    const s = apply(open('a'), { type: 'resize', id: 'a', width: 10, height: 10 });
    expect(nth(s, 0).rect).toMatchObject({ width: 320, height: 200 });
  });

  it('ignores actions on windows that do not exist', () => {
    const s = apply(open('a'));
    for (const type of ['focus', 'minimize', 'activate', 'toggleMaximize'] as const) {
      expect(windowsReducer(s, { type, id: 'nope' })).toBe(s);
    }
  });

  it('an app can have several windows: each one has its id and remembers its app', () => {
    const s = apply(open('terminal'), { type: 'open', id: 'terminal-2', appId: 'terminal' });
    expect(s.windows.map((w) => [w.id, w.appId])).toEqual([
      ['terminal', 'terminal'],
      ['terminal-2', 'terminal'],
    ]);
    expect(s.focusedId).toBe('terminal-2');
    const closed = windowsReducer(s, { type: 'close', id: 'terminal-2' });
    expect(closed.windows.map((w) => w.id)).toEqual(['terminal']);
    expect(closed.focusedId).toBe('terminal');
  });
});
