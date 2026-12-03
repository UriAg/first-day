import { useEffect, useRef, useState } from 'react';
import { MenuIcon, NetworkIcon, VolumeIcon } from './iconos';
import { formatClock } from './reloj';
import type { AppDefinition } from './tipos';
import type { WindowAction, WindowState } from './ventanas/gestor';

interface PanelProps {
  apps: AppDefinition[];
  windows: WindowState[];
  titles: Record<string, string>;
  focusedId: string | null;
  badges: Record<string, number>;
  open: (id: string) => void;
  dispatch: (action: WindowAction) => void;
}

/** Panel inferior: menú, lanzadores fijos, ventanas abiertas y bandeja con el reloj. */
export function Panel({ apps, windows, titles, focusedId, badges, open, dispatch }: PanelProps) {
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
          onClose={() => setMenuOpen(false)}
          onLaunch={(id) => {
            setMenuOpen(false);
            open(id);
          }}
        />
      )}

      <div className="panel__lanzadores">
        {apps
          .filter((a) => a.pinned)
          .map((a) => (
            <button
              key={a.id}
              type="button"
              className="panel__lanzador"
              title={a.name}
              aria-label={`Abrir ${a.name}${unreadLabel(badges[a.id])}`}
              onClick={() => open(a.id)}
            >
              <a.icon size={22} />
              <Insignia count={badges[a.id]} />
            </button>
          ))}
      </div>

      <div className="panel__ventanas" role="toolbar" aria-label="Ventanas abiertas">
        {windows.map((w) => {
          const app = byId.get(w.id);
          if (!app) return null;
          const active = focusedId === w.id && !w.minimized;
          return (
            <button
              key={w.id}
              type="button"
              className={`panel__ventana${active ? ' panel__ventana--activa' : ''}${w.minimized ? ' panel__ventana--minimizada' : ''}`}
              aria-pressed={active}
              onClick={() => dispatch({ type: 'activate', id: w.id })}
            >
              <span className="panel__ventana-icono">
                <app.icon size={18} />
                <Insignia count={badges[w.id]} />
              </span>
              <span>{titles[w.id] ?? app.name}</span>
            </button>
          );
        })}
      </div>

      <div className="panel__bandeja">
        <span title="Conectado a la red de Lumen" aria-label="Red conectada">
          <NetworkIcon />
        </span>
        <span title="Volumen" aria-label="Volumen">
          <VolumeIcon />
        </span>
        <span className="panel__idioma" title="Distribución de teclado: español">
          ES
        </span>
        <Reloj />
      </div>
    </footer>
  );
}

const unreadLabel = (count = 0) =>
  count > 0 ? ` (${count} ${count === 1 ? 'novedad' : 'novedades'})` : '';

/** Globito con la cantidad de novedades, como el de los mensajes sin leer. */
function Insignia({ count = 0 }: { count?: number | undefined }) {
  if (count <= 0) return null;
  return (
    <span className="insignia" aria-hidden="true">
      {count > 9 ? '9+' : count}
    </span>
  );
}

function Menu({
  apps,
  onClose,
  onLaunch,
}: {
  apps: AppDefinition[];
  onClose: () => void;
  onLaunch: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const filtered = apps.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (!ref.current?.contains(target) && !target.closest('.panel__menu')) onClose();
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
  }, [onClose]);

  return (
    <div className="menu" ref={ref} role="dialog" aria-label="Aplicaciones">
      <input
        className="menu__buscar"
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
      <ul className="menu__lista">
        {filtered.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => onLaunch(a.id)}>
              <a.icon size={28} />
              <span>{a.name}</span>
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="menu__vacio">No hay aplicaciones con ese nombre.</li>
        )}
      </ul>
      <div className="menu__pie">
        <span className="menu__avatar" aria-hidden="true">
          d
        </span>
        <span>dev · notebook de Lumen</span>
      </div>
    </div>
  );
}

function Reloj() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <time className="panel__reloj" dateTime={now.toISOString()}>
      {formatClock(now)}
    </time>
  );
}
