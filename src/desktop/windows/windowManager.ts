/**
 * Window manager for the simulated desktop. It is a pure reducer (no React) so it can be
 * tested: open, focus, move, resize, minimize, maximize and snap to halves.
 * A window has its own id and the id of its app: most apps have one window (same id), but a
 * terminal can have several.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** How the window is placed: free, maximized or on one half of the screen. */
export type WindowLayout = 'normal' | 'maximized' | 'left' | 'right';

export interface WindowState {
  id: string;
  /** The app shown in the window. */
  appId: string;
  /** Position and size when the window is free (and restored to when un-snapping). */
  rect: Rect;
  layout: WindowLayout;
  minimized: boolean;
  z: number;
}

export interface DesktopState {
  /** Usable desktop area (without the panel). */
  area: Size;
  windows: WindowState[];
  focusedId: string | null;
  nextZ: number;
}

export type WindowAction =
  | { type: 'open'; id: string; appId?: string; rect?: Rect; layout?: WindowLayout }
  | { type: 'close'; id: string }
  | { type: 'focus'; id: string }
  | { type: 'minimize'; id: string }
  /** Click on the panel button: minimizes if in front; otherwise shows and focuses it. */
  | { type: 'activate'; id: string }
  | { type: 'toggleMaximize'; id: string }
  | { type: 'snap'; id: string; layout: WindowLayout }
  | { type: 'move'; id: string; x: number; y: number }
  | { type: 'resize'; id: string; width: number; height: number }
  | { type: 'setArea'; area: Size };

export const MIN_SIZE: Size = { width: 320, height: 200 };
/** The minimum part of the window that always stays visible so it can be grabbed. */
const GRIP = 80;
const TITLEBAR = 36;

export function createDesktop(area: Size): DesktopState {
  return { area, windows: [], focusedId: null, nextZ: 1 };
}

/** On-screen rectangle for the layout: halves and maximized adapt to the area. */
export function visibleRect(win: WindowState, area: Size): Rect {
  const half = Math.floor(area.width / 2);
  switch (win.layout) {
    case 'maximized':
      return { x: 0, y: 0, width: area.width, height: area.height };
    case 'left':
      return { x: 0, y: 0, width: half, height: area.height };
    case 'right':
      return { x: half, y: 0, width: area.width - half, height: area.height };
    case 'normal':
      return win.rect;
  }
}

/** Cascaded position, for windows opened without one. */
export function cascadeRect(state: DesktopState, size: Size): Rect {
  const offset = (state.windows.length % 6) * 28;
  const width = Math.min(size.width, state.area.width);
  const height = Math.min(size.height, state.area.height);
  return {
    x: Math.max(0, Math.floor((state.area.width - width) / 2) - 84 + offset),
    y: Math.max(0, Math.floor((state.area.height - height) / 2) - 56 + offset),
    width,
    height,
  };
}

export function windowsReducer(state: DesktopState, action: WindowAction): DesktopState {
  switch (action.type) {
    case 'setArea':
      return {
        ...state,
        area: action.area,
        windows: state.windows.map((w) => ({ ...w, rect: clampRect(w.rect, action.area) })),
      };
    case 'open': {
      const existing = find(state, action.id);
      if (existing) return raise(update(state, action.id, { minimized: false }), action.id);
      const rect = clampRect(
        action.rect ?? cascadeRect(state, { width: 720, height: 480 }),
        state.area,
      );
      const win: WindowState = {
        id: action.id,
        appId: action.appId ?? action.id,
        rect,
        layout: action.layout ?? 'normal',
        minimized: false,
        z: state.nextZ,
      };
      return {
        ...state,
        windows: [...state.windows, win],
        focusedId: win.id,
        nextZ: state.nextZ + 1,
      };
    }
    case 'close': {
      const windows = state.windows.filter((w) => w.id !== action.id);
      const focusedId = state.focusedId === action.id ? topmost(windows) : state.focusedId;
      return { ...state, windows, focusedId };
    }
    case 'focus':
      return find(state, action.id) ? raise(state, action.id) : state;
    case 'minimize': {
      if (!find(state, action.id)) return state;
      const next = update(state, action.id, { minimized: true });
      const focusedId = state.focusedId === action.id ? topmost(next.windows) : state.focusedId;
      return { ...next, focusedId };
    }
    case 'activate': {
      const win = find(state, action.id);
      if (!win) return state;
      if (state.focusedId === win.id && !win.minimized) {
        return windowsReducer(state, { type: 'minimize', id: win.id });
      }
      return raise(update(state, win.id, { minimized: false }), win.id);
    }
    case 'toggleMaximize': {
      const win = find(state, action.id);
      if (!win) return state;
      const layout = win.layout === 'maximized' ? 'normal' : 'maximized';
      return raise(update(state, win.id, { layout }), win.id);
    }
    case 'snap':
      return find(state, action.id)
        ? raise(update(state, action.id, { layout: action.layout }), action.id)
        : state;
    case 'move': {
      const win = find(state, action.id);
      if (!win) return state;
      // Dragging a snapped window "releases" it with its free size, like in Cinnamon or GNOME.
      const rect = clampRect({ ...win.rect, x: action.x, y: action.y }, state.area);
      return update(state, win.id, { rect, layout: 'normal' });
    }
    case 'resize': {
      const win = find(state, action.id);
      if (!win) return state;
      const base = visibleRect(win, state.area);
      const rect = clampRect(
        {
          ...base,
          width: Math.max(MIN_SIZE.width, action.width),
          height: Math.max(MIN_SIZE.height, action.height),
        },
        state.area,
      );
      return update(state, win.id, { rect, layout: 'normal' });
    }
  }
}

/** Visible windows ordered back to front. */
/**
 * The apps the user can see: a window that is not minimized and not mostly covered (half or
 * more of it) by the windows in front of it.
 */
export function onScreenApps(state: DesktopState): string[] {
  const open = state.windows.filter((w) => !w.minimized);
  const seen = open.filter((w) => {
    const r = visibleRect(w, state.area);
    const area = r.width * r.height;
    if (area <= 0) return false;
    const covered = open
      .filter((o) => o.z > w.z)
      .map((o) => visibleRect(o, state.area))
      .reduce((max, o) => {
        const x = Math.max(0, Math.min(r.x + r.width, o.x + o.width) - Math.max(r.x, o.x));
        const y = Math.max(0, Math.min(r.y + r.height, o.y + o.height) - Math.max(r.y, o.y));
        return Math.max(max, x * y);
      }, 0);
    return covered < area / 2;
  });
  return [...new Set(seen.map((w) => w.appId))].sort();
}

export function stacking(state: DesktopState): WindowState[] {
  return [...state.windows].sort((a, b) => a.z - b.z);
}

function find(state: DesktopState, id: string): WindowState | undefined {
  return state.windows.find((w) => w.id === id);
}

function update(state: DesktopState, id: string, patch: Partial<WindowState>): DesktopState {
  return { ...state, windows: state.windows.map((w) => (w.id === id ? { ...w, ...patch } : w)) };
}

function raise(state: DesktopState, id: string): DesktopState {
  return {
    ...update(state, id, { z: state.nextZ }),
    focusedId: id,
    nextZ: state.nextZ + 1,
  };
}

function topmost(windows: WindowState[]): string | null {
  const visible = windows.filter((w) => !w.minimized).sort((a, b) => b.z - a.z);
  return visible[0]?.id ?? null;
}

/** Keeps the window inside the area, with the title bar always reachable. */
function clampRect(rect: Rect, area: Size): Rect {
  const width = Math.min(
    Math.max(rect.width, MIN_SIZE.width),
    Math.max(area.width, MIN_SIZE.width),
  );
  const height = Math.min(
    Math.max(rect.height, MIN_SIZE.height),
    Math.max(area.height, MIN_SIZE.height),
  );
  const x = Math.min(Math.max(rect.x, GRIP - width), Math.max(0, area.width - GRIP));
  const y = Math.min(Math.max(rect.y, 0), Math.max(0, area.height - TITLEBAR));
  return { x, y, width, height };
}
