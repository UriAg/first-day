import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface ChatMessage {
  author: string;
  time: string;
  text: string;
}

export interface ChatConversation {
  id: string;
  name: string;
  /** Debajo del nombre: el cargo de la persona o la descripción del canal. */
  subtitle: string;
  initials: string;
  color: string;
  messages: ChatMessage[];
  /** La otra persona está escribiendo. */
  typing?: boolean;
  unread?: number;
  /** Estado de la persona (los canales no tienen). */
  presence?: 'disponible' | 'ocupada' | 'ausente';
}

const PRESENCE_LABEL = { disponible: 'Disponible', ocupada: 'Ocupada', ausente: 'Ausente' };

interface CharlaProps {
  me: string;
  conversations: ChatConversation[];
  /** Un link de un mensaje. El escritorio decide qué app lo abre. */
  onOpenLink?: (url: string) => void;
}

const URL_PATTERN = /(https?:\/\/[^\s]+)/g;

/**
 * Charla: el chat de la empresa, del estilo de las herramientas de mensajería corporativas.
 * En B1 los mensajes los manda un guion provisorio; en B3, el motor de misiones.
 */
export function Charla({ me, conversations, onOpenLink }: CharlaProps) {
  const [activeId, setActiveId] = useState(conversations[0]?.id);
  const active = conversations.find((c) => c.id === activeId) ?? conversations[0];
  const bottomRef = useRef<HTMLLIElement>(null);

  const lastCount = active?.messages.length ?? 0;
  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ block: 'end' });
  }, [lastCount, active?.typing, active?.id]);

  return (
    <div className="charla">
      <nav className="charla__riel" aria-label="Secciones de Charla">
        <span className="charla__seccion charla__seccion--activa">Chats</span>
        <span className="charla__seccion">Equipos</span>
        <span className="charla__seccion">Archivos</span>
        <span className="charla__yo" title={`${me} · Disponible`}>
          <Avatar initials={me.charAt(0)} color="#2f7d6d" presence="disponible" />
        </span>
      </nav>

      <aside className="charla__lista" aria-label="Conversaciones">
        <h2>Chats</h2>
        <ul>
          {conversations.map((c) => {
            const last = c.messages.at(-1);
            const unread = c.unread ?? 0;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className={[c.id === active?.id && 'activa', unread > 0 && 'sin-leer']
                    .filter(Boolean)
                    .join(' ')}
                  aria-current={c.id === active?.id}
                  onClick={() => setActiveId(c.id)}
                >
                  <Avatar initials={c.initials} color={c.color} presence={c.presence} />
                  <span className="charla__resumen">
                    <strong>{c.name}</strong>
                    <span>{c.typing ? 'escribiendo…' : last ? last.text : c.subtitle}</span>
                  </span>
                  {unread > 0 && (
                    <span className="charla__no-leidos" aria-label={`${unread} sin leer`}>
                      {unread}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {active && (
        <section className="charla__conversacion" aria-label={`Conversación con ${active.name}`}>
          <header>
            <Avatar initials={active.initials} color={active.color} presence={active.presence} />
            <div>
              <strong>{active.name}</strong>
              <span>{active.subtitle}</span>
            </div>
          </header>
          <ol className="charla__mensajes" aria-live="polite">
            {active.messages.map((m, i) => (
              <li key={i} className={m.author === me ? 'propio' : undefined}>
                <div className="charla__meta">
                  <strong>{m.author}</strong>
                  <time>{m.time}</time>
                </div>
                <p>{withLinks(m.text, onOpenLink)}</p>
              </li>
            ))}
            {active.typing && (
              <li className="charla__escribiendo" aria-label={`${active.name} está escribiendo`}>
                <span />
                <span />
                <span />
              </li>
            )}
            <li ref={bottomRef} className="charla__fin" aria-hidden="true" />
          </ol>
          <form className="charla__redactar" onSubmit={(e) => e.preventDefault()}>
            <input
              disabled
              aria-label="Escribir un mensaje"
              placeholder="Responder se habilita cuando arranquen las misiones"
            />
          </form>
        </section>
      )}
    </div>
  );
}

/** Convierte las direcciones de un mensaje en links, como hace cualquier chat. */
function withLinks(text: string, onOpenLink?: (url: string) => void): ReactNode[] {
  return text.split(URL_PATTERN).map((part, i) =>
    i % 2 === 1 ? (
      <a
        key={i}
        href={part}
        onClick={(e) => {
          e.preventDefault();
          onOpenLink?.(part);
        }}
      >
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function Avatar({
  initials,
  color,
  presence,
}: {
  initials: string;
  color: string;
  presence?: ChatConversation['presence'];
}) {
  return (
    <span className="charla__avatar" style={{ background: color }}>
      <span aria-hidden="true">{initials}</span>
      {presence && (
        <span
          className={`charla__presencia charla__presencia--${presence}`}
          title={PRESENCE_LABEL[presence]}
          aria-label={PRESENCE_LABEL[presence]}
        />
      )}
    </span>
  );
}
