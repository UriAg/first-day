import { useEffect, useRef, useState, type RefObject } from 'react';
import { FullscreenIcon, MenuIcon, NetworkIcon, VolumeIcon } from './icons';
import { useImmersive } from './fullscreen';
import { formatClock, formatLongDate, formatMonth, formatTime, monthGrid } from './clock';
import { useNow } from './simClock';
import { formatShortcut, shortcutsOf, type AppDefinition } from './types';
import type { WindowAction, WindowState } from './windows/windowManager';

interface PanelProps {
  company: string;
  apps: AppDefinition[];
  windows: WindowState[];
  titles: Record<string, string>;
  focusedId: string | null;
  badges: Record<string, number | string>;
  /** A launcher that pulses for a moment (the Primer Día checklist points at it). */
  highlight?: string | null | undefined;
  showUtc?: boolean;
  onLogout?: (() => void) | undefined;
  open: (id: string) => void;
  dispatch: (action: WindowAction) => void;
}

/** Bottom panel: menu, pinned launchers, open windows and the tray with the clock. */
export function Panel({
  company,
  apps,
  windows,
  titles,
  focusedId,
  badges,
  highlight,
  showUtc = false,
  onLogout,
  open,
  dispatch,
}: PanelProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const byId = new Map(apps.map((a) => [a.id, a]));

  return (
    <footer className="panel">
      <button
        type="button"
        className="panel__menu"
        aria-label="Menú de aplicaciones"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
      >
        <MenuIcon />
      </button>
      {menuOpen && (
        <Menu
          apps={apps}
          onLogout={onLogout}
          onClose={() => setMenuOpen(false)}
          onLaunch={(id) => {
            setMenuOpen(false);
            open(id);
          }}
        />
      )}

      <div className="panel__launchers">
        {apps
          .filter((a) => a.pinned)
          .map((a) => (
            <button
              key={a.id}
              type="button"
              className={`panel__launcher${highlight === a.id ? ' panel__launcher--pulse' : ''}`}
              title={launcherTitle(a)}
              aria-label={`Abrir ${a.name}${unreadLabel(badges[a.id])}`}
              onClick={() => open(a.id)}
            >
              <a.icon size={22} />
              <Badge count={badges[a.id]} />
            </button>
          ))}
      </div>

      <div className="panel__windows" role="toolbar" aria-label="Ventanas abiertas">
        {windows.map((w) => {
          const app = byId.get(w.appId);
          if (!app) return null;
          const active = focusedId === w.id && !w.minimized;
          return (
            <button
              key={w.id}
              type="button"
              className={`panel__window${active ? ' panel__window--active' : ''}${w.minimized ? ' panel__window--minimized' : ''}`}
              aria-pressed={active}
              onClick={() => dispatch({ type: 'activate', id: w.id })}
            >
              <span className="panel__window-icon">
                <app.icon size={18} />
                <Badge count={badges[w.appId]} />
              </span>
              <span>{titles[w.id] ?? app.name}</span>
            </button>
          );
        })}
      </div>

      <div className="panel__tray">
        <span title={`Conectado a la red de ${company}`} aria-label="Red conectada">
          <NetworkIcon />
        </span>
        <span title="Volumen" aria-label="Volumen">
          <VolumeIcon />
        </span>
        <span className="panel__language" title="Distribución de teclado: español">
          ES
        </span>
        <Clock showUtc={showUtc} />
        <ImmersiveButton terminal={apps.some((a) => a.id === 'terminal')} />
      </div>
    </footer>
  );
}

/** `Terminal (Ctrl+Alt+T o Alt+T para otra ventana)`. */
const launcherTitle = (app: AppDefinition) => {
  const keys = shortcutsOf(app).map(formatShortcut);
  return keys.length === 0 ? app.name : `${app.name} (${keys.join(' o ')} para otra ventana)`;
};

/**
 * Fullscreen with the keyboard locked: the simulated computer keeps the shortcuts the operating
 * system would take (Ctrl+Alt+T, Alt+Tab). Only Chromium browsers can lock the keyboard.
 */
function ImmersiveButton({ terminal }: { terminal: boolean }) {
  const { supported, active, locks, toggle } = useImmersive();
  if (!supported) return null;
  const title = active
    ? 'Salir de pantalla completa (o mantené Esc apretado)'
    : locks
      ? 'Pantalla completa: los atajos como Ctrl+Alt+T quedan dentro de la compu simulada, no en tu sistema. Para salir, mantené Esc apretado.'
      : `Pantalla completa. Tu navegador no deja capturar los atajos del sistema${terminal ? ': para otra terminal usá Alt+T' : ''}.`;
  return (
    <button
      type="button"
      className="panel__fullscreen"
      title={title}
      aria-label={active ? 'Salir de pantalla completa' : 'Pantalla completa'}
      aria-pressed={active}
      onClick={() => void toggle()}
    >
      <FullscreenIcon exit={active} />
    </button>
  );
}

const unreadLabel = (count: number | string = 0) =>
  typeof count === 'string'
    ? ` (${count})`
    : count > 0
      ? ` (${count} ${count === 1 ? 'novedad' : 'novedades'})`
      : '';

/** Bubble with the number of updates, like the unread-messages one. */
/** A number (unread) or a short text (progress, like `2/5`). */
function Badge({ count = 0 }: { count?: number | string | undefined }) {
  if (typeof count === 'string') {
    return (
      <span className="badge badge--text" aria-hidden="true">
        {count}
      </span>
    );
  }
  if (count <= 0) return null;
  return (
    <span className="badge" aria-hidden="true">
      {count > 9 ? '9+' : count}
    </span>
  );
}

function Menu({
  apps,
  onLogout,
  onClose,
  onLaunch,
}: {
  apps: AppDefinition[];
  onLogout?: (() => void) | undefined;
  onClose: () => void;
  onLaunch: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const filtered = apps.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase()));

  useDismiss(ref, '.panel__menu', onClose);

  return (
    <div className="menu" ref={ref} role="dialog" aria-label="Aplicaciones">
      <input
        className="menu__search"
        placeholder="Buscar aplicaciones…"
        aria-label="Buscar aplicaciones"
        value={query}
        autoFocus
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          const first = filtered[0];
          if (e.key === 'Enter' && first) onLaunch(first.id);
        }}
      />
      <ul className="menu__list">
        {filtered.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => onLaunch(a.id)}>
              <a.icon size={28} />
              <span>{a.name}</span>
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="menu__empty">No hay aplicaciones con ese nombre.</li>
        )}
      </ul>
      <div className="menu__footer">
        <span className="menu__avatar" aria-hidden="true">
          d
        </span>
        <span>dev</span>
        {onLogout && (
          <button type="button" className="menu__logout" onClick={onLogout}>
            Cerrar sesión
          </button>
        )}
      </div>
    </div>
  );
}

/** Closes a dropdown on an outside click (except on its trigger) or with Escape. */
function useDismiss(
  ref: RefObject<HTMLElement | null>,
  triggerSelector: string,
  onClose: () => void,
) {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (!ref.current?.contains(target) && !target.closest(triggerSelector)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ref, triggerSelector, onClose]);
}

/** How far UTC is from the time that the panel shows, where the customers are. */
const HOURS_TO_UTC = 3;

/** Panel clock. Clicking it shows the month calendar, like on real desktops. */
function Clock({ showUtc }: { showUtc: boolean }) {
  const now = useNow(5_000);
  const [open, setOpen] = useState(false);
  const utc = formatTime(new Date(now.getTime() + HOURS_TO_UTC * 3_600_000));
  const text = showUtc ? `${formatClock(now)} · ${utc} UTC` : formatClock(now);
  return (
    <>
      <button
        type="button"
        className="panel__clock"
        aria-expanded={open}
        aria-label={`Calendario: ${text}`}
        onClick={() => setOpen((v) => !v)}
      >
        <time dateTime={now.toISOString()}>{text}</time>
      </button>
      {open && <Calendar today={now} onClose={() => setOpen(false)} />}
    </>
  );
}

const WEEKDAYS = ['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'];

function Calendar({ today, onClose }: { today: Date; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, '.panel__clock', onClose);
  const weeks = monthGrid(today.getUTCFullYear(), today.getUTCMonth());
  return (
    <div className="calendar" ref={ref} role="dialog" aria-label="Calendario">
      <p className="calendar__today">{formatLongDate(today)}</p>
      <p className="calendar__month">{formatMonth(today)}</p>
      <table>
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d} scope="col">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, i) => (
            <tr key={i}>
              {week.map((day, j) => (
                <td
                  key={j}
                  className={day === today.getUTCDate() ? 'calendar__day--today' : undefined}
                  aria-current={day === today.getUTCDate() ? 'date' : undefined}
                >
                  {day ?? ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
