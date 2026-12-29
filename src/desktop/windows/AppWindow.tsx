import { useRef, type PointerEvent, type ReactNode } from 'react';
import type { Rect, WindowAction, WindowLayout } from './windowManager';

export type SnapTarget = Exclude<WindowLayout, 'normal'> | null;

interface AppWindowProps {
  id: string;
  title: string;
  icon: ReactNode;
  /** Rectangle on screen. */
  rect: Rect;
  /** Free size, restored when the window leaves a half or the maximized layout. */
  freeRect: Rect;
  layout: WindowLayout;
  z: number;
  focused: boolean;
  minimized: boolean;
  dispatch: (action: WindowAction) => void;
  /** The user pressed somewhere in it, whether or not it was in front. */
  onUse?: () => void;
  /** Where the window would snap if released at this point (desktop edges). */
  snapTargetAt: (clientX: number, clientY: number) => SnapTarget;
  onSnapPreview: (target: SnapTarget) => void;
  children: ReactNode;
}

type Drag =
  | { kind: 'move'; startX: number; startY: number; rect: Rect; moved: boolean }
  | { kind: 'resize'; edge: 'e' | 's' | 'se'; startX: number; startY: number; rect: Rect };

/** Window frame: title bar with buttons, dragging, resizing and snapping. */
export function AppWindow(props: AppWindowProps) {
  const { id, title, icon, rect, z, focused, minimized, layout, dispatch } = props;
  const maximized = layout === 'maximized';
  const drag = useRef<Drag | null>(null);

  const startMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { kind: 'move', startX: e.clientX, startY: e.clientY, rect, moved: false };
  };

  const startResize = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const edge = e.currentTarget.dataset.edge as 'e' | 's' | 'se';
    drag.current = { kind: 'resize', edge, startX: e.clientX, startY: e.clientY, rect };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.kind === 'move') {
      // A click without dragging must not "release" a maximized window.
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!d.moved && layout !== 'normal') {
        // When a snapped window is dragged away, it gets its free size back, centered under the
        // pointer, like on real desktops.
        const bounds = e.currentTarget.closest('.desktop__area')?.getBoundingClientRect();
        const pointerX = d.startX - (bounds?.left ?? 0);
        d.rect = { ...props.freeRect, x: pointerX - props.freeRect.width / 2, y: 0 };
      }
      d.moved = true;
      dispatch({ type: 'move', id, x: Math.round(d.rect.x + dx), y: Math.round(d.rect.y + dy) });
      props.onSnapPreview(props.snapTargetAt(e.clientX, e.clientY));
    } else {
      dispatch({
        type: 'resize',
        id,
        width: d.edge === 's' ? d.rect.width : d.rect.width + dx,
        height: d.edge === 'e' ? d.rect.height : d.rect.height + dy,
      });
    }
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === 'move' && d.moved) {
      const target = props.snapTargetAt(e.clientX, e.clientY);
      if (target) dispatch({ type: 'snap', id, layout: target });
      props.onSnapPreview(null);
    }
  };

  const handlers = { onPointerMove, onPointerUp, onPointerCancel: onPointerUp };

  return (
    <section
      className={`window${focused ? ' window--active' : ''}${maximized ? ' window--maximized' : ''}`}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        zIndex: z,
        display: minimized ? 'none' : undefined,
      }}
      role="dialog"
      aria-label={title}
      onPointerDownCapture={() => {
        if (!focused) dispatch({ type: 'focus', id });
        props.onUse?.();
      }}
    >
      <div
        className="window__title"
        onPointerDown={startMove}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button'))
            dispatch({ type: 'toggleMaximize', id });
        }}
        {...handlers}
      >
        <span className="window__icon">{icon}</span>
        <span className="window__name">{title}</span>
        <div className="window__buttons">
          <button
            type="button"
            aria-label="Minimizar"
            onClick={() => dispatch({ type: 'minimize', id })}
          >
            <svg viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1 8h8" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={maximized ? 'Restaurar' : 'Maximizar'}
            onClick={() => dispatch({ type: 'toggleMaximize', id })}
          >
            <svg viewBox="0 0 10 10" aria-hidden="true">
              {maximized ? <path d="M3 1h6v6M1 3h6v6H1z" /> : <path d="M1 1h8v8H1z" />}
            </svg>
          </button>
          <button
            type="button"
            className="window__close"
            aria-label="Cerrar"
            onClick={() => dispatch({ type: 'close', id })}
          >
            <svg viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" />
            </svg>
          </button>
        </div>
      </div>
      <div className="window__content">{props.children}</div>
      {!maximized && (
        <>
          <div
            className="window__edge window__edge--e"
            data-edge="e"
            onPointerDown={startResize}
            {...handlers}
          />
          <div
            className="window__edge window__edge--s"
            data-edge="s"
            onPointerDown={startResize}
            {...handlers}
          />
          <div
            className="window__edge window__edge--se"
            data-edge="se"
            onPointerDown={startResize}
            {...handlers}
          />
        </>
      )}
    </section>
  );
}
