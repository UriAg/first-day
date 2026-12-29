import type { Sandbox } from './runner';

/** No network and no storage: only code that is already inside. */
const POLICY =
  "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:";

/** Runs in the worker: what the runtime needs from it is taken before the runtime strips it. */
function workerBody(): void {
  const scope = self;
  const post = scope.postMessage.bind(scope);
  const listen = scope.addEventListener.bind(scope);
  const channel = new MessageChannel();
  const turns: (() => void)[] = [];
  channel.port1.onmessage = () => turns.shift()?.();
  const turn = (callback: () => void) => {
    turns.push(callback);
    channel.port2.postMessage(0);
  };
  const onUnhandled = (callback: (error: unknown) => void) => {
    listen('unhandledrejection', (event) => {
      event.preventDefault();
      callback(event.reason);
    });
    listen('error', (event) => {
      event.preventDefault();
      callback(event.error);
    });
  };
  let receive: ((text: string) => void) | undefined;
  const onMessage = (callback: (text: string) => void) => {
    receive = callback;
  };
  listen('message', ({ data }: MessageEvent<string | { runtime: string; input: string }>) => {
    if (typeof data === 'string') {
      receive?.(data);
      return;
    }
    const crash = (error: unknown) => {
      post(JSON.stringify({ type: 'crash', message: String(error) }));
    };
    try {
      const { start } = (0, eval)(data.runtime) as {
        start: (host: unknown, input: string) => Promise<void>;
      };
      start({ post, turn, onUnhandled, onMessage }, data.input).catch(crash);
    } catch (error) {
      crash(error);
    }
  });
}

/** Runs in the iframe: starts the worker and passes messages. */
function frameBody(worker: string): void {
  addEventListener(
    'message',
    ({ data, ports: [port] }) => {
      const url = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }));
      const running = new Worker(url);
      running.onmessage = (event) => port?.postMessage({ text: event.data });
      running.onerror = (event) => port?.postMessage({ crash: event.message || 'worker error' });
      running.postMessage(data);
      if (port) port.onmessage = (event) => running.postMessage(event.data);
    },
    { once: true },
  );
}

const inline = (code: string) => code.replaceAll('</', '<\\/');

const page = () => {
  const worker = JSON.stringify(`(${workerBody})()`);
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${POLICY}"><script>(${inline(`${frameBody})(${worker})`)}</script>`;
};

/**
 * A worker inside an iframe with an origin of its own: the code cannot read the site's storage,
 * cannot reach the network, and a loop does not freeze the page. Removing the iframe kills it.
 */
export const browserSandbox: Sandbox = {
  open(payload, onMessage, onCrash) {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = 'Código en ejecución';
    frame.hidden = true;
    frame.srcdoc = page();
    const channel = new MessageChannel();
    channel.port1.onmessage = ({ data }: MessageEvent<{ text?: unknown; crash?: unknown }>) => {
      if (typeof data.text === 'string') onMessage(data.text);
      else if (data.crash !== undefined) onCrash(String(data.crash));
    };
    frame.onload = () => frame.contentWindow?.postMessage(payload, '*', [channel.port2]);
    document.body.append(frame);
    return {
      send(text) {
        channel.port1.postMessage(text);
      },
      kill() {
        channel.port1.close();
        frame.remove();
      },
    };
  },
};
