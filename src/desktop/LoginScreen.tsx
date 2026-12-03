import { useEffect, useState, type ReactNode } from 'react';
import { formatLongDate, formatTime } from './clock';

interface LoginScreenProps {
  user: string;
  /** Below the user, for example "Notebook de Lumen". */
  machine: string;
  /** Goes back to the Primer Día catalog without logging in. */
  onBack: () => void;
  /** The desktop, mounted only after logging in. */
  children: ReactNode;
}

/** Duration of the fade between the login screen and the desktop. */
const FADE_MS = 450;

/**
 * Login screen of the company notebook, as when turning it on. It asks for no password: the
 * simulation has no accounts, and a fake password field teaches nothing.
 * The desktop (and everything that happens on its own, like messages) starts only after login.
 */
export function LoginScreen({ user, machine, onBack, children }: LoginScreenProps) {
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
        className={`login${phase === 'entering' ? ' login--leaving' : ''}`}
        role="dialog"
        aria-label="Inicio de sesión"
      >
        <div className="login__clock" aria-hidden="true">
          <span className="login__time">{formatTime(now)}</span>
          <span className="login__date">{formatLongDate(now)}</span>
        </div>
        <form
          className="login__card"
          onSubmit={(e) => {
            e.preventDefault();
            setPhase('entering');
          }}
        >
          <span className="login__avatar" aria-hidden="true">
            {user.charAt(0)}
          </span>
          <strong>{user}</strong>
          <span className="login__machine">{machine}</span>
          <button type="submit" autoFocus>
            Iniciar sesión
          </button>
        </form>
        {/* The only thing outside the story on this screen. */}
        <button type="button" className="login__back" onClick={onBack}>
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
