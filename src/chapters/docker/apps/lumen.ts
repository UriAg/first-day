/**
 * Behaviors of Lumen's apps (technical design §2.2), "all healthy" version for Act 1.
 * Log formats copy the real tools: NestJS's ConsoleLogger, nginx's combined access log.
 * Source of truth: chapters/docker/script.md, "World details for Act 1".
 */
import type {
  AppBehavior,
  AppContext,
  Behaviors,
  HttpRequest,
  HttpResponse,
} from '../../../simulators/docker';
import { noise, orderNumber, visits, type Visit } from './traffic';

// --- Log line formats ---

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** NestJS ConsoleLogger timestamp (en-US locale): `12/05/2025, 6:20:14 PM`. */
function nestDate(time: number): string {
  const d = new Date(time);
  const hour = d.getUTCHours() % 12 || 12;
  const ampm = d.getUTCHours() < 12 ? 'AM' : 'PM';
  return `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${d.getUTCFullYear()}, ${hour}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} ${ampm}`;
}

/**
 * ANSI colors of Nest's ConsoleLogger (cli-colors.util): the level paints the pid, the level and
 * the message; the context is always yellow. Nest 10 colors unless NO_COLOR is set, even without a
 * TTY, so the escape codes are in the container's real logs and `docker logs` shows them.
 */
const ESC = '\x1b';
const paint = (code: number, text: string) => `${ESC}[${code}m${text}${ESC}[39m`;
const LEVEL_COLOR = { LOG: 32, WARN: 33, ERROR: 31 } as const;

/** `[Nest] 1  - 12/05/2025, 6:20:14 PM     LOG [Context] message`, with Nest's colors. */
export function nestLine(
  time: number,
  context: string,
  message: string,
  level: 'LOG' | 'WARN' | 'ERROR' = 'LOG',
): string {
  const color = LEVEL_COLOR[level];
  return (
    paint(color, '[Nest] 1  - ') +
    `${nestDate(time)} ` +
    paint(color, level.padStart(7)) +
    ' ' +
    paint(33, `[${context}] `) +
    paint(color, message)
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** nginx combined log format. */
export function accessLine(
  time: number,
  client: string,
  req: string,
  status: number,
  bytes: number,
  agent: string,
): string {
  const d = new Date(time);
  const stamp = `${pad(d.getUTCDate())}/${MONTHS[d.getUTCMonth()] ?? ''}/${d.getUTCFullYear()}:${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000`;
  return `${client} - - [${stamp}] "${req} HTTP/1.1" ${status} ${bytes} "-" "${agent}"`;
}

// --- API (NestJS) ---

const PRODUCTS = [
  { id: 101, name: 'Lámpara de escritorio Halo', price: 38900 },
  { id: 117, name: 'Velador Luna', price: 24500 },
  { id: 142, name: 'Guirnalda Cálida 10 m', price: 15900 },
  { id: 203, name: 'Foco inteligente Brisa', price: 12300 },
];

function json(status: number, body: unknown): HttpResponse {
  const text = JSON.stringify(body);
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': String(new TextEncoder().encode(text).length),
    },
    body: text,
  };
}

/** What the API answers, and what it logs, for a request. */
function apiHandle(
  method: string,
  path: string,
  time: number,
): { response: HttpResponse; logs: string[] } {
  const ms = 4 + Math.floor(noise(time) * 30);
  const log = (status: number) => nestLine(time, 'HTTP', `${method} ${path} ${status} ${ms}ms`);
  if (method === 'GET' && path === '/products') {
    return { response: json(200, PRODUCTS), logs: [log(200)] };
  }
  const product = /^\/products\/(\d+)$/.exec(path);
  if (method === 'GET' && product) {
    const id = Number(product[1]);
    const found = PRODUCTS.find((p) => p.id === id) ?? {
      id,
      name: `Producto ${id}`,
      price: 9900 + (id % 7) * 1000,
    };
    return { response: json(200, found), logs: [log(200)] };
  }
  if (method === 'POST' && path === '/checkout') {
    const order = orderNumber(time);
    return {
      response: json(201, { order, status: 'paid' }),
      logs: [nestLine(time, 'CheckoutService', `Order ${order} paid`), log(201)],
    };
  }
  return {
    response: json(404, {
      message: `Cannot ${method} ${path}`,
      error: 'Not Found',
      statusCode: 404,
    }),
    logs: [log(404)],
  };
}

const api: AppBehavior = {
  listens: [3000],
  onHttp(ctx, req) {
    // The healthcheck endpoint does not log (otherwise it would write every 30 seconds).
    if (req.path === '/health') return json(200, { status: 'ok' });
    const result = apiHandle(req.method, req.path, ctx.world.now);
    for (const line of result.logs) ctx.log(line);
    return result.response;
  },
};

// --- web (nginx: the front end and a proxy to the API) ---

const INDEX_HTML =
  '<!doctype html>\n<html lang="es">\n<head><meta charset="utf-8"><title>Lumen — Iluminá tu casa</title><script type="module" src="/assets/index-4f2a91c.js"></script></head>\n<body><div id="app"></div></body>\n</html>\n';

const NOT_FOUND_HTML =
  '<html>\r\n<head><title>404 Not Found</title></head>\r\n<body>\r\n<center><h1>404 Not Found</h1></center>\r\n<hr><center>nginx/1.27.3</center>\r\n</body>\r\n</html>\r\n';

function webHandle(
  ctx: AppContext,
  req: { method: string; path: string; client: string; agent: string; time: number },
): HttpResponse {
  let response: HttpResponse;
  if (req.path.startsWith('/api/')) {
    // location /api/ { proxy_pass http://api:3000/; }: nginx strips the /api prefix.
    response = ctx.request('api', 3000, { method: req.method, path: req.path.slice(4) }) ?? {
      status: 502,
      body: '<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>nginx/1.27.3</center>\r\n</body>\r\n</html>\r\n',
    };
  } else if (req.path === '/' || req.path === '/index.html') {
    response = { status: 200, headers: { 'Content-Type': 'text/html' }, body: INDEX_HTML };
  } else {
    response = { status: 404, headers: { 'Content-Type': 'text/html' }, body: NOT_FOUND_HTML };
  }
  const bytes = new TextEncoder().encode(response.body).length;
  ctx.log(
    accessLine(
      req.time,
      req.client,
      `${req.method} ${req.path}`,
      response.status,
      bytes,
      req.agent,
    ),
    'stdout',
    req.time,
  );
  return response;
}

const web: AppBehavior = {
  listens: [80],
  onHttp(ctx, req: HttpRequest) {
    const from = ctx.world.containers.find((c) => c.name === req.from);
    const client =
      req.client?.address ?? (from && from.id !== ctx.container.id ? from.ipAddress : '127.0.0.1');
    return webHandle(ctx, {
      method: req.method,
      path: req.path,
      client,
      agent: req.client?.agent ?? 'curl/8.11.1',
      time: ctx.world.now,
    });
  },
  onTick(ctx, from, to) {
    // The store's customers keep browsing while the user plays.
    for (const visit of visits(from, to)) webHandle(ctx, { ...visit, time: visit.time });
  },
};

// --- worker ---

/** Every 15 minutes the worker sends the pending emails; it logs only if there were any. */
export function workerLines(from: number, to: number): { time: number; text: string }[] {
  const lines: { time: number; text: string }[] = [];
  const step = 15 * 60_000;
  for (let t = Math.ceil(from / step) * step; t < to; t += step) {
    const sent = Math.floor(noise(t / step + 3) * 6 * (new Date(t).getUTCHours() < 7 ? 0.3 : 1));
    if (sent === 0) continue;
    lines.push({
      time: t + 812,
      text: nestLine(
        t + 812,
        'EmailJob',
        `Sent ${sent} order confirmation email${sent === 1 ? '' : 's'}`,
      ),
    });
  }
  return lines;
}

const worker: AppBehavior = {
  onTick(ctx, from, to) {
    for (const line of workerLines(from, to)) ctx.log(line.text, 'stdout', line.time);
  },
};

export const lumenBehaviors: Behaviors = { api, web, worker };

/** The store's history before the act starts, for the snapshot (same source as the live logs). */
export function historicTraffic(
  from: number,
  to: number,
): { web: { time: number; text: string }[]; api: { time: number; text: string }[] } {
  const webLines: { time: number; text: string }[] = [];
  const apiLines: { time: number; text: string }[] = [];
  for (const visit of visits(from, to)) {
    let status = 200;
    let bytes = new TextEncoder().encode(INDEX_HTML).length;
    if (visit.path.startsWith('/api/')) {
      const result = apiHandle(visit.method, visit.path.slice(4), visit.time);
      for (const text of result.logs) apiLines.push({ time: visit.time, text });
      status = result.response.status;
      bytes = new TextEncoder().encode(result.response.body).length;
    }
    webLines.push({
      time: visit.time,
      text: accessLine(
        visit.time,
        visit.client,
        `${visit.method} ${visit.path}`,
        status,
        bytes,
        visit.agent,
      ),
    });
  }
  return { web: webLines, api: apiLines };
}

export type { Visit };
