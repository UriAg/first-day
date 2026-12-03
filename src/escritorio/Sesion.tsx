import { useEffect, useState, type ReactNode } from 'react';
import { formatLongDate, formatTime } from './reloj';

interface SesionProps {
  user: string;
  /** Debajo del usuario, por ejemplo "Notebook de Lumen". */
  machine: string;
  /** Vuelve al catálogo de Primer Día sin entrar. */
  onBack: () => void;
  /** El escritorio, que se monta recién al iniciar sesión. */
  children: ReactNode;
}

/** Duración del fundido entre la pantalla de inicio y el escritorio. */
const FADE_MS = 450;

/**
 * Pantalla de inicio de sesión de la notebook de la empresa, como al prenderla. No pide
 * contraseña: la simulación no tiene cuentas, y un campo de contraseña falso no enseña nada.
 * El escritorio (y todo lo que pasa solo, como los mensajes) arranca recién al entrar.
 */
export function Sesion({ user, machine, onBack, children }: SesionProps) {
  const [phase, setPhase] = useState<'locked' | 'entering' | 'open'>('locked');
  const now = useNow();

  useEffect(() => {
    if (phase !== 'entering') return;
    const timer = setTimeout(() => setPhase('open'), FADE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  const session = phase === 'locked' ? null : children;
  if (phase === 'open') return <>{session}</>;

  return (
    <>
      {session}
      <div
        className={`sesion${phase === 'entering' ? ' sesion--saliendo' : ''}`}
        role="dialog"
        aria-label="Inicio de sesión"
      >
        <div className="sesion__reloj" aria-hidden="true">
          <span className="sesion__hora">{formatTime(now)}</span>
          <span className="sesion__fecha">{formatLongDate(now)}</span>
        </div>
        <form
          className="sesion__tarjeta"
          onSubmit={(e) => {
            e.preventDefault();
            setPhase('entering');
          }}
        >
          <span className="sesion__avatar" aria-hidden="true">
            {user.charAt(0)}
          </span>
          <strong>{user}</strong>
          <span className="sesion__maquina">{machine}</span>
          <button type="submit" autoFocus>
            Iniciar sesión
          </button>
        </form>
        {/* Lo único fuera de la historia en esta pantalla. */}
        <button type="button" className="sesion__volver" onClick={onBack}>
          ← Volver al catálogo de Primer Día
        </button>
      </div>
    </>
  );
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
