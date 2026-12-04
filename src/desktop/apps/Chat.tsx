import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface ChatMessage {
  author: string;
  time: string;
  text: string;
}

export interface ChatConversation {
  id: string;
  name: string;
  /** Below the name: the person's job title or the channel description. */
  subtitle: string;
  initials: string;
  color: string;
  messages: ChatMessage[];
  /** The other person is typing. */
  typing?: boolean;
  unread?: number;
  /** The person's status (channels have none). */
  presence?: 'available' | 'busy' | 'away';
}

const PRESENCE_LABEL = { available: 'Disponible', busy: 'Ocupada', away: 'Ausente' };

interface ChatProps {
  me: string;
  conversations: ChatConversation[];
  /** A link in a message. The desktop decides which app opens it. */
  onOpenLink?: (url: string) => void;
}

const URL_PATTERN = /(https?:\/\/[^\s]+)/g;

/**
 * Charla: the company chat, in the style of corporate messaging tools.
 * In B1 the messages come from a provisional script; in B3, from the mission engine.
 */
export function Chat({ me, conversations, onOpenLink }: ChatProps) {
  const [activeId, setActiveId] = useState(conversations[0]?.id);
  const active = conversations.find((c) => c.id === activeId) ?? conversations[0];
  const bottomRef = useRef<HTMLLIElement>(null);

  const lastCount = active?.messages.length ?? 0;
  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ block: 'end' });
  }, [lastCount, active?.typing, active?.id]);

  return (
    <div className="chat">
      <nav className="chat__rail" aria-label="Secciones de Charla">
        <span className="chat__section chat__section--active">Chats</span>
        <span className="chat__section">Equipos</span>
        <span className="chat__section">Archivos</span>
        <span className="chat__me" title={`${me} · Disponible`}>
          <Avatar initials={me.charAt(0)} color="#2f7d6d" presence="available" />
        </span>
      </nav>

      <aside className="chat__list" aria-label="Conversaciones">
        <h2>Chats</h2>
        <ul>
          {conversations.map((c) => {
            const last = c.messages.at(-1);
            const unread = c.unread ?? 0;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className={[c.id === active?.id && 'active', unread > 0 && 'unread']
                    .filter(Boolean)
                    .join(' ')}
                  aria-current={c.id === active?.id}
                  onClick={() => setActiveId(c.id)}
                >
                  <Avatar initials={c.initials} color={c.color} presence={c.presence} />
                  <span className="chat__summary">
                    <strong>{c.name}</strong>
                    <span>{c.typing ? 'escribiendo…' : last ? last.text : c.subtitle}</span>
                  </span>
                  {unread > 0 && (
                    <span className="chat__unread" aria-label={`${unread} sin leer`}>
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
        <section className="chat__conversation" aria-label={`Conversación con ${active.name}`}>
          <header>
            <Avatar initials={active.initials} color={active.color} presence={active.presence} />
            <div>
              <strong>{active.name}</strong>
              <span>{active.subtitle}</span>
            </div>
          </header>
          <ol className="chat__messages" aria-live="polite">
            {active.messages.map((m, i) => (
              <li key={i} className={m.author === me ? 'own' : undefined}>
                <div className="chat__meta">
                  <strong>{m.author}</strong>
                  <time>{m.time}</time>
                </div>
                <p>{withLinks(m.text, onOpenLink)}</p>
              </li>
            ))}
            {active.typing && (
              <li className="chat__typing" aria-label={`${active.name} está escribiendo`}>
                <span />
                <span />
                <span />
              </li>
            )}
            <li ref={bottomRef} className="chat__end" aria-hidden="true" />
          </ol>
          <form className="chat__composer" onSubmit={(e) => e.preventDefault()}>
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

/** Turns the addresses in a message into links, like any chat does. */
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
    <span className="chat__avatar" style={{ background: color }}>
      <span aria-hidden="true">{initials}</span>
      {presence && (
        <span
          className={`chat__presence chat__presence--${presence}`}
          title={PRESENCE_LABEL[presence]}
          aria-label={PRESENCE_LABEL[presence]}
        />
      )}
    </span>
  );
}
