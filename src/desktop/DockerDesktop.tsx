import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LUMEN } from '../companies';
import { baseDirs, baseFiles, baseMeta } from '../chapters/docker/world/files';
import { act1World } from '../chapters/docker/world/act1';
import {
  LAST_LOGIN,
  NOTEBOOK_ADDRESS,
  NOTEBOOK_HOST,
  PROD_01,
  notebookDirs,
  notebookFiles,
  notebookMeta,
} from '../chapters/docker/world/notebook';
import { lumenBehaviors } from '../chapters/docker/apps/lumen';
import { DockerServer } from './dockerServer';
import { useSimClock } from './simClock';
import {
  LUCIA,
  STORE_URL,
  WIKI_ONBOARDING_URL,
  prologueMessages,
} from '../chapters/docker/prologue';
import { Chat, type ChatConversation } from './apps/Chat';
import { Browser, type Site } from './apps/Browser';
import { Guide } from './apps/Guide';
import { Desktop } from './Desktop';
import { BrowserIcon, ChatIcon, GuideIcon, TerminalIcon } from './icons';
import { Terminal } from './terminal/Terminal';
import type { AppContext, AppDefinition, DesktopNotification } from './types';
import { useScriptedChat, type DeliveredMessage } from './useScriptedChat';
import { useShellSession } from './useShellSession';

/*
 * The Docker chapter desktop: the notebook Lumen gives the user.
 * Messages and addresses come from the script (chapters/docker/script.md, Prólogo).
 * In B3 the mission engine replaces the scripted chat.
 */

// A real terminal shows nothing on opening; this line only says it is a simulation.
const BANNER = 'Entorno simulado de Primer Día. Escribí `help` para ver los comandos disponibles.';

const SESSION = {
  local: { host: NOTEBOOK_HOST, files: notebookFiles, dirs: notebookDirs, meta: notebookMeta },
  remote: { host: 'prod-01', files: baseFiles, dirs: baseDirs, meta: baseMeta },
  ssh: { server: PROD_01, lastLogin: LAST_LOGIN, address: NOTEBOOK_ADDRESS },
};

const CHAT_ID = 'charla';
const BROWSER_ID = 'navegador';

const SITES: Site[] = [
  {
    title: 'Lumen · Tienda',
    url: STORE_URL,
    color: '#e0803a',
    render: () => <p className="browser__placeholder">La tienda se conecta al simulador en B4.</p>,
  },
  {
    title: 'Wiki · Onboarding',
    url: WIKI_ONBOARDING_URL,
    color: '#3b6fd8',
    render: () => <p className="browser__placeholder">La wiki de onboarding llega en B3.</p>,
  },
];

/** "dev@prod-01:~$ " → "dev@prod-01: ~", like the title of a real terminal emulator. */
const titleFromPrompt = (prompt: string) => prompt.replace(/\$ $/, '').replace(':', ': ');

/**
 * Each Terminal window opens a new shell on the notebook; `ssh prod-01` reaches the server.
 * The Docker world is the server's, shared by every window.
 */
function TerminalApp({ focused, setTitle, close, server }: AppContext & { server: DockerServer }) {
  const session = useShellSession({ server, ...SESSION });
  const { prompt, run: runLine, busy, interrupt, pollOutput, complete, eof } = session;

  const onEof = useCallback(() => {
    const result = eof();
    if (result.close) close();
    else setTitle(titleFromPrompt(prompt()));
    return { output: result.output, close: result.close ?? false };
  }, [eof, close, setTitle, prompt]);

  const subscribe = useCallback(
    (write: (text: string, done: boolean) => void) =>
      server.subscribe(() => {
        const result = pollOutput();
        if (result.text || result.done) write(result.text, result.done);
      }),
    [server, pollOutput],
  );

  useEffect(() => {
    setTitle(titleFromPrompt(prompt()));
  }, [prompt, setTitle]);

  const run = useCallback(
    (line: string, columns: number) => {
      const result = runLine(line, columns);
      // `exit` on the notebook ends the terminal's shell: the window closes, like a real one.
      if (result.close) close();
      else setTitle(titleFromPrompt(prompt()));
      return result;
    },
    [runLine, prompt, setTitle, close],
  );

  return (
    <Terminal
      prompt={prompt}
      run={run}
      banner={BANNER}
      focused={focused}
      busy={busy}
      onInterrupt={interrupt}
      subscribe={subscribe}
      complete={complete}
      onEof={onEof}
    />
  );
}

/**
 * The Docker course desktop, already logged in: messages only start running here.
 * Logging out goes back to the catalog.
 */
export function DockerDesktop({ onLogout }: { onLogout: () => void }) {
  const [focusedApp, setFocusedApp] = useState<string | null>(null);
  const focusedRef = useRef<string | null>(null);
  const [chatOpened, setChatOpened] = useState(false);
  const [readCount, setReadCount] = useState(0);
  const [notifications, setNotifications] = useState<DesktopNotification[]>([]);
  const [browserRequest, setBrowserRequest] = useState<{ url: string; seq: number }>();

  // prod-01: one Docker world for the whole desktop, advanced by the simulated clock.
  const clock = useSimClock();
  const [server] = useState(() => new DockerServer(act1World(), lumenBehaviors));
  useEffect(() => {
    server.tick(clock.now());
    const timer = setInterval(() => server.tick(clock.now()), 1_000);
    return () => clearInterval(timer);
  }, [server, clock]);

  // A message arriving with the chat in the background raises a notification, like on a real desktop.
  const onDeliver = useCallback((message: DeliveredMessage, index: number) => {
    if (focusedRef.current === CHAT_ID) return;
    setNotifications((prev) => [
      ...prev,
      { id: `lucia-${index}`, appId: CHAT_ID, title: LUCIA.name, body: message.text },
    ]);
  }, []);
  const chat = useScriptedChat(prologueMessages, chatOpened, onDeliver);
  const deliveredRef = useRef(0);
  useEffect(() => {
    deliveredRef.current = chat.delivered.length;
  }, [chat.delivered.length]);

  const onFocusChange = useCallback((appId: string | null) => {
    const previous = focusedRef.current;
    focusedRef.current = appId;
    setFocusedApp(appId);
    // Whatever arrived while the chat was in front is already read.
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
        presence: 'available',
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
        multiWindow: true,
        newWindowShortcut: { ctrl: true, alt: true, key: 't' },
        render: (ctx) => <TerminalApp {...ctx} server={server} />,
      },
      {
        id: BROWSER_ID,
        name: 'Navegador web',
        icon: BrowserIcon,
        defaultSize: { width: 900, height: 600 },
        onDesktop: true,
        pinned: true,
        render: () => (
          <Browser sites={SITES} bookmarks={SITES.map((s) => s.url)} request={browserRequest} />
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
          <Chat
            me={LUMEN.user}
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
        render: () => <Guide chapter="Docker" stage="Prólogo" />,
      },
    ],
    [conversations, browserRequest, server],
  );

  return (
    // Calm arrival: no open windows; Lucía's first message arrives a few seconds later.
    <Desktop
      apps={apps}
      badges={{ [CHAT_ID]: unread }}
      notifications={notifications}
      onDismissNotification={(id) => setNotifications((prev) => prev.filter((n) => n.id !== id))}
      onFocusChange={onFocusChange}
      onLogout={onLogout}
    />
  );
}
