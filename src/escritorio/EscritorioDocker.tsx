import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { baseDirs, baseFiles, baseMeta } from '../capitulos/docker/mundo/archivos';
import {
  LUCIA,
  STORE_URL,
  WIKI_ONBOARDING_URL,
  prologoMessages,
} from '../capitulos/docker/prologo';
import { Charla, type ChatConversation } from './apps/Charla';
import { Navegador, type Site } from './apps/Navegador';
import { PrimerDia } from './apps/PrimerDia';
import { Escritorio } from './Escritorio';
import { Sesion } from './Sesion';
import { BrowserIcon, ChatIcon, GuideIcon, TerminalIcon } from './iconos';
import { Terminal } from './terminal/Terminal';
import type { AppContext, AppDefinition, DesktopNotification } from './tipos';
import { useScriptedChat, type DeliveredMessage } from './useScriptedChat';
import { useShellSession } from './useShellSession';

/*
 * El escritorio del capítulo Docker: la notebook que Lumen le da al usuario.
 * Los mensajes y las direcciones salen del guion (capitulos/docker/guion.md, Prólogo).
 * En B3 el motor de misiones reemplaza al chat guionado.
 */

const BANNER =
  'Conectado a prod-01 (Lumen). Entorno simulado de Primer Día.\nEscribí `help` para ver los comandos disponibles.';

const CHAT_ID = 'charla';
const BROWSER_ID = 'navegador';

const SITES: Site[] = [
  {
    title: 'Lumen · Tienda',
    url: STORE_URL,
    color: '#e0803a',
    render: () => <p className="navegador__relleno">La tienda se conecta al simulador en B4.</p>,
  },
  {
    title: 'Wiki · Onboarding',
    url: WIKI_ONBOARDING_URL,
    color: '#3b6fd8',
    render: () => <p className="navegador__relleno">La wiki de onboarding llega en B3.</p>,
  },
];

/** "dev@prod-01:~$ " → "dev@prod-01: ~", como el título de un emulador de terminal real. */
const titleFromPrompt = (prompt: string) => prompt.replace(/\$ $/, '').replace(':', ': ');

/**
 * Cada ventana de Terminal es una sesión SSH nueva: al cerrarla y abrirla otra vez, arranca en `~`.
 * Los archivos del servidor no dependen de la sesión (en B2 pasan al estado del mundo).
 */
function TerminalApp({ focused, setTitle }: AppContext) {
  const session = useShellSession({ files: baseFiles, dirs: baseDirs, meta: baseMeta });
  const { prompt, run: runLine } = session;

  useEffect(() => {
    setTitle(titleFromPrompt(prompt()));
  }, [prompt, setTitle]);

  const run = useCallback(
    (line: string, columns: number) => {
      const result = runLine(line, columns);
      setTitle(titleFromPrompt(prompt()));
      return result;
    },
    [runLine, prompt, setTitle],
  );

  return <Terminal prompt={prompt} run={run} banner={BANNER} focused={focused} />;
}

/** El escritorio ya con la sesión iniciada: recién acá empiezan a correr los mensajes. */
function EscritorioLumen() {
  const [focusedApp, setFocusedApp] = useState<string | null>(null);
  const focusedRef = useRef<string | null>(null);
  const [chatOpened, setChatOpened] = useState(false);
  const [readCount, setReadCount] = useState(0);
  const [notifications, setNotifications] = useState<DesktopNotification[]>([]);
  const [browserRequest, setBrowserRequest] = useState<{ url: string; seq: number }>();

  // Un mensaje que llega con el chat en segundo plano genera una notificación, como en un escritorio real.
  const onDeliver = useCallback((message: DeliveredMessage, index: number) => {
    if (focusedRef.current === CHAT_ID) return;
    setNotifications((prev) => [
      ...prev,
      { id: `lucia-${index}`, appId: CHAT_ID, title: LUCIA.name, body: message.text },
    ]);
  }, []);
  const chat = useScriptedChat(prologoMessages, chatOpened, onDeliver);
  const deliveredRef = useRef(0);
  useEffect(() => {
    deliveredRef.current = chat.delivered.length;
  }, [chat.delivered.length]);

  const onFocusChange = useCallback((appId: string | null) => {
    const previous = focusedRef.current;
    focusedRef.current = appId;
    setFocusedApp(appId);
    // Lo que llegó mientras el chat estaba al frente ya está leído.
    if (previous === CHAT_ID || appId === CHAT_ID) setReadCount(deliveredRef.current);
    if (appId === CHAT_ID) {
      setChatOpened(true);
      setNotifications((prev) => prev.filter((n) => n.appId !== CHAT_ID));
    }
  }, []);

  const unread = focusedApp === CHAT_ID ? 0 : chat.delivered.length - readCount;

  const conversations = useMemo<ChatConversation[]>(
    () => [
      {
        id: LUCIA.id,
        name: LUCIA.name,
        subtitle: LUCIA.title,
        initials: LUCIA.initials,
        color: LUCIA.color,
        messages: chat.delivered.map((m) => ({ author: LUCIA.name, ...m })),
        typing: chat.typing,
        unread,
        presence: 'disponible',
      },
      {
        id: 'plataforma',
        name: 'Equipo Plataforma',
        subtitle: 'Canal del equipo',
        initials: 'EP',
        color: '#2f7d6d',
        messages: [],
      },
    ],
    [chat.delivered, chat.typing, unread],
  );

  const apps = useMemo<AppDefinition[]>(
    () => [
      {
        id: 'terminal',
        name: 'Terminal',
        icon: TerminalIcon,
        defaultSize: { width: 760, height: 480 },
        onDesktop: true,
        pinned: true,
        render: (ctx) => <TerminalApp {...ctx} />,
      },
      {
        id: BROWSER_ID,
        name: 'Navegador web',
        icon: BrowserIcon,
        defaultSize: { width: 900, height: 600 },
        onDesktop: true,
        pinned: true,
        render: () => (
          <Navegador sites={SITES} bookmarks={SITES.map((s) => s.url)} request={browserRequest} />
        ),
      },
      {
        id: CHAT_ID,
        name: 'Charla',
        icon: ChatIcon,
        defaultSize: { width: 720, height: 520 },
        onDesktop: true,
        pinned: true,
        render: (ctx) => (
          <Charla
            me="dev"
            conversations={conversations}
            onOpenLink={(url) => {
              setBrowserRequest((prev) => ({ url, seq: (prev?.seq ?? 0) + 1 }));
              ctx.openApp(BROWSER_ID);
            }}
          />
        ),
      },
      {
        id: 'primer-dia',
        name: 'Primer Día',
        icon: GuideIcon,
        defaultSize: { width: 640, height: 520 },
        onDesktop: true,
        render: () => <PrimerDia chapter="Docker" stage="Prólogo" />,
      },
    ],
    [conversations, browserRequest],
  );

  return (
    // Llegada tranquila: ninguna ventana abierta; el primer mensaje de Lucía llega a los segundos.
    <Escritorio
      apps={apps}
      badges={{ [CHAT_ID]: unread }}
      notifications={notifications}
      onDismissNotification={(id) => setNotifications((prev) => prev.filter((n) => n.id !== id))}
      onFocusChange={onFocusChange}
    />
  );
}

export function EscritorioDocker() {
  return (
    <Sesion user="dev" machine="Notebook de Lumen">
      <EscritorioLumen />
    </Sesion>
  );
}
