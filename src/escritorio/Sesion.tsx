import { useEffect, useState, type ReactNode } from 'react';
import { formatLongDate, formatTime } from './reloj';

interface SesionProps {
  user: string;
  /** Debajo del usuario, por ejemplo "notebook de Lumen". */
  machine: string;
  children: ReactNode;
}

/** Duración del fundido entre la pantalla de inicio y el escritorio. */
const FADE_MS = 450;

/**
 * Pantalla de inicio de sesión, como al prender una notebook. No pide contraseña: la
 * simulación no tiene cuentas, y un campo de contraseña falso no enseña nada.
 * El escritorio (y todo lo que pasa solo, como los mensajes) arranca recién al entrar.
 */
export function Sesion({ user, machine, children }: SesionProps) {
  const [phase, setPhase] = useState<'locked' | 'entering' | 'open'>('locked');
  const now = useNow();

  useEffect(() => {
    if (phase !== 'entering') return;
    const timer = setTimeout(() => setPhase('open'), FADE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === 'open') return <>{children}</>;

  const enter = () => setPhase('entering');
  return (
    <>
      {phase === 'entering' && children}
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
            enter();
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
