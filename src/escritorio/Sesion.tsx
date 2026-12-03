import { useEffect, useState, type ReactNode } from 'react';
import { formatLongDate, formatTime } from './reloj';

/** Un curso que se puede elegir al entrar (en Linux real, la "sesión" que se elige en el login). */
export interface SessionOption {
  slug: string;
  title: string;
  premise: string;
  status: 'disponible' | 'proximamente';
}

interface SesionProps {
  user: string;
  /** Debajo del usuario, por ejemplo "Notebook de Lumen". */
  machine: string;
  options: SessionOption[];
  /** El escritorio del curso elegido. `logout` vuelve a esta pantalla. */
  renderSession: (slug: string, logout: () => void) => ReactNode;
}

/** Duración del fundido entre la pantalla de inicio y el escritorio. */
const FADE_MS = 450;

/**
 * Pantalla de inicio de sesión, como al prender una notebook. Antes de entrar se elige qué
 * aprender, como se elige la sesión en el login de Linux. No pide contraseña: la simulación no
 * tiene cuentas, y un campo de contraseña falso no enseña nada.
 * El escritorio (y todo lo que pasa solo, como los mensajes) arranca recién al entrar.
 */
export function Sesion({ user, machine, options, renderSession }: SesionProps) {
  const [phase, setPhase] = useState<'locked' | 'entering' | 'open'>('locked');
  const [selected, setSelected] = useState(
    () => options.find((o) => o.status === 'disponible')?.slug ?? '',
  );
  const now = useNow();

  useEffect(() => {
    if (phase !== 'entering') return;
    const timer = setTimeout(() => setPhase('open'), FADE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  const logout = () => setPhase('locked');
  const session = phase === 'locked' ? null : renderSession(selected, logout);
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
            if (selected) setPhase('entering');
          }}
        >
          <span className="sesion__avatar" aria-hidden="true">
            {user.charAt(0)}
          </span>
          <strong>{user}</strong>
          <span className="sesion__maquina">{machine}</span>

          <fieldset className="sesion__cursos">
            <legend>¿Qué querés aprender?</legend>
            {options.map((o) => {
              const available = o.status === 'disponible';
              return (
                <label
                  key={o.slug}
                  className={`sesion__curso${selected === o.slug ? ' sesion__curso--elegido' : ''}`}
                  aria-disabled={!available}
                >
                  <input
                    type="radio"
                    name="curso"
                    value={o.slug}
                    checked={selected === o.slug}
                    disabled={!available}
                    onChange={() => setSelected(o.slug)}
                  />
                  <span>
                    <span className="sesion__curso-titulo">
                      {o.title}
                      {!available && <em>Próximamente</em>}
                    </span>
                    <span className="sesion__curso-premisa">{o.premise}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>

          <button type="submit" autoFocus disabled={!selected}>
            Iniciar sesión
          </button>
        </form>
        <p className="sesion__marca">Primer Día · aprendé tecnologías en un trabajo simulado</p>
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
