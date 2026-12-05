/**
 * Behaviors of Lumen's apps (technical design §2.2): what each one writes when it starts, how it
 * answers HTTP and what it does as time goes by. Log formats copy the real tools (see format.ts).
 * Source of truth: chapters/docker/script.md, "World details for Act 1" and "for Act 2".
 *
 * The API reads `PAYMENT_API_KEY` from its container's environment, which is fixed when the
 * container is created: with the key empty, every checkout fails (Act 2).
 */
import type {
  AppBehavior,
  AppContext,
  Behaviors,
  HttpRequest,
  HttpResponse,
  LogLine,
} from '../../../simulators/docker';
import { accessLine, nestLine } from './format';
import {
  API_LOGS_AFTER,
  API_READY_AFTER,
  MIGRATIONS_EXIT_AFTER,
  apiStartLogs,
  migrationLogs,
  mysqlStartLogs,
  nginxStartLogs,
  redisStartLogs,
  workerStartLogs,
} from './startup';
import { noise, orderNumber, visits, type Visit } from './traffic';

export { accessLine, nestLine };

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

/** The payment provider's key the API was given, from its container's environment. */
export function paymentKeyOf(env: readonly string[]): string {
  const pair = env.find((e) => e.startsWith('PAYMENT_API_KEY='));
  return pair ? pair.slice('PAYMENT_API_KEY='.length) : '';
}

/** NestJS's default body for an unhandled error (52 bytes, as nginx logs it). */
const INTERNAL_ERROR = { statusCode: 500, message: 'Internal server error' };

interface ApiLog {
  stream: 'stdout' | 'stderr';
  text: string;
}

/**
 * What the API answers, and what it logs, for a request. Without a payment key the checkout fails
 * inside: the error goes to stderr (Nest's ConsoleLogger writes the `error` level there) and the
 * request line, as always, to stdout.
 */
function apiHandle(
  method: string,
  path: string,
  time: number,
  hasPaymentKey: boolean,
): { response: HttpResponse; logs: ApiLog[] } {
  const ms = 4 + Math.floor(noise(time) * 30);
  const log = (status: number): ApiLog => ({
    stream: 'stdout',
    text: nestLine(time, 'HTTP', `${method} ${path} ${status} ${ms}ms`),
  });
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
    if (!hasPaymentKey) {
      return {
        response: json(500, INTERNAL_ERROR),
        logs: [
          {
            stream: 'stderr',
            text: nestLine(time, 'CheckoutService', 'PAYMENT_API_KEY is not set', 'ERROR'),
          },
          log(500),
        ],
      };
    }
    const order = orderNumber(time);
    return {
      response: json(201, { order, status: 'paid' }),
      logs: [
        { stream: 'stdout', text: nestLine(time, 'CheckoutService', `Order ${order} paid`) },
        log(201),
      ],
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

/** Writes start-up lines given with their own times. */
const logAll = (ctx: AppContext, lines: LogLine[]) => {
  for (const line of lines) ctx.log(line.text, line.stream, line.time);
};

const api: AppBehavior = {
  listens: [3000],
  // NestJS's shutdown hooks: it exits cleanly on SIGTERM, well before Docker's timeout.
  stop: { after: 400, exitCode: 0 },
  onStart(ctx) {
    logAll(ctx, apiStartLogs(ctx.world.now + API_LOGS_AFTER));
    return { readyAfter: API_READY_AFTER };
  },
  onHttp(ctx, req) {
    // The healthcheck endpoint does not log (otherwise it would write every 30 seconds).
    if (req.path === '/health') return json(200, { status: 'ok' });
    const hasKey = paymentKeyOf(ctx.container.config.env) !== '';
    const result = apiHandle(req.method, req.path, ctx.world.now, hasKey);
    for (const line of result.logs) ctx.log(line.text, line.stream);
    return result.response;
  },
};

// --- web (nginx: the front end and a proxy to the API) ---

const INDEX_HTML =
  '<!doctype html>\n<html lang="es">\n<head><meta charset="utf-8"><title>Lumen — Iluminá tu casa</title><script type="module" src="/assets/index-4f2a91c.js"></script></head>\n<body><div id="app"></div></body>\n</html>\n';

const NOT_FOUND_HTML =
  '<html>\r\n<head><title>404 Not Found</title></head>\r\n<body>\r\n<center><h1>404 Not Found</h1></center>\r\n<hr><center>nginx/1.27.3</center>\r\n</body>\r\n</html>\r\n';

const BAD_GATEWAY_HTML =
  '<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>nginx/1.27.3</center>\r\n</body>\r\n</html>\r\n';

function webHandle(
  ctx: AppContext,
  req: { method: string; path: string; client: string; agent: string; time: number },
): HttpResponse {
  let response: HttpResponse;
  if (req.path.startsWith('/api/')) {
    // `location /api/`: nginx strips the /api prefix and resolves `api` with Docker's DNS on each
    // request (default.conf's `resolver`), so a recreated API is found at its new address.
    response = ctx.request('api', 3000, { method: req.method, path: req.path.slice(4) }) ?? {
      status: 502,
      body: BAD_GATEWAY_HTML,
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
  onStart(ctx) {
    logAll(ctx, nginxStartLogs(ctx.world.now));
    return undefined;
  },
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
  onStart(ctx) {
    logAll(ctx, workerStartLogs(ctx.world.now));
    return undefined;
  },
  onTick(ctx, from, to) {
    for (const line of workerLines(from, to)) ctx.log(line.text, 'stdout', line.time);
  },
};

// --- migrations, redis and db: their start-up (the job also ends) ---

const migrations: AppBehavior = {
  onStart(ctx) {
    logAll(ctx, migrationLogs(ctx.world.now));
    return { exit: { after: MIGRATIONS_EXIT_AFTER, code: 0 } };
  },
};

const redis: AppBehavior = {
  onStart(ctx) {
    logAll(ctx, redisStartLogs(ctx.world.now));
    return undefined;
  },
};

const db: AppBehavior = {
  onStart(ctx) {
    logAll(ctx, mysqlStartLogs(ctx.world.now));
    return undefined;
  },
};

export const lumenBehaviors: Behaviors = { api, web, worker, migrations, redis, db };

/** The API as a visit found it: with or without the payment key, or not answering (nginx: 502). */
export type ApiAt = (time: number) => 'paid' | 'no-key' | 'down';

/**
 * The store's history before the act starts, for the snapshot (same source as the live logs).
 * `api` says how the API was at each moment (default: up, with its key).
 */
export function historicTraffic(
  from: number,
  to: number,
  api: ApiAt = () => 'paid',
): { web: { time: number; text: string }[]; api: LogLine[] } {
  const webLines: { time: number; text: string }[] = [];
  const apiLines: LogLine[] = [];
  for (const visit of visits(from, to)) {
    let status = 200;
    let bytes = new TextEncoder().encode(INDEX_HTML).length;
    if (visit.path.startsWith('/api/')) {
      const state = api(visit.time);
      if (state === 'down') {
        status = 502;
        bytes = new TextEncoder().encode(BAD_GATEWAY_HTML).length;
      } else {
        const result = apiHandle(visit.method, visit.path.slice(4), visit.time, state === 'paid');
        for (const line of result.logs) apiLines.push({ time: visit.time, ...line });
        status = result.response.status;
        bytes = new TextEncoder().encode(result.response.body).length;
      }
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
