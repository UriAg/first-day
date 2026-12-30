import type { ComponentType, ReactNode } from 'react';
import type { Size, WindowLayout } from './windows/windowManager';

/** What the desktop passes to an open app. */
export interface AppContext {
  /** The window is in front and not minimized. */
  focused: boolean;
  /** Changes the window title (for example, the terminal shows the directory). */
  setTitle: (title: string) => void;
  /** Opens another desktop app (for example, a chat link opens the browser). */
  openApp: (id: string) => void;
  /** Closes this window (for example, the shell of a terminal ended). */
  close: () => void;
}

/** Desktop notification, like on a real Linux desktop. Clicking it opens its app. */
export interface DesktopNotification {
  id: string;
  appId: string;
  title: string;
  body: string;
  /** Besides opening its app: what else opening it does (for example, picking a tab). */
  onOpen?: () => void;
}

/** A desktop app. Each chapter builds its desktop with its own list. */
export interface AppDefinition {
  id: string;
  /** Name in the menu, on the desktop and in the panel. */
  name: string;
  /** Initial window title (defaults to the name). */
  title?: string;
  icon: ComponentType<{ size?: number }>;
  defaultSize: Size;
  /** Where it opens, in fractions of the area, instead of its size in the middle. */
  defaultFrame?: Frame;
  /** Shown as an icon on the desktop. */
  onDesktop?: boolean;
  /** Shown as a pinned launcher in the panel. */
  pinned?: boolean;
  /**
   * Can have several windows at once (terminals). Launchers bring the existing one to the front;
   * `newWindowShortcut` always opens another.
   */
  multiWindow?: boolean;
  /**
   * Keyboard shortcuts that open a new window of the app, like Ctrl+Alt+T for the terminal.
   * The first one is the usual one; the others are alternatives for when the operating system
   * takes the first (outside fullscreen the page never gets the keys the system uses).
   */
  newWindowShortcut?: Shortcut | Shortcut[];
  render: (ctx: AppContext) => ReactNode;
}

export interface Shortcut {
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  key: string;
}

/** `Ctrl+Alt+T`. */
export const formatShortcut = (s: Shortcut): string =>
  [s.ctrl && 'Ctrl', s.alt && 'Alt', s.shift && 'Shift', s.key.toUpperCase()]
    .filter(Boolean)
    .join('+');

export const shortcutsOf = (app: { newWindowShortcut?: Shortcut | Shortcut[] }): Shortcut[] =>
  app.newWindowShortcut === undefined
    ? []
    : Array.isArray(app.newWindowShortcut)
      ? app.newWindowShortcut
      : [app.newWindowShortcut];

/** Fractions of the area, from 0 to 1. */
export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A window the desktop opens on start, positioned relative to the area. */
export interface InitialWindow {
  id: string;
  layout?: WindowLayout;
  /** Missing: the app's own place. */
  frame?: Frame;
}
