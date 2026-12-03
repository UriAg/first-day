import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Panel } from './Panel';
import type { AppDefinition, DesktopNotification, InitialWindow } from './tipos';
import {
  cascadeRect,
  createDesktop,
  stacking,
  visibleRect,
  windowsReducer,
  type DesktopState,
  type Size,
} from './ventanas/gestor';
import { Ventana, type SnapTarget } from './ventanas/Ventana';
import './escritorio.css';

const PANEL_HEIGHT = 40;
/** Distancia al borde (en px) a la que una ventana arrastrada se acomoda. */
const SNAP_MARGIN = 6;

/** Tiempo que una notificación queda en pantalla si nadie la toca. */
const NOTIFICATION_MS = 8000;

interface EscritorioProps {
  apps: AppDefinition[];
  initial?: InitialWindow[];
  /** Aviso de novedades por app (por ejemplo, mensajes sin leer en el chat). */
  badges?: Record<string, number>;
  notifications?: DesktopNotification[];
  onDismissNotification?: (id: string) => void;
  /** Avisa qué app quedó al frente (o null si no hay ninguna visible). */
  onFocusChange?: (appId: string | null) => void;
  /** "Cerrar sesión" del menú: vuelve a la pantalla de inicio para elegir otro curso. */
  onLogout?: () => void;
}

function initialArea(): Size {
  const width = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const height = typeof window === 'undefined' ? 800 : window.innerHeight;
  return { width, height: Math.max(0, height - PANEL_HEIGHT) };
}

function initialState(apps: AppDefinition[], initial: InitialWindow[]): DesktopState {
  const area = initialArea();
  return initial.reduce((state, w) => {
    const app = apps.find((a) => a.id === w.id);
    if (!app) return state;
    const rect = w.frame
      ? {
          x: Math.round(w.frame.x * area.width),
          y: Math.round(w.frame.y * area.height),
          width: Math.round(w.frame.width * area.width),
          height: Math.round(w.frame.height * area.height),
        }
      : cascadeRect(state, app.defaultSize);
    return windowsReducer(state, { type: 'open', id: w.id, rect, layout: w.layout ?? 'normal' });
  }, createDesktop(area));
}

/**
 * Escritorio Linux simulado y genérico: fondo con íconos, ventanas y panel inferior.
 * Cada capítulo le pasa sus apps; el escritorio no sabe nada de Docker.
 */
export function Escritorio({
  apps,
  initial = [],
  badges = {},
  notifications = [],
  onDismissNotification,
  onFocusChange,
  onLogout,
}: EscritorioProps) {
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
    state.windows.find((w) => w.id === state.focusedId && !w.minimized)?.id ?? null;
  useEffect(() => {
    onFocusChange?.(visibleFocus);
  }, [visibleFocus, onFocusChange]);

  const open = useCallback(
    (id: string) => {
      const app = byId.get(id);
      if (!app) return;
      const existing = state.windows.some((w) => w.id === id);
      dispatch(
        existing
          ? { type: 'open', id }
          : { type: 'open', id, rect: cascadeRect(state, app.defaultSize) },
      );
    },
    [byId, state],
  );

  const setTitleFor = useCallback(
    (id: string) => (title: string) =>
      setTitles((prev) => (prev[id] === title ? prev : { ...prev, [id]: title })),
    [],
  );
  const titleSetters = useMemo(
    () => new Map(apps.map((a) => [a.id, setTitleFor(a.id)])),
    [apps, setTitleFor],
  );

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
          rect: { x: 0, y: 0, width: 0, height: 0 },
          layout: snapPreview,
          minimized: false,
          z: 0,
        },
        state.area,
      )
    : null;

  return (
    <div className="escritorio">
      <div
        className="escritorio__area"
        ref={areaRef}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) setSelectedIcon(null);
        }}
      >
        <ul className="escritorio__iconos" aria-label="Escritorio">
          {apps
            .filter((a) => a.onDesktop)
            .map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className={`icono${selectedIcon === a.id ? ' icono--seleccionado' : ''}`}
                  onClick={() => setSelectedIcon(a.id)}
                  onDoubleClick={() => open(a.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') open(a.id);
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
            className="escritorio__acomodo"
            style={{
              left: preview.x,
              top: preview.y,
              width: preview.width,
              height: preview.height,
            }}
          />
        )}

        <ol className="notificaciones" aria-label="Notificaciones">
          {notifications.map((n) => (
            <Notificacion
              key={n.id}
              notification={n}
              icon={byId.get(n.appId)?.icon}
              appName={byId.get(n.appId)?.name ?? ''}
              onOpen={() => {
                open(n.appId);
                onDismissNotification?.(n.id);
              }}
              onDismiss={() => onDismissNotification?.(n.id)}
            />
          ))}
        </ol>

        {stacking(state).map((w) => {
          const app = byId.get(w.id);
          if (!app) return null;
          const focused = state.focusedId === w.id && !w.minimized;
          const setTitle = titleSetters.get(w.id) ?? (() => undefined);
          return (
            <Ventana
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
              snapTargetAt={snapTargetAt}
              onSnapPreview={setSnapPreview}
            >
              {app.render({ focused, setTitle, openApp: open })}
            </Ventana>
          );
        })}
      </div>

      <Panel
        apps={apps}
        windows={state.windows}
        titles={Object.fromEntries(
          state.windows.map((w) => {
            const app = byId.get(w.id);
            return [w.id, titles[w.id] ?? app?.title ?? app?.name ?? w.id];
          }),
        )}
        focusedId={state.focusedId}
        badges={badges}
        onLogout={onLogout}
        open={open}
        dispatch={dispatch}
      />
    </div>
  );
}

function Notificacion({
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
    // Solo al aparecer: el temporizador no se reinicia si cambia el callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <li className="notificacion">
      <button type="button" className="notificacion__cuerpo" onClick={onOpen}>
        {Icon && <Icon size={32} />}
        <span>
          <span className="notificacion__app">{appName} · ahora</span>
          <strong>{notification.title}</strong>
          <span>{notification.body}</span>
        </span>
      </button>
      <button
        type="button"
        className="notificacion__cerrar"
        aria-label="Descartar notificación"
        onClick={onDismiss}
      >
        ×
      </button>
    </li>
  );
}
