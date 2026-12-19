/**
 * Behaviors of Lumen's apps (technical design §2.2): what each one writes when it starts, how it
 * answers HTTP and what it does as time goes by. Log formats copy the real tools (see format.ts).
 * Source of truth: chapters/docker/script.md, "World details for Act 1" and "for Act 2".
 *
 * The API reads `PAYMENT_API_KEY` from its container's environment, which is fixed when the
 * container is created: with the key empty, every checkout fails (Act 2).
 */
import {
  DEFAULT_HOST,
  MIB,
  memoryAt,
  type AppBehavior,
  type AppContext,
  type Behaviors,
  type Container,
  type HttpRequest,
  type HttpResponse,
  type LogLine,
  type MemoryPoint,
  type RedisClient,
} from '../../../simulators/docker';
import { accessLine, nestLine } from './format';
import { errorStamp, nginxBehaviors } from './nginx';
import {
  API_LOGS_AFTER,
  API_READY_AFTER,
  MIGRATIONS_EXIT_AFTER,
  MIGRATIONS_RETRY_EVERY,
  MIGRATIONS_TRIES,
  apiStartLogs,
  giveUpLine,
  migrationLogs,
  nginxStartLogs,
  redisStartLogs,
  waitingLine,
  workerStartLogs,
} from './startup';
import { noise, orderNumber, orderTimes, visits, type Visit } from './traffic';

export { accessLine, nestLine };

// --- API (NestJS) ---

const PRODUCTS = [
  { id: 101, name: 'Lámpara de escritorio Halo', price: 38900 },
  { id: 117, name: 'Velador Luna', price: 24500 },
  { id: 142, name: 'Guirnalda Cálida 10 m', price: 15900 },
  { id: 203, name: 'Foco inteligente Brisa', price: 12300 },
];

/** A product of the catalog by its ID (the ones the script does not list get a plain name). */
const productOf = (id: number) =>
  PRODUCTS.find((p) => p.id === id) ?? {
    id,
    name: `Producto ${id}`,
    price: 9900 + (id % 7) * 1000,
  };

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
    return { response: json(200, productOf(Number(product[1]))), logs: [log(200)] };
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

/**
 * Another container answers to `host` on one of this container's networks (Docker's DNS): the
 * API started by hand with `docker run`, outside `lumen_default`, cannot resolve `db`.
 */
function resolves(ctx: AppContext, host: string): boolean {
  const mine = new Set(ctx.container.config.networks.map((n) => n.name));
  return ctx.world.containers.some(
    (c) =>
      c.id !== ctx.container.id &&
      c.state.status === 'running' &&
      c.config.networks.some((n) => mine.has(n.name) && n.aliases.includes(host)),
  );
}

/** How often the API's pool retries a database it cannot reach (Acts 4 and 5). */
export const DB_RETRY_EVERY = 5_000;

/** The pool's error line: v2's `ECONNREFUSED 127.0.0.1:3306`, or `ENOTFOUND db` outside the network. */
export const dbErrorLine = (time: number, error: string): string =>
  nestLine(time, 'Database', error, 'ERROR');

/** The start-up without the "Connected to MySQL" line (it never connected). */
const startWithoutDb = (t: number): LogLine[] =>
  apiStartLogs(t).filter((l) => !l.text.includes('Connected to MySQL'));

/** Retries every 5 s since the start, each one logged as an error on stderr. */
function retryLines(ctx: AppContext, from: number, to: number, error: string): void {
  const start = ctx.container.state.startedAt;
  const first = Math.max(
    start + DB_RETRY_EVERY,
    start + Math.ceil((from - start) / DB_RETRY_EVERY) * DB_RETRY_EVERY,
  );
  for (let t = first; t < to; t += DB_RETRY_EVERY) {
    if (t >= from) ctx.log(dbErrorLine(t, error), 'stderr', t);
  }
}

// --- Act 8: `LOG_LEVEL: debug` and a database waiting for disk -----------------------------------

/**
 * Bytes per second the API writes at debug level (section 11, D159: every request, every recos
 * call and every SQL query, about 100 KB/s).
 */
export const DEBUG_LOG_RATE = 107_000;

/** The API runs with `LOG_LEVEL=debug`. */
export const debugLevel = (env: readonly string[]): boolean => env.includes('LOG_LEVEL=debug');

/** How long the API waits for a query before it gives up (section 11, chapter data). */
export const QUERY_TIMEOUT = 10_000;

// script gap: the SQL of the debug lines is elided in the script (`SELECT … 2ms`); plausible
// queries for each request.
const DEBUG_SQL: Record<string, string> = {
  products: 'SELECT id, sku, name, price, stock FROM products ORDER BY id',
  product: 'SELECT id, sku, name, price, stock FROM products WHERE id = ?',
  checkout: 'INSERT INTO orders (customer_id, total, coupon, status) VALUES (?, ?, ?, ?)',
};

/** At debug level, the lines a request adds before its HTTP line (recos's call, the query). */
function debugLines(
  ctx: AppContext,
  method: string,
  path: string,
  recos?: number,
  cart?: readonly number[],
): void {
  if (!debugLevel(ctx.container.config.env)) return;
  const now = ctx.world.now;
  if (recos !== undefined) {
    const url = envValue(ctx.container.config.env, 'RECOS_URL') ?? 'http://recos:4000';
    const query = cart ? `product=${recos}&cart=${cart.join(',')}` : `product=${recos}`;
    ctx.log(nestLine(now, 'RecosClient', `GET ${url}/recs?${query} 200 3ms`, 'DEBUG'));
  }
  const sql =
    method === 'POST' && path === '/checkout'
      ? DEBUG_SQL.checkout
      : /^\/products\/\d+$/.test(path)
        ? DEBUG_SQL.product
        : path === '/products'
          ? DEBUG_SQL.products
          : undefined;
  if (sql)
    ctx.log(nestLine(now, 'Database', `${sql} ${1 + Math.floor(noise(now) * 3)}ms`, 'DEBUG'));
}

const api: AppBehavior = {
  listens: [3000],
  // At debug level it writes every request, recos call and query (Act 8).
  logRate: (ctx) => (debugLevel(ctx.container.config.env) ? DEBUG_LOG_RATE : 0),
  // NestJS's shutdown hooks: it exits cleanly on SIGTERM, well before Docker's timeout.
  stop: { after: 400, exitCode: 0 },
  onStart(ctx) {
    if (!resolves(ctx, 'db')) {
      // Started by hand, outside Lumen's network (script, Act 4: "Running the app by hand").
      // script gap: only `getaddrinfo ENOTFOUND db` is given; logged like v2's pool errors.
      logAll(ctx, startWithoutDb(ctx.world.now + API_LOGS_AFTER));
      ctx.setMemo('noDb', true);
      return { readyAfter: API_READY_AFTER, memory: API_START_MEMORY };
    }
    logAll(ctx, apiStartLogs(ctx.world.now + API_LOGS_AFTER));
    return { readyAfter: API_READY_AFTER, memory: API_START_MEMORY };
  },
  onTick(ctx, from, to) {
    if (ctx.memo('noDb')) retryLines(ctx, from, to, 'getaddrinfo ENOTFOUND db');
    // The store's customers buy (section 9): each order is a row in `lumen.orders`.
    else {
      const orders = orderTimes(from, to).length;
      for (let i = 0; i < orders; i++) ctx.mysql('db')?.insert('lumen', 'orders');
    }
  },
  usage: (ctx) => steady(ctx, 118.4 * MIB, 0.4, 7, 1),
  onHttp(ctx, req) {
    // The healthcheck endpoint does not log (otherwise it would write every 30 seconds).
    if (req.path === '/health') return json(200, { status: 'ok' });
    const hasKey = paymentKeyOf(ctx.container.config.env) !== '';
    const result = apiHandle(req.method, req.path, ctx.world.now, hasKey);
    debugLines(ctx, req.method, req.path);
    // A paid order is a row in the database and queues its confirmation email for the worker.
    if (result.response.status === 201) {
      const db = ctx.mysql('db');
      db?.insert('lumen', 'orders');
      if (db?.stalled()) {
        // MySQL waits for disk (Act 8, D160): the query hangs until the API's timeout. The
        // simulator answers at once; the store's «Comprar» waits `QUERY_TIMEOUT` before showing it.
        // The same timeout line as Act 9's thrashing checkouts (P9-10).
        logQueryTimeout(ctx, ctx.world.now);
        return json(500, INTERNAL_ERROR);
      }
      for (const line of result.logs) ctx.log(line.text, line.stream);
      const order = (JSON.parse(result.response.body) as { order: number }).order;
      ctx.redis('redis')?.rpush(EMAIL_QUEUE, emailItem(order));
      return result.response;
    }
    for (const line of result.logs) ctx.log(line.text, line.stream);
    return result.response;
  },
};

/** A query that hit the API's timeout (section 12, chapter data): the error and the request. */
export function logQueryTimeout(ctx: AppContext, time: number): void {
  ctx.log(
    nestLine(time, 'Database', `Query timeout after ${QUERY_TIMEOUT}ms`, 'ERROR'),
    'stderr',
    time,
  );
  ctx.log(nestLine(time, 'HTTP', `POST /checkout 500 ${QUERY_TIMEOUT + 4}ms`), 'stdout', time);
}

// --- v2 with dbpool-lite 2.4.0 (Act 5): the pool ignores `host` and goes to 127.0.0.1 ---

const V2_DB_ERROR = 'connect ECONNREFUSED 127.0.0.1:3306';

/**
 * The broken v2 (`c5a09f3`, `dbpool-lite` 2.4.0): the usual start-up, then every 5 s the pool's
 * `ECONNREFUSED 127.0.0.1:3306`. It listens on 3000, but everything that needs the database
 * answers 500 and `/health` 503, so the healthcheck fails from its first probe (script, "What v2
 * does at runtime"). `DB_HOST` is still `db`: the library ignores it.
 */
const apiV2: AppBehavior = {
  ...api,
  onStart(ctx) {
    logAll(ctx, startWithoutDb(ctx.world.now + API_LOGS_AFTER));
    return { readyAfter: API_READY_AFTER, memory: API_START_MEMORY };
  },
  onTick(ctx, from, to) {
    retryLines(ctx, from, to, V2_DB_ERROR);
  },
  onHttp(ctx, req) {
    if (req.path === '/health') return json(503, { status: 'error', database: 'down' });
    const ms = 1 + Math.floor(noise(ctx.world.now) * 3);
    const known =
      (req.method === 'GET' && /^\/products(\/\d+)?$/.test(req.path)) ||
      (req.method === 'POST' && req.path === '/checkout');
    const status = known ? 500 : 404;
    ctx.log(nestLine(ctx.world.now, 'HTTP', `${req.method} ${req.path} ${status} ${ms}ms`));
    return known
      ? json(500, INTERNAL_ERROR)
      : json(404, {
          message: `Cannot ${req.method} ${req.path}`,
          error: 'Not Found',
          statusCode: 404,
        });
  },
};

// --- v2.1 (`7b3e5a0`, Act 7): each product page asks recos, at RECOS_URL ---

/** A variable of the container's environment (undefined when it is not set). */
const envValue = (env: readonly string[], key: string): string | undefined =>
  env.find((e) => e.startsWith(`${key}=`))?.slice(key.length + 1);

/**
 * The four recommendations for a product, or Node's error as the client logs it: `getaddrinfo
 * ENOTFOUND <name>` when the name does not resolve from this container, `connect ECONNREFUSED
 * <ip>:<port>` when nobody listens there (`localhost` is the API itself). The client fails fast
 * (section 10, "Simplifications").
 */
function askRecos(
  ctx: AppContext,
  product: number,
  cart?: readonly number[],
): { recs: number[] } | { error: string } {
  const value = envValue(ctx.container.config.env, 'RECOS_URL');
  let url: URL;
  try {
    const query = cart ? `product=${product}&cart=${cart.join(',')}` : `product=${product}`;
    url = new URL(`${value ?? 'undefined'}/recs?${query}`);
  } catch {
    // script gap: an API without RECOS_URL is not given; fetch's own error for the URL.
    return { error: 'Invalid URL' };
  }
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  const address = ctx.lookup(url.hostname);
  if (address === null) return { error: `getaddrinfo ENOTFOUND ${url.hostname}` };
  const response = ctx.request(url.hostname, port, {
    method: 'GET',
    path: `${url.pathname}${url.search}`,
  });
  if (!response) return { error: `connect ECONNREFUSED ${address}:${port}` };
  try {
    const body = JSON.parse(response.body) as { recommendations?: unknown };
    if (Array.isArray(body.recommendations)) return { recs: body.recommendations as number[] };
  } catch {
    // Not recos's answer: the page fails like a refused one would.
  }
  return { error: `Unexpected response from recos (${response.status})` };
}

/**
 * v2.1: the API as `d2f6b18`, plus recos on every product page (section 10, "API v2.1 at
 * runtime"). `/health` does not check recos; the catalog and the checkout work either way. With
 * recos out of reach the page answers 500 and the client's error goes to stderr.
 */
const apiV21: AppBehavior = {
  ...api,
  onHttp(ctx, req) {
    const product = /^\/products\/(\d+)$/.exec(req.path);
    if (req.method !== 'GET' || !product) return api.onHttp?.(ctx, req) ?? json(404, {});
    const id = Number(product[1]);
    const now = ctx.world.now;
    const asked = askRecos(ctx, id);
    if ('error' in asked) {
      const ms = 2 + Math.floor(noise(now) * 5);
      ctx.log(nestLine(now, 'RecosClient', asked.error, 'ERROR'), 'stderr');
      ctx.log(nestLine(now, 'HTTP', `GET ${req.path} 500 ${ms}ms`));
      return json(500, INTERNAL_ERROR);
    }
    const ms = 6 + Math.floor(noise(now) * 30);
    debugLines(ctx, req.method, req.path, id);
    ctx.log(nestLine(now, 'HTTP', `GET ${req.path} 200 ${ms}ms`));
    return json(200, { ...productOf(id), recommendations: asked.recs });
  },
};

// --- recos (Act 7): Nico's recommendations service ---

/** Every 5 minutes recos refreshes the catalog from `API_URL`. */
export const RECOS_REFRESH_EVERY = 5 * 60_000;
// script gap: the refresh's phase is not given. One falls 66 s into every fifth minute (x1:06, x6:06), so that
// Monday's deploy window (09:36:05 to 09:36:21, no API) logs its one `ENOTFOUND api` at 09:36:06.
const RECOS_REFRESH_OFFSET = 66_000;
/** The catalog's size as recos logs it (section 10). */
export const RECOS_CATALOG = 312;

/**
 * The products recommended for a product, always the same: the rest of the catalog the store
 * shows (playtest 2026-12-19: IDs outside it read «Producto 230» in the store).
 */
export const recommendationsFor = (product: number): number[] =>
  PRODUCTS.map((p) => p.id).filter((id) => id !== product);

function refreshCatalog(ctx: AppContext, t: number): void {
  let url: URL;
  try {
    url = new URL(envValue(ctx.container.config.env, 'API_URL') ?? 'http://localhost:3000');
  } catch {
    return;
  }
  const port = Number(url.port || 80);
  const address = ctx.lookup(url.hostname);
  const fail = (error: string) =>
    ctx.log(`WARN [Recos] catalog refresh failed: ${error}`, 'stderr', t);
  if (address === null) return fail(`getaddrinfo ENOTFOUND ${url.hostname}`);
  const response = ctx.request(url.hostname, port, { method: 'GET', path: '/products' });
  if (!response) return fail(`connect ECONNREFUSED ${address}:${port}`);
  ctx.log(`LOG [Recos] catalog refreshed: ${RECOS_CATALOG} products`, 'stdout', t);
}

const recos: AppBehavior = {
  listens: [4000],
  usage: (ctx) => steady(ctx, 41.6 * MIB, 0.1, 7, 6),
  onTick(ctx, from, to) {
    const first =
      Math.ceil((from - RECOS_REFRESH_OFFSET) / RECOS_REFRESH_EVERY) * RECOS_REFRESH_EVERY +
      RECOS_REFRESH_OFFSET;
    for (let t = first; t < to; t += RECOS_REFRESH_EVERY) {
      if (t >= from && t >= ctx.container.state.startedAt) refreshCatalog(ctx, t);
    }
  },
  onHttp(_ctx, req) {
    const url = new URL(req.path, 'http://recos');
    if (url.pathname === '/health') return json(200, { status: 'ok' });
    if (url.pathname === '/recs') {
      const product = Number(url.searchParams.get('product'));
      return json(200, { product, recommendations: recommendationsFor(product) });
    }
    return json(404, { error: 'not found' });
  },
};

// --- web (nginx: the front end and a proxy to the API) ---

const INDEX_HTML =
  '<!doctype html>\n<html lang="es">\n<head><meta charset="utf-8"><title>Lumen — Iluminá tu casa</title><script type="module" src="/assets/index-4f2a91c.js"></script></head>\n<body><div id="app"></div></body>\n</html>\n';

const NOT_FOUND_HTML =
  '<html>\r\n<head><title>404 Not Found</title></head>\r\n<body>\r\n<center><h1>404 Not Found</h1></center>\r\n<hr><center>nginx/1.27.3</center>\r\n</body>\r\n</html>\r\n';

/** The store's public name: the Host header of the customers' visits. */
const STORE_HOST = 'lumen.example';

const BAD_GATEWAY_HTML =
  '<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>nginx/1.27.3</center>\r\n</body>\r\n</html>\r\n';

function webHandle(
  ctx: AppContext,
  req: {
    method: string;
    path: string;
    client: string;
    agent: string;
    time: number;
    host: string;
  },
): HttpResponse {
  let response: HttpResponse;
  let error: string | undefined;
  if (req.path.startsWith('/api/')) {
    // `location /api/`: nginx strips the /api prefix and resolves `api` with Docker's DNS on each
    // request (default.conf's `resolver`), so a recreated API is found at its new address.
    response = ctx.request('api', 3000, { method: req.method, path: req.path.slice(4) }) ?? {
      status: 502,
      body: BAD_GATEWAY_HTML,
    };
    // A name Docker's DNS does not answer: nginx logs it on stderr, from the worker that took
    // the connection (reference/outputs/act7-nginx-03, -07). Each request is a new connection.
    if (response.status === 502 && ctx.lookup('api') === null) {
      const connection = Number(ctx.memo('connections') ?? 0) + 1;
      ctx.setMemo('connections', connection);
      const worker = 29 + ((connection - 1) % cpusOf(ctx));
      error =
        `${errorStamp(req.time)} [error] ${worker}#${worker}: *${connection} api could not be resolved (3: Host not found), ` +
        `client: ${req.client}, server: , request: "${req.method} ${req.path} HTTP/1.1", host: "${req.host}"`;
    }
  } else if (req.path === '/' || req.path === '/index.html') {
    response = { status: 200, headers: { 'Content-Type': 'text/html' }, body: INDEX_HTML };
  } else {
    response = { status: 404, headers: { 'Content-Type': 'text/html' }, body: NOT_FOUND_HTML };
  }
  // The error log is written when the upstream fails, before the request's access line.
  if (error) ctx.log(error, 'stderr', req.time);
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
  // nginx's master runs as root and forks one worker per CPU as `nginx` (the kernel's tables).
  process: {
    comm: 'nginx',
    uid: 0,
    workers: 'cpus',
    workerUid: 101,
    // The master's row in section 12's OOM table.
    mainShare: 0.511,
    filePages: 502,
    vmPages: 2099,
    pgtables: 65536,
  },
  usage: (ctx) => steady(ctx, 6.211 * MIB, 0.1, 1 + cpusOf(ctx), 2),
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
      host: req.host,
    });
  },
  onTick(ctx, from, to) {
    // The store's customers keep browsing while the user plays.
    for (const visit of visits(from, to))
      webHandle(ctx, { ...visit, time: visit.time, host: STORE_HOST });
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

// --- what each app uses (`docker stats`) ---

const cpusOf = (ctx: AppContext) => (ctx.world.host ?? DEFAULT_HOST).cpus;

/** A steady app: its memory with a small deterministic jitter (±1 %) per second. */
function steady(ctx: AppContext, memory: number, cpu: number, pids: number, seed: number) {
  const second = Math.floor(ctx.world.now / 1000);
  const jitter = 1 + (noise(second * 7 + seed) - 0.5) * 0.02;
  return {
    memory: memory * jitter,
    steady: memory,
    cpu: cpu * (0.5 + noise(second * 11 + seed)),
    pids,
  };
}

/**
 * The API's memory while it boots (Node and Nest's modules): past 50 MiB right after
 * `Starting Nest application...`, so a `-m 50m` run dies there; 118.4 MiB once it is up.
 */
const API_START_MEMORY = [
  { after: 0, bytes: 24 * MIB },
  { after: API_LOGS_AFTER, bytes: 46 * MIB },
  { after: API_LOGS_AFTER + 40, bytes: 86 * MIB },
  { after: API_READY_AFTER, bytes: 108 * MIB },
  { after: 3000, bytes: 118.4 * MIB },
];

// --- worker ---

/** Redis lists the API and the worker share (`lumen-redis`). */
export const EMAIL_QUEUE = 'queue:emails';
export const INVOICE_QUEUE = 'queue:invoices';

/** One pending confirmation email, as the API queues it. */
export const emailItem = (order: number): string =>
  JSON.stringify({ type: 'order-confirmation', order });

/** The nightly invoicing job's batch, as it queues it. */
export const invoiceBatchItem = (invoices: number): string =>
  JSON.stringify({ type: 'invoice-batch', invoices });

/**
 * The invoice batch's run, from the moment the worker takes it (script, "World details for Act
 * 3"): memory from 61.2 MiB up 45.44 MiB/s to 402 MiB, held while it works, back to 64.1 MiB when
 * done. Under a 256 MiB limit the kernel kills it 4.3 s in.
 */
export const WORKER_IDLE = 61.2 * MIB;
export const WORKER_AFTER_BATCH = 64.1 * MIB;
export const BATCH_PEAK = 402 * MIB;
/** `Processing invoice batch…`, after the process starts (with a pending batch). */
export const BATCH_AFTER_START = 1200;
/** From `Processing…` to `Invoice batch done`. */
export const BATCH_TAKES = 40_000;
/** The backlog of emails: 25 every 5 s, the first 5 s after the batch. */
export const BACKLOG_EVERY = 5000;
export const BACKLOG_SIZE = 25;
const EMAIL_CYCLE = 15 * 60_000;
const EMAIL_CYCLE_OFFSET = 812;

export function batchMemory(begin: number): MemoryPoint[] {
  return [
    { at: begin, bytes: WORKER_IDLE },
    { at: begin + 13, bytes: WORKER_IDLE },
    { at: begin + 7513, bytes: BATCH_PEAK },
    { at: begin + BATCH_TAKES, bytes: BATCH_PEAK },
    { at: begin + BATCH_TAKES + 800, bytes: WORKER_AFTER_BATCH },
  ];
}

const emailsLine = (time: number, sent: number) =>
  nestLine(time, 'EmailJob', `Sent ${sent} order confirmation email${sent === 1 ? '' : 's'}`);

/** The size of the pending batch (`invoices` in its item), if there is one. */
function pendingBatch(store: RedisClient): number | undefined {
  if (store.llen(INVOICE_QUEUE) === 0) return undefined;
  const item = store.lrange(INVOICE_QUEUE, 0, 0)[0] ?? '';
  try {
    const parsed = JSON.parse(item) as { invoices?: unknown };
    if (typeof parsed.invoices === 'number') return parsed.invoices;
  } catch {
    // Not the job's format: the worker still takes it as a batch.
  }
  return 0;
}

/** The worker takes the batch at `begin`: it logs it and its memory starts to climb. */
function beginBatch(ctx: AppContext, begin: number, invoices: number): void {
  ctx.log(
    nestLine(begin, 'InvoiceJob', `Processing invoice batch (${invoices} items)...`),
    'stdout',
    begin,
  );
  ctx.setMemory(batchMemory(begin));
  ctx.setMemo('batch', begin);
  ctx.setMemo('invoices', invoices);
}

/**
 * Lumen's worker, one process for both queues. At start-up it resumes a pending invoice batch
 * first and only then sends the emails waiting in Redis; it also takes a batch that arrives while
 * it runs (the midnight job). After a batch it sends the backlog, 25 every 5 s, and then goes back
 * to its 15-minute cycle. Each `Sent` line takes those items off `queue:emails` at that moment.
 */
const worker: AppBehavior = {
  onStart(ctx) {
    const now = ctx.world.now;
    logAll(ctx, workerStartLogs(now));
    const store = ctx.redis('redis');
    const invoices = store ? pendingBatch(store) : undefined;
    if (invoices !== undefined) beginBatch(ctx, now + BATCH_AFTER_START, invoices);
    // Whatever waits in the email queue goes out right after the start-up.
    else if (store && store.llen(EMAIL_QUEUE) > 0) ctx.setMemo('sendAt', now + BATCH_AFTER_START);
    return undefined;
  },
  onTick(ctx, from, to) {
    const store = ctx.redis('redis');
    if (!store) return;
    let batch = ctx.memo('batch');
    if (batch === undefined) {
      const invoices = pendingBatch(store);
      if (invoices !== undefined) {
        const begin = Math.max(from, ctx.container.state.startedAt + BATCH_AFTER_START);
        if (begin < to) {
          beginBatch(ctx, begin, invoices);
          batch = begin;
        }
      }
    }
    if (typeof batch === 'number') {
      const done = batch + BATCH_TAKES;
      if (done < from || done >= to) return;
      ctx.log(
        nestLine(done, 'InvoiceJob', `Invoice batch done: ${ctx.memo('invoices') ?? 0} invoices`),
        'stdout',
        done,
      );
      store.del(INVOICE_QUEUE);
      ctx.setMemo('batch', undefined);
      ctx.setMemo('batched', true);
      ctx.setMemo('sendAt', done + BACKLOG_EVERY);
    }
    let sendAt = ctx.memo('sendAt');
    while (typeof sendAt === 'number' && sendAt < to) {
      const sent = store.lpop(EMAIL_QUEUE, BACKLOG_SIZE).length;
      if (sent === 0) {
        sendAt = undefined;
        break;
      }
      ctx.log(emailsLine(sendAt, sent), 'stdout', sendAt);
      sendAt = sent === BACKLOG_SIZE ? sendAt + BACKLOG_EVERY : undefined;
    }
    ctx.setMemo('sendAt', sendAt);
    if (sendAt !== undefined) return;
    // The usual cycle: every 15 minutes, whatever is waiting.
    const first = Math.ceil((from - EMAIL_CYCLE_OFFSET) / EMAIL_CYCLE) * EMAIL_CYCLE;
    for (let t = first + EMAIL_CYCLE_OFFSET; t < to; t += EMAIL_CYCLE) {
      if (t < from) continue;
      const pending = store.llen(EMAIL_QUEUE);
      if (pending === 0) continue;
      store.lpop(EMAIL_QUEUE, pending);
      ctx.log(emailsLine(t, pending), 'stdout', t);
    }
  },
  usage(ctx) {
    const batch = ctx.memo('batch');
    const now = ctx.world.now;
    const busy = typeof batch === 'number' && now >= batch && now < batch + BATCH_TAKES;
    const second = Math.floor(now / 1000);
    return {
      memory: ctx.memo('batched') ? WORKER_AFTER_BATCH : WORKER_IDLE,
      cpu: busy ? 97.6 + noise(second * 13) * 1.2 : 0.2 + noise(second * 13) * 0.4,
      pids: 7,
    };
  },
};

/**
 * The worker on the v2.2 (`3d8f0a6`, Act 9): the same worker, at section 12's 64.3 MiB.
 * script gap: the worker's figure moves from Act 3's 61.2/64.1 MiB to 64.3 MiB with the v2.2.
 */
const workerV22: AppBehavior = {
  ...worker,
  // Its row in section 12's OOM table.
  process: { comm: 'node', uid: 1000, filePages: 1870, vmPages: 251545, pgtables: 962560 },
  usage(ctx) {
    const base = worker.usage?.(ctx) ?? { cpu: 0.2, pids: 7, memory: 0 };
    return { ...base, memory: WORKER_V22, steady: WORKER_V22 };
  },
};
export const WORKER_V22 = 64.3 * MIB;

/**
 * The worker on v2: the same pool error every 5 s, and no emails (they wait in `queue:emails` and
 * go out after the rollback).
 */
const workerV2: AppBehavior = {
  usage: (ctx) => ({
    memory: WORKER_IDLE,
    cpu: 0.2 + noise(Math.floor(ctx.world.now / 1000)) * 0.4,
    pids: 7,
  }),
  onStart(ctx) {
    logAll(ctx, workerStartLogs(ctx.world.now));
    return undefined;
  },
  onTick(ctx, from, to) {
    retryLines(ctx, from, to, V2_DB_ERROR);
  },
};

// --- migrations, redis and db: their start-up (the job also ends) ---

/** When the MySQL server the job reaches as `db` accepts connections (undefined: none starting). */
function dbReadyAt(ctx: AppContext): number | undefined {
  const mine = new Set(ctx.container.config.networks.map((n) => n.name));
  const db = ctx.world.containers.find(
    (c) =>
      c.state.status === 'running' &&
      c.config.networks.some((n) => mine.has(n.name) && n.aliases.includes('db')),
  );
  if (!db?.process) return undefined;
  return db.process.readyAt ?? ctx.world.now;
}

/**
 * The migrations job: it connects to `db`; while MySQL is not ready (a database initializing, as
 * on staging after a `down -v`) it says so every 2 s, up to 30 times (section 9), and then runs.
 * If no container answers to `db` on its network, all 30 tries fail and it exits 1 (D211).
 */
const migrations: AppBehavior = {
  onStart(ctx) {
    const now = ctx.world.now;
    if (!resolves(ctx, 'db')) {
      // No `db` on its network (started on a network the database left, D211): every try fails,
      // and after the last one it gives up.
      for (let n = 1; n <= MIGRATIONS_TRIES; n++) {
        const t = now + 410 + (n - 1) * MIGRATIONS_RETRY_EVERY;
        ctx.log(waitingLine(t, n).text, 'stdout', t);
      }
      const end = now + 410 + MIGRATIONS_TRIES * MIGRATIONS_RETRY_EVERY;
      const line = giveUpLine(end);
      ctx.log(line.text, line.stream, end);
      return { exit: { after: end - now + 40, code: 1 } };
    }
    const ready = dbReadyAt(ctx);
    let start = now;
    if (ready !== undefined && ready > now + 410) {
      let n = 1;
      for (; n <= MIGRATIONS_TRIES && now + 410 + (n - 1) * MIGRATIONS_RETRY_EVERY < ready; n++) {
        const t = now + 410 + (n - 1) * MIGRATIONS_RETRY_EVERY;
        ctx.log(waitingLine(t, n).text, 'stdout', t);
      }
      start = now + (n - 1) * MIGRATIONS_RETRY_EVERY;
    }
    logAll(ctx, migrationLogs(start));
    return { exit: { after: start - now + MIGRATIONS_EXIT_AFTER, code: 0 } };
  },
};

const redis: AppBehavior = {
  datastore: 'redis',
  listens: [6379],
  process: { comm: 'redis-server', uid: 999, filePages: 567, vmPages: 11095, pgtables: 106496 },
  usage: (ctx) => steady(ctx, 9.832 * MIB, 0.3, 5, 3),
  onStart(ctx) {
    logAll(ctx, redisStartLogs(ctx.world.now));
    return undefined;
  },
};

/** MySQL: the simulator's `mysql:8.0` entrypoint writes its start-up and keeps its data. */
const db: AppBehavior = {
  datastore: 'mysql',
  listens: [3306],
  // MySQL's threads that ask for memory are its connections: the kernel prints `connection`
  // (D184), the name the server gives them.
  process: {
    comm: 'mysqld',
    uid: 999,
    thread: 'connection',
    filePages: 2398,
    vmPages: 533594,
    pgtables: 1077248,
  },
  usage: (ctx) => steady(ctx, 384.8 * MIB, 0.6, 37, 4),
};

// --- Act 9: the v2.2 with carts, recos's caches and a server short of memory ---

/** recos at start (Node and its modules), before any cache (section 12). */
export const RECOS_START_MEMORY = 41.6 * MIB;
/** What `8a4c1f9`'s cache grows a minute with the store's traffic sending carts (section 12). */
export const RECOS_GROWTH_PER_MIN = 22.4 * MIB;
/** `f2d7a60`'s plateau, reached 30 s after the start (section 12). */
export const RECOS_BOUNDED_MEMORY = 44.8 * MIB;
// script gap: when recos listens after its start is not given; a Node process with no modules
// to load is up in well under a second.
const RECOS_READY_AFTER = 344;
/** How far ahead a growing plan is drawn (it is redrawn when the carts stop or come back). */
const GROWTH_HORIZON = 7 * 86_400_000;

/** recos's start: its line once it listens, then the first catalog refresh. */
function recosStart(ctx: AppContext): void {
  const ready = ctx.world.now + RECOS_READY_AFTER;
  ctx.log('LOG [Recos] listening on 4000 (response cache on)', 'stdout', ready);
  refreshCatalog(ctx, ready + 41);
}

/** recos's own every-5-minutes refresh (the same phase as Act 7's). */
function recosRefreshes(ctx: AppContext, from: number, to: number): void {
  const first =
    Math.ceil((from - RECOS_REFRESH_OFFSET) / RECOS_REFRESH_EVERY) * RECOS_REFRESH_EVERY +
    RECOS_REFRESH_OFFSET;
  for (let t = first; t < to; t += RECOS_REFRESH_EVERY) {
    if (t >= from && t >= ctx.container.state.startedAt) refreshCatalog(ctx, t);
  }
}

/** An API that sends the visitor's cart with each product page runs (the v2.2). */
const cartsArrive = (ctx: AppContext): boolean =>
  ctx.world.containers.some((c) => c.behavior === 'api-v22' && c.state.status === 'running');

/** The bytes a plan says at `t` (its last point after it). */
function planBytes(points: readonly MemoryPoint[] | undefined, t: number, fallback: number) {
  return points?.length ? memoryAt(points, t) : fallback;
}

const growth = (from: number, bytes: number): MemoryPoint[] => [
  { at: from, bytes },
  { at: from + GROWTH_HORIZON, bytes: bytes + (RECOS_GROWTH_PER_MIN * GROWTH_HORIZON) / 60_000 },
];

/**
 * recos `8a4c1f9` (section 12, D167): every call with a new cart is a new key and keeps a copy of
 * the catalog, never evicted. Its memory grows 22.4 MiB a minute from its start, while
 * an API v2.2 sends it carts; without one it stays where it is (simplification: linear, as the
 * traffic is not).
 */
const recosCache: AppBehavior = {
  ...recos,
  // Its row in section 12's OOM table (page tables grow with what it maps).
  process: { comm: 'node', uid: 1000, filePages: 576, vmPages: 285192, pgtablesPerPage: 8.1915 },
  onStart(ctx) {
    recosStart(ctx);
    const growing = cartsArrive(ctx);
    ctx.setMemo('growing', growing);
    // Section 12's formula: 41.6 MiB + 22.4 MiB × minutes since its last start.
    return {
      readyAfter: RECOS_READY_AFTER,
      memory: growing
        ? growth(ctx.world.now, RECOS_START_MEMORY).map((p) => ({
            after: p.at - ctx.world.now,
            bytes: p.bytes,
          }))
        : [{ after: 0, bytes: RECOS_START_MEMORY }],
    };
  },
  onTick(ctx, from, to) {
    recosRefreshes(ctx, from, to);
    const plan = ctx.container.process?.memory;
    const growing = ctx.memo('growing') === true;
    const carts = cartsArrive(ctx);
    // When the carts began or stopped inside this tick: the v2.2's start or its end (so the
    // line does not depend on how the clock steps).
    const apis = ctx.world.containers.filter((c) => c.behavior === 'api-v22');
    const within = (t: number) => (t > from && t <= to ? t : undefined);
    if (growing && !carts) {
      const ended = Math.min(...apis.map((c) => within(c.state.finishedAt) ?? to), to);
      ctx.setMemory([{ at: ended, bytes: planBytes(plan, ended, RECOS_START_MEMORY) }]);
      ctx.setMemo('growing', false);
    } else if (!growing && carts) {
      const began = Math.min(
        ...apis
          .filter((c) => c.state.status === 'running')
          .map((c) => within(c.state.startedAt) ?? from),
      );
      ctx.setMemory(growth(began, planBytes(plan, began, RECOS_START_MEMORY)));
      ctx.setMemo('growing', true);
    }
  },
  usage: (ctx) => {
    const second = Math.floor(ctx.world.now / 1000);
    return {
      memory: planBytes(ctx.container.process?.memory, ctx.world.now, RECOS_START_MEMORY),
      cpu: 1.85 * (0.9 + noise(second * 11 + 6) * 0.2),
      pids: 7,
    };
  },
};

/** recos `f2d7a60` (section 12): its bounded cache fills in 30 s and stays at 44.8 MiB. */
const recosBounded: AppBehavior = {
  ...recos,
  onStart(ctx) {
    recosStart(ctx);
    return {
      readyAfter: RECOS_READY_AFTER,
      memory: [
        { after: 0, bytes: RECOS_START_MEMORY },
        { after: 30_000, bytes: RECOS_BOUNDED_MEMORY },
      ],
    };
  },
  onTick: (ctx, from, to) => recosRefreshes(ctx, from, to),
  usage: (ctx) => {
    const second = Math.floor(ctx.world.now / 1000);
    return { memory: RECOS_BOUNDED_MEMORY, cpu: 0.1 * (0.5 + noise(second * 11 + 6)), pids: 7 };
  },
};

/**
 * The visitor's cart sent with a product page (chapter data, deterministic): one to three
 * products, the same for the same moment.
 */
export function cartAt(time: number): number[] {
  const size = 1 + Math.floor(noise(time * 3 + 1) * 3);
  return Array.from({ length: size }, (_, i) => 1 + Math.floor(noise(time * 5 + i * 17) * 340));
}

/**
 * How much slower the API answers when the server thrashes (section 12: the page cache gone,
 * everything re-read from disk): ×20 at the threshold, up to seconds next to the OOM.
 * script gap: only "×20" and one example (`GET /products 200 2841ms`) are given.
 */
export const thrashFactor = (pressure: number): number => (pressure > 0 ? 20 + 180 * pressure : 1);

/**
 * From what pressure a checkout's queries pass the API's 10 s timeout (implementation data:
 * the six of 14:31 to 14:52, section 12).
 */
export const CHECKOUT_TIMEOUT_PRESSURE = 0.6;

/** A recos the API talks to: a recos container on one of its networks. */
function recosOf(ctx: AppContext): Container | undefined {
  const mine = new Set(ctx.container.config.networks.map((n) => n.name));
  return ctx.world.containers.find(
    (c) => c.behavior?.startsWith('recos') && c.config.networks.some((n) => mine.has(n.name)),
  );
}

/**
 * The API's lines for a recos that died while the store was browsing: the call in flight at the
 * kill (`read ECONNRESET`), then one while the new process starts (`connect ECONNREFUSED`: the
 * name and address stay through a policy restart; captured, C9-16).
 */
function recosDeathLines(ctx: AppContext, death: number, ip: string): void {
  const product = (t: number) => PRODUCTS[Math.floor(noise(t) * PRODUCTS.length)]?.id ?? 1;
  const reset = death + 2;
  ctx.log(nestLine(reset, 'RecosClient', 'read ECONNRESET', 'ERROR'), 'stderr', reset);
  ctx.log(
    nestLine(
      reset,
      'HTTP',
      `GET /products/${product(reset)} 500 ${180 + Math.floor(noise(reset) * 90)}ms`,
    ),
    'stdout',
    reset,
  );
  const refused = death + 61;
  ctx.log(
    nestLine(refused, 'RecosClient', `connect ECONNREFUSED ${ip}:4000`, 'ERROR'),
    'stderr',
    refused,
  );
  ctx.log(
    nestLine(refused, 'HTTP', `GET /products/${product(refused)} 500 3ms`),
    'stdout',
    refused,
  );
}

/** Lines whose request time is scaled (`… 200 12ms`). */
function slowed(ctx: AppContext, factor: number): AppContext {
  if (factor === 1) return ctx;
  return new Proxy(ctx, {
    get(target, key, receiver) {
      if (key !== 'log') return Reflect.get(target, key, receiver) as unknown;
      return (text: string, stream?: 'stdout' | 'stderr', at?: number) =>
        target.log(
          text.replace(/ (\d+)ms$/, (_, ms: string) => ` ${Math.round(Number(ms) * factor)}ms`),
          stream,
          at,
        );
    },
  });
}

/**
 * v2.2 (`3d8f0a6`, Act 9): v2.1 sending the visitor's cart to recos with each product page (for
 * the coupons by category), 124.6 MiB steady; slow when the server thrashes, its checkouts timing
 * out past `CHECKOUT_TIMEOUT_PRESSURE`; and the client's errors when recos dies under it.
 */
const apiV22: AppBehavior = {
  ...apiV21,
  usage: (ctx) => steady(ctx, 124.6 * MIB, 0.5, 7, 1),
  onTick(ctx, from, to) {
    // The orders of the store's customers: those caught by the thrash time out (their request
    // started 10 s before its lines).
    if (ctx.memo('noDb')) retryLines(ctx, from, to, 'getaddrinfo ENOTFOUND db');
    else {
      const took = QUERY_TIMEOUT + 4;
      for (const t of orderTimes(from, to)) {
        if (ctx.pressure(t) < CHECKOUT_TIMEOUT_PRESSURE) ctx.mysql('db')?.insert('lumen', 'orders');
      }
      // A timed-out order logs when its 10 s are up.
      for (const t of orderTimes(from - took, to - took)) {
        if (ctx.pressure(t) >= CHECKOUT_TIMEOUT_PRESSURE) logQueryTimeout(ctx, t + took);
      }
    }
    // recos died under the store's traffic: the client's errors at that moment.
    const target = recosOf(ctx);
    if (target?.ipAddress) ctx.setMemo('recosIp', target.ipAddress);
    const death = target?.state.finishedAt ?? 0;
    const restarted =
      target !== undefined &&
      // The tick that ends at the kill still sees recos running: the next one starts there.
      death >= from &&
      death <= to &&
      death !== ctx.memo('recosDeath') &&
      (target.state.status === 'restarting' ||
        (target.state.status === 'running' && target.state.startedAt >= death));
    if (restarted) {
      ctx.setMemo('recosDeath', death);
      const ip = target.ipAddress || String(ctx.memo('recosIp') ?? '');
      if (ip) recosDeathLines(ctx, death, ip);
    }
  },
  onHttp(ctx, req) {
    const factor = thrashFactor(ctx.pressure());
    const slow = slowed(ctx, factor);
    const product = /^\/products\/(\d+)$/.exec(req.path);
    if (req.method !== 'GET' || !product) return api.onHttp?.(slow, req) ?? json(404, {});
    const id = Number(product[1]);
    const now = ctx.world.now;
    const cart = cartAt(now);
    const asked = askRecos(ctx, id, cart);
    if ('error' in asked) {
      // A recos between its death and its new start keeps its address (C9-16).
      const target = recosOf(ctx);
      const ip = String(ctx.memo('recosIp') ?? '');
      const error =
        asked.error.startsWith('getaddrinfo') && target?.state.status === 'restarting' && ip
          ? `connect ECONNREFUSED ${ip}:4000`
          : asked.error;
      const ms = 2 + Math.floor(noise(now) * 5);
      ctx.log(nestLine(now, 'RecosClient', error, 'ERROR'), 'stderr');
      slow.log(nestLine(now, 'HTTP', `GET ${req.path} 500 ${ms}ms`));
      return json(500, INTERNAL_ERROR);
    }
    const ms = 6 + Math.floor(noise(now) * 30);
    debugLines(ctx, req.method, req.path, id, cart);
    slow.log(nestLine(now, 'HTTP', `GET ${req.path} 200 ${ms}ms`));
    return json(200, { ...productOf(id), recommendations: asked.recs });
  },
  // Its row in section 12's OOM table.
  process: { comm: 'node', uid: 1000, filePages: 2033, vmPages: 259434, pgtables: 1286144 },
};

export const lumenBehaviors: Behaviors = {
  api,
  'api-v2': apiV2,
  'api-v21': apiV21,
  'api-v22': apiV22,
  recos,
  'recos-cache': recosCache,
  'recos-bounded': recosBounded,
  web,
  worker,
  'worker-v2': workerV2,
  'worker-v22': workerV22,
  migrations,
  redis,
  db,
  ...nginxBehaviors,
};

/**
 * staging-01 (Act 6): the same apps, without the store's customers. Nobody browses or buys there
 * on their own: its orders are Soporte's, loaded as the story says.
 */
export const stagingBehaviors: Behaviors = {
  ...lumenBehaviors,
  api: {
    ...api,
    onTick(ctx, from, to) {
      if (ctx.memo('noDb')) retryLines(ctx, from, to, 'getaddrinfo ENOTFOUND db');
    },
  },
  web: { ...web, onTick: () => undefined },
};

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
