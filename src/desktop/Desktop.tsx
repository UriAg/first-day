import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Panel } from './Panel';
import {
  shortcutsOf,
  type AppDefinition,
  type DesktopNotification,
  type InitialWindow,
} from './types';
import {
  cascadeRect,
  createDesktop,
  onScreenApps,
  stacking,
  visibleRect,
  windowsReducer,
  type DesktopState,
  type Rect,
  type Size,
} from './windows/windowManager';
import { AppWindow, type SnapTarget } from './windows/AppWindow';
import { inline } from './apps/markdownText';
import './desktop.css';

const PANEL_HEIGHT = 40;
/** Distance to the edge (px) at which a dragged window snaps. */
const SNAP_MARGIN = 6;

/** How long a notification stays on screen if nobody touches it. */
const NOTIFICATION_MS = 8000;

interface DesktopProps {
  /** The clock says the UTC time next to the customers' (the SOLID course). */
  showUtc?: boolean;
  /** The company whose notebook it is. */
  company: string;
  apps: AppDefinition[];
  initial?: InitialWindow[];
  /** Badge count per app (for example, unread chat messages). */
  badges?: Record<string, number | string>;
  /** A panel launcher that pulses for a moment. */
  highlight?: string | null;
  /** Asks to open an app from outside (a chapter event). `seq` tells repeated requests apart. */
  openRequest?: { appId: string; seq: number } | undefined;
  notifications?: DesktopNotification[];
  onDismissNotification?: (id: string) => void;
  /** Reports which app is in front (or null if none is visible). */
  onFocusChange?: (appId: string | null) => void;
  /** Reports the apps the user can see (not minimized, not mostly covered), in focus or not. */
  onVisibleChange?: (appIds: string[]) => void;
  /** The user went to an app by its launcher or its window, even if it was already in front. */
  onUseApp?: (appId: string) => void;
  /** Where the notifications start (px): lower, when a window has its buttons in that corner. */
  notificationsTop?: number | undefined;
  /** They come up at the bottom left: what matters in front is at the other side. */
  notificationsBelow?: boolean | undefined;
  /** The menu's "Cerrar sesión": goes back to the course catalog. */
  onLogout?: () => void;
}

function initialArea(): Size {
  const width = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const height = typeof window === 'undefined' ? 800 : window.innerHeight;
  return { width, height: Math.max(0, height - PANEL_HEIGHT) };
}

/** Where a window of an app opens. */
function placeOf(state: DesktopState, app: AppDefinition, frame = app.defaultFrame): Rect {
  if (!frame) return cascadeRect(state, app.defaultSize);
  const { width, height } = state.area;
  const x = Math.round(frame.x * width);
  const y = Math.round(frame.y * height);
  return {
    x,
    y,
    // Its edges are the rounded ones, so two windows side by side leave no gap.
    width: Math.round((frame.x + frame.width) * width) - x,
    height: Math.round((frame.y + frame.height) * height) - y,
  };
}

function initialState(apps: AppDefinition[], initial: InitialWindow[]): DesktopState {
  const area = initialArea();
  return initial.reduce((state, w) => {
    const app = apps.find((a) => a.id === w.id);
    if (!app) return state;
    const rect = placeOf(state, app, w.frame);
    return windowsReducer(state, { type: 'open', id: w.id, rect, layout: w.layout ?? 'normal' });
  }, createDesktop(area));
}

/**
 * Generic simulated Linux desktop: wallpaper with icons, windows and a bottom panel.
 * Each chapter passes its own apps; the desktop knows nothing about Docker.
 */
export function Desktop({
  company,
  apps,
  initial = [],
  badges = {},
  showUtc = false,
  highlight = null,
  openRequest,
  notifications = [],
  onDismissNotification,
  onFocusChange,
  onVisibleChange,
  onUseApp,
  notificationsTop,
  notificationsBelow = false,
  onLogout,
}: DesktopProps) {
  const [state, dispatch] = useReducer(windowsReducer, undefined, () =>
    initialState(apps, initial),
  );
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [selectedIcon, setSelectedIcon] = useState<string | null>(null);
  const [snapPreview, setSnapPreview] = useState<SnapTarget>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps]);

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const observer = new ResizeObserver(() => {
      dispatch({ type: 'setArea', area: { width: area.clientWidth, height: area.clientHeight } });
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  const visibleFocus =
    state.windows.find((w) => w.id === state.focusedId && !w.minimized)?.appId ?? null;
  useEffect(() => {
    onFocusChange?.(visibleFocus);
  }, [visibleFocus, onFocusChange]);
  const onScreenKey = onScreenApps(state).join(' ');
  useEffect(() => {
    onVisibleChange?.(onScreenKey === '' ? [] : onScreenKey.split(' '));
  }, [onScreenKey, onVisibleChange]);

  /** Brings the app's window to the front (its most recent one), or opens the first. */
  const open = useCallback(
    (appId: string) => {
      const app = byId.get(appId);
      if (!app) return;
      const existing = stacking(state)
        .filter((w) => w.appId === appId)
        .at(-1);
      dispatch(
        existing
          ? { type: 'open', id: existing.id }
          : { type: 'open', id: appId, appId, rect: placeOf(state, app) },
      );
    },
    [byId, state],
  );

  /** From a launcher, an icon or the menu. */
  const launch = (appId: string) => {
    open(appId);
    onUseApp?.(appId);
  };

  // An app opened from outside (compared during render, without an effect).
  const [handledOpen, setHandledOpen] = useState<number | undefined>(undefined);
  if (openRequest && openRequest.seq !== handledOpen) {
    setHandledOpen(openRequest.seq);
    open(openRequest.appId);
  }

  // Ids of extra windows (terminal-2, terminal-3…), never reused in the session.
  const windowCount = useRef(new Map<string, number>());
  /** Always a new window, for apps that allow several. */
  const openNew = useCallback(
    (appId: string) => {
      const app = byId.get(appId);
      if (!app) return;
      if (!app.multiWindow) return open(appId);
      const taken = new Set(state.windows.map((w) => w.id));
      let n = windowCount.current.get(appId) ?? 1;
      let id = appId;
      while (taken.has(id)) id = `${appId}-${++n}`;
      windowCount.current.set(appId, n);
      dispatch({ type: 'open', id, appId, rect: cascadeRect(state, app.defaultSize) });
    },
    [byId, state, open],
  );

  // Shortcuts that open a new window (Ctrl+Alt+T). In the capture phase, so the terminal
  // that has the focus does not get the keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const app = apps.find((a) =>
        shortcutsOf(a).some(
          (s) =>
            e.key.toLowerCase() === s.key.toLowerCase() &&
            e.ctrlKey === Boolean(s.ctrl) &&
            e.altKey === Boolean(s.alt) &&
            e.shiftKey === Boolean(s.shift),
        ),
      );
      if (!app) return;
      e.preventDefault();
      e.stopPropagation();
      openNew(app.id);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [apps, openNew]);

  // One stable setter per window, so the apps' effects do not run again on every render.
  const windowIds = state.windows.map((w) => w.id).join(' ');
  const titleSetters = useMemo(
    () =>
      new Map(
        windowIds
          .split(' ')
          .filter(Boolean)
          .map((id) => [
            id,
            (title: string) =>
              setTitles((prev) => (prev[id] === title ? prev : { ...prev, [id]: title })),
          ]),
      ),
    [windowIds],
  );
  const setTitleFor = (id: string) => titleSetters.get(id) ?? (() => undefined);

  const snapTargetAt = useCallback((clientX: number, clientY: number): SnapTarget => {
    const bounds = areaRef.current?.getBoundingClientRect();
    if (!bounds) return null;
    if (clientY <= bounds.top + SNAP_MARGIN) return 'maximized';
    if (clientX <= bounds.left + SNAP_MARGIN) return 'left';
    if (clientX >= bounds.right - SNAP_MARGIN) return 'right';
    return null;
  }, []);

  const preview = snapPreview
    ? visibleRect(
        {
          id: '',
          appId: '',
          rect: { x: 0, y: 0, width: 0, height: 0 },
          layout: snapPreview,
          minimized: false,
          z: 0,
        },
        state.area,
      )
    : null;

  return (
    <div className="desktop">
      <div
        className="desktop__area"
        ref={areaRef}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) setSelectedIcon(null);
        }}
      >
        <ul className="desktop__icons" aria-label="Escritorio">
          {apps
            .filter((a) => a.onDesktop)
            .map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className={`desktop-icon${selectedIcon === a.id ? ' desktop-icon--selected' : ''}`}
                  onClick={() => setSelectedIcon(a.id)}
                  onDoubleClick={() => launch(a.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') launch(a.id);
                  }}
                >
                  <a.icon size={48} />
                  <span>{a.name}</span>
                </button>
              </li>
            ))}
        </ul>

        {preview && (
          <div
            className="desktop__snap-preview"
            style={{
              left: preview.x,
              top: preview.y,
              width: preview.width,
              height: preview.height,
            }}
          />
        )}

        <ol
          className={`notifications${notificationsBelow ? ' notifications--below' : ''}`}
          aria-label="Notificaciones"
          style={
            notificationsTop === undefined || notificationsBelow
              ? undefined
              : { top: notificationsTop }
          }
        >
          {notifications.map((n) => (
            <NotificationToast
              key={n.id}
              notification={n}
              icon={byId.get(n.appId)?.icon}
              appName={byId.get(n.appId)?.name ?? ''}
              onOpen={() => {
                open(n.appId);
                n.onOpen?.();
                onDismissNotification?.(n.id);
              }}
              onDismiss={() => onDismissNotification?.(n.id)}
            />
          ))}
        </ol>

        {/* In opening order, stacked by z-index: moving a window's node to raise it would
            reset its scroll (the chat would jump to the top). */}
        {state.windows.map((w) => {
          const app = byId.get(w.appId);
          if (!app) return null;
          const focused = state.focusedId === w.id && !w.minimized;
          const setTitle = setTitleFor(w.id);
          return (
            <AppWindow
              key={w.id}
              id={w.id}
              title={titles[w.id] ?? app.title ?? app.name}
              icon={<app.icon size={18} />}
              rect={visibleRect(w, state.area)}
              freeRect={w.rect}
              layout={w.layout}
              z={w.z}
              focused={focused}
              minimized={w.minimized}
              dispatch={dispatch}
              onUse={() => onUseApp?.(w.appId)}
              snapTargetAt={snapTargetAt}
              onSnapPreview={setSnapPreview}
            >
              {app.render({
                focused,
                setTitle,
                openApp: open,
                close: () => dispatch({ type: 'close', id: w.id }),
              })}
            </AppWindow>
          );
        })}
      </div>

      <Panel
        company={company}
        apps={apps}
        windows={state.windows}
        titles={Object.fromEntries(
          state.windows.map((w) => {
            const app = byId.get(w.appId);
            return [w.id, titles[w.id] ?? app?.title ?? app?.name ?? w.id];
          }),
        )}
        focusedId={state.focusedId}
        badges={badges}
        highlight={highlight}
        showUtc={showUtc}
        onLogout={onLogout}
        open={launch}
        dispatch={dispatch}
      />
    </div>
  );
}

function NotificationToast({
  notification,
  icon: Icon,
  appName,
  onOpen,
  onDismiss,
}: {
  notification: DesktopNotification;
  icon: AppDefinition['icon'] | undefined;
  appName: string;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, NOTIFICATION_MS);
    return () => clearTimeout(timer);
    // Only on mount: the timer does not restart if the callback changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <li className="notification">
      <button type="button" className="notification__body" onClick={onOpen}>
        {Icon && <Icon size={32} />}
        <span>
          <span className="notification__app">{appName} · ahora</span>
          <strong>{notification.title}</strong>
          <span>{inline(notification.body)}</span>
        </span>
      </button>
      <button
        type="button"
        className="notification__close"
        aria-label="Descartar notificación"
        onClick={onDismiss}
      >
        ×
      </button>
    </li>
  );
}
