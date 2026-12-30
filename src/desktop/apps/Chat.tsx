import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { plainText } from './markdownText';
import { inline } from './markdownText';

export interface ChatMessage {
  author: string;
  time: string;
  text: string;
  /** The day it arrived, as the separator says it ("Hoy"); a new one opens a separator. */
  day?: string;
  /** A file that came with it, by its id (`ChatProps.attachmentOf`). */
  attachment?: string;
}

/** A picture in a message. It is drawn at its own size, and shown smaller until it is opened. */
export interface ChatAttachment {
  name: string;
  /** For whoever cannot see it. */
  alt: string;
  width: number;
  height: number;
  picture: ReactNode;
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
  /** In a channel: who is typing. */
  typingName?: string;
  /** A group conversation: its summary says who wrote the last message. */
  channel?: boolean;
  unread?: number;
  /** The person's status (channels have none). */
  presence?: 'available' | 'busy' | 'away';
  /** A question waiting for the user's answer, answered with options. */
  question?: ChatQuestion | undefined;
}

export interface ChatQuestion {
  options: { id: string; text: string }[];
  /** false: the options are not offered yet (first the user has to look into it). */
  open: boolean;
  /** Options already tried, which stay visible but marked. */
  tried: string[];
  /** Shown while the options are not offered yet (default: `waitingText`). */
  disabledText?: string | undefined;
  onAnswer: (optionId: string) => void;
}

const PRESENCE_LABEL = { available: 'Disponible', busy: 'Ocupada', away: 'Ausente' };

export interface ChatProps {
  me: string;
  /** In the reply box while there is nothing to answer: where the course goes on. */
  placeholder: string;
  /** Instead of a question's options while the user has not looked into it. */
  waitingText: string;
  conversations: ChatConversation[];
  /** The conversation shown, when the desktop decides it (a notification opens its own). */
  activeId?: string;
  onSelect?: (id: string) => void;
  /** A link in a message. The desktop decides which app opens it. */
  onOpenLink?: (url: string) => void;
  attachmentOf?: (id: string) => ChatAttachment | undefined;
  /** The act is complete: how to start the next one, below the messages. */
  onward?: { label: string; onClick: () => void } | undefined;
}

/**
 * Charla: the company chat, in the style of corporate messaging tools.
 * The messages come from the mission engine; answers are picked from options, never typed.
 */
export function Chat({
  me,
  placeholder,
  waitingText,
  conversations,
  onOpenLink,
  attachmentOf,
  onward,
  ...props
}: ChatProps) {
  const [ownId, setOwnId] = useState(conversations[0]?.id);
  const activeId = props.activeId ?? ownId;
  const setActiveId = (id: string) => (props.onSelect ? props.onSelect(id) : setOwnId(id));
  const active = conversations.find((c) => c.id === activeId) ?? conversations[0];
  const listRef = useRef<HTMLOListElement>(null);
  const [viewed, setViewed] = useState<ChatAttachment | null>(null);

  // Scrolls only the message list: scrollIntoView would also scroll the window and the desktop.
  const lastCount = active?.messages.length ?? 0;
  const lastOwn = active?.messages.at(-1)?.author === me;
  // Reading at the bottom: the list follows what arrives and stays pinned there when it changes
  // size (the answers open below it and take room, the window is resized). Reading further up,
  // it keeps its place and a notice counts what arrived below, like a real chat.
  const atBottom = useRef(true);
  const [unseen, setUnseen] = useState(0);
  // While a smooth scroll runs, its own scroll events read as «not at the bottom» and the next
  // messages piled up behind the notice (playtest 2026-12-19: «N mensajes nuevos» hid the ask).
  const autoScrollUntil = useRef(0);
  const toBottom = (smooth = false) => {
    const list = listRef.current;
    if (!list) return;
    atBottom.current = true;
    setUnseen(0);
    if (smooth && typeof list.scrollTo === 'function') {
      autoScrollUntil.current = Date.now() + 800;
      list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
    } else list.scrollTop = list.scrollHeight;
  };
  // Another conversation opens at its latest message.
  useEffect(() => {
    toBottom();
  }, [active?.id]);
  const seenCount = useRef(lastCount);
  useEffect(() => {
    const arrived = lastCount - seenCount.current;
    seenCount.current = lastCount;
    // The user's own answer takes them to it; so does anything while they read at the bottom.
    if (atBottom.current || (arrived > 0 && lastOwn)) toBottom();
    else if (arrived > 0) setUnseen((n) => n + arrived);
  }, [lastCount, lastOwn, active?.typing, active?.question?.open]);
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    let height = list.clientHeight;
    const onScroll = () => {
      // The answers took or left room: nobody scrolled, and the observer puts it in its place.
      if (Date.now() < autoScrollUntil.current || list.clientHeight !== height) return;
      // A few pixels off still counts as reading the latest (a line's worth).
      atBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
      if (atBottom.current) setUnseen(0);
    };
    const resize = new ResizeObserver(() => {
      height = list.clientHeight;
      if (atBottom.current) list.scrollTop = list.scrollHeight;
    });
    resize.observe(list);
    list.addEventListener('scroll', onScroll);
    return () => {
      resize.disconnect();
      list.removeEventListener('scroll', onScroll);
    };
  }, [active?.id]);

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
                    <span>
                      {c.typing
                        ? `${c.typingName ? `${c.typingName} está ` : ''}escribiendo…`
                        : last
                          ? c.channel
                            ? `${last.author}: ${plainText(last.text)}`
                            : plainText(last.text)
                          : c.subtitle}
                    </span>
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
          <div className="chat__thread">
            <ol ref={listRef} className="chat__messages" aria-live="polite">
              {active.messages.map((m, i) => (
                <Fragment key={i}>
                  {m.day && m.day !== active.messages[i - 1]?.day && (
                    <li className="chat__day" role="separator" aria-label={m.day}>
                      <span>{m.day}</span>
                    </li>
                  )}
                  <li className={m.author === me ? 'own' : undefined}>
                    <div className="chat__meta">
                      <strong>{m.author}</strong>
                      <time>{m.time}</time>
                    </div>
                    <MessageText text={m.text} onOpenLink={onOpenLink} />
                    <Attached
                      file={m.attachment ? attachmentOf?.(m.attachment) : undefined}
                      onOpen={setViewed}
                    />
                  </li>
                </Fragment>
              ))}
              {active.typing && (
                <li
                  className="chat__typing"
                  aria-label={`${active.typingName ?? active.name} está escribiendo`}
                >
                  <span />
                  <span />
                  <span />
                </li>
              )}
            </ol>
            {unseen > 0 && (
              <button type="button" className="chat__new" onClick={() => toBottom(true)}>
                {unseen === 1 ? 'Mensaje nuevo' : `${unseen} mensajes nuevos`} ↓
              </button>
            )}
          </div>
          {active.question && !active.typing ? (
            <div className="chat__answers" role="group" aria-label="Respuestas">
              {active.question.open ? (
                active.question.options.map((o) => {
                  const tried = active.question?.tried.includes(o.id) ?? false;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      className={tried ? 'tried' : undefined}
                      disabled={tried}
                      onClick={() => active.question?.onAnswer(o.id)}
                    >
                      {inline(o.text)}
                    </button>
                  );
                })
              ) : (
                <p className="chat__waiting">{active.question.disabledText ?? waitingText}</p>
              )}
            </div>
          ) : onward ? (
            <div className="chat__answers">
              <button type="button" onClick={onward.onClick}>
                {onward.label}
              </button>
            </div>
          ) : (
            <form className="chat__composer" onSubmit={(e) => e.preventDefault()}>
              <input disabled aria-label="Escribir un mensaje" placeholder={placeholder} />
            </form>
          )}
        </section>
      )}
      {viewed && <Viewer file={viewed} onClose={() => setViewed(null)} />}
    </div>
  );
}

const THUMB = { width: 190, height: 290 };
/** A picture taller than the chat is drawn smaller, but not so much that it cannot be read. */
const MIN_ZOOM = 0.75;

function Attached({
  file,
  onOpen,
}: {
  file: ChatAttachment | undefined;
  onOpen: (file: ChatAttachment) => void;
}) {
  if (!file) return null;
  const { name, alt, width, height, picture } = file;
  const scale = THUMB.width / width;
  return (
    <button
      type="button"
      className="chat-file"
      aria-label={`Abrir ${name}: ${alt}`}
      onClick={() => onOpen(file)}
    >
      <span
        className="chat-file__picture"
        style={{ width: THUMB.width, height: Math.min(height * scale, THUMB.height) }}
        aria-hidden="true"
      >
        <span
          className="chat-file__scaled"
          style={{ width, height, transform: `scale(${scale})` }}
          inert
        >
          {picture}
        </span>
      </span>
      <span className="chat-file__name">{name}</span>
    </button>
  );
}

/** The picture at its size, over the chat. */
function Viewer({ file, onClose }: { file: ChatAttachment; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  const room = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const height = room.current?.clientHeight ?? 0;
    if (height > 0) setZoom(Math.min(1, Math.max(MIN_ZOOM, height / file.height)));
  }, [file.height]);
  return (
    <div
      className="chat-viewer"
      role="dialog"
      aria-label={file.name}
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <header>
        <span>{file.name}</span>
        <button ref={close} type="button" aria-label="Cerrar la imagen" onClick={onClose}>
          ×
        </button>
      </header>
      <div ref={room}>
        <div
          role="img"
          aria-label={file.alt}
          style={{ width: file.width, maxWidth: `${100 / zoom}%`, height: file.height, zoom }}
          onClick={(e) => e.stopPropagation()}
        >
          <div inert style={{ height: '100%' }}>
            {file.picture}
          </div>
        </div>
      </div>
    </div>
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

/**
 * A message's text: inline Markdown, with lines that start with `> ` as a quote (a character
 * pasting what they saw: log lines).
 */
function MessageText({
  text,
  onOpenLink,
}: {
  text: string;
  onOpenLink?: ((url: string) => void) | undefined;
}) {
  const lines = text.split('\n');
  if (!lines.some((l) => l.startsWith('> '))) return <p>{inline(text, onOpenLink)}</p>;
  const groups: { quote: boolean; lines: string[] }[] = [];
  for (const line of lines) {
    const quote = line.startsWith('> ');
    const last = groups.at(-1);
    const body = quote ? line.slice(2) : line;
    if (last && last.quote === quote) last.lines.push(body);
    else groups.push({ quote, lines: [body] });
  }
  return (
    <>
      {groups.map((g, i) =>
        g.quote ? (
          <blockquote key={i} className="chat__quote">
            {g.lines.map((l, j) => (
              <span key={j}>{inline(l, onOpenLink)}</span>
            ))}
          </blockquote>
        ) : (
          <p key={i}>{inline(g.lines.join('\n'), onOpenLink)}</p>
        ),
      )}
    </>
  );
}
