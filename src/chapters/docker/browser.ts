/**
 * The notebook's Browser on prod-01's addresses (M3.5, and the Playground). Source of truth:
 * chapters/docker/script.md, "World details for Act 3", "Browser addresses on prod-01".
 *
 * - `http://prod-01[:port]` and `http://prod-01.lumen.example[:port]` reach the container published on that host port, on
 *   every address (port 80: `lumen-web`, the store's front end). Each load is an `http.request`
 *   to the container, so its access log gets the line, with the notebook's address as the client;
 *   a page is followed by the browser's `/favicon.ico` request, as a real browser does.
 * - Nothing published there, a port published only on `127.0.0.1`, or a container port with
 *   nothing listening: the connection is refused.
 * - `prod-01` resolves because the office network gives the notebook the DNS search domain
 *   `lumen.example` (its `/etc/resolv.conf`), not because of the ssh alias: the browser never
 *   reads `~/.ssh/config`. `localhost` and `127.0.0.1` are the notebook, which runs nothing:
 *   refused.
 * - `https://` on a plain HTTP port: a TLS error.
 *
 * The desktop renders the page and reports the `browser.visit` event this returns.
 */
import {
  worldRequest,
  type Behaviors,
  type DockerWorld,
  type SimEvent,
} from '../../simulators/docker';
import { lumenBehaviors } from './apps/lumen';
import type { BrowserOutcome, DesktopEvent, ServedBy } from './events';
import { NOTEBOOK_ADDRESS } from './world/notebook';

/** prod-01's public name, the one the Browser can resolve. */
export const PROD01_NAME = 'prod-01.lumen.example';
/** prod-01's short name: the notebook's DNS search domain completes it with `.lumen.example`. */
export const PROD01_SHORT = 'prod-01';
/** Both names of prod-01 in the Browser. */
export const PROD01_NAMES = [PROD01_SHORT, PROD01_NAME];
const NOTEBOOK_NAMES = ['localhost', '127.0.0.1'];

/** The notebook's browser, as the containers log it. */
export const BROWSER_AGENT =
  'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';

/** The texts of the Browser's error pages (script, world details). */
export const BROWSER_ERRORS: Record<Exclude<BrowserOutcome, 'page'>, (host: string) => string> = {
  refused: (host) => `No se puede acceder a este sitio · ${host} rechazó la conexión.`,
  'unknown-host': (host) =>
    `No se puede acceder a este sitio · No se encontró la dirección de ${host}.`,
  tls: (host) => `No se puede establecer una conexión segura con ${host}.`,
};

export interface ParsedUrl {
  scheme: 'http' | 'https';
  host: string;
  port: number;
  path: string;
  /** The port was written in the URL. */
  explicitPort: boolean;
}

/**
 * Reads what was typed in the bar. Without a scheme it is `http://`: a browser that tries HTTPS
 * first falls back to HTTP when the server does not speak TLS.
 */
// script gap: the script gives `http://…` and `https://…` but not a bare `prod-01.lumen.example:8080`
// typed without a scheme; taken as http (the browsers' HTTPS-first modes fall back to HTTP).
export function parseUrl(input: string): ParsedUrl | null {
  const match = /^(?:(https?):\/\/)?([^/:?#\s]+)(?::(\d+))?([^\s]*)$/i.exec(input.trim());
  if (!match) return null;
  const scheme = (match[1]?.toLowerCase() ?? 'http') as 'http' | 'https';
  const port = match[3] ? Number(match[3]) : scheme === 'https' ? 443 : 80;
  const path = match[4] && match[4].startsWith('/') ? match[4] : '/';
  return {
    scheme,
    host: (match[2] ?? '').toLowerCase(),
    port,
    path,
    explicitPort: match[3] !== undefined,
  };
}

/** The URL is one of prod-01's addresses (or the notebook's own), which `browseServer` answers. */
export function isServerUrl(input: string): boolean {
  const url = parseUrl(input);
  return url !== null && (PROD01_NAMES.includes(url.host) || NOTEBOOK_NAMES.includes(url.host));
}

export interface ServerPage {
  outcome: BrowserOutcome;
  /** With `page`: the HTTP status, body and content type. */
  status?: number;
  body?: string;
  contentType?: string;
  served?: ServedBy;
  /** With an error: the text of the Browser's error page. */
  error?: string;
}

/** The running container published on every address at that host port, if any. */
function publishedOn(world: DockerWorld, port: number) {
  return world.containers.find(
    (c) =>
      c.state.status === 'running' &&
      c.config.ports.some((p) => p.hostPort === port && p.hostIp === '0.0.0.0'),
  );
}

/**
 * A page load in the Browser for a prod-01 address: the new world (the containers' logs), the
 * simulator's events, what the page shows, and the `browser.visit` event to report. Null for
 * any other address (the store and the Wiki are the desktop's own sites).
 */
export function browseServer(
  world: DockerWorld,
  input: string,
  behaviors: Behaviors = lumenBehaviors,
  client = { address: NOTEBOOK_ADDRESS, agent: BROWSER_AGENT },
): { world: DockerWorld; events: SimEvent[]; page: ServerPage; visit: DesktopEvent } | null {
  const url = parseUrl(input);
  if (!url || !isServerUrl(input)) return null;
  const shown = `${url.scheme}://${url.host}${url.explicitPort ? `:${url.port}` : ''}${url.path === '/' ? '' : url.path}`;
  const fail = (outcome: Exclude<BrowserOutcome, 'page'>) => ({
    world,
    events: [] as SimEvent[],
    page: { outcome, error: BROWSER_ERRORS[outcome](url.host) },
    visit: { type: 'browser.visit' as const, url: shown, outcome },
  });
  if (NOTEBOOK_NAMES.includes(url.host)) return fail('refused');

  const target = publishedOn(world, url.port);
  if (!target) return fail('refused');
  // The Host header is the name as typed, as a browser sends it.
  const host = url.port === 80 ? url.host : `${url.host}:${url.port}`;
  const first = worldRequest(world, behaviors, url.port, {
    method: 'GET',
    path: url.path,
    host,
    client,
  });
  if (!first.response) return { ...fail('refused'), world: first.world };
  // A plain HTTP server does not answer a TLS handshake: the browser says so (the probe above is
  // not a request the server sees, so its world is dropped).
  if (url.scheme === 'https') return fail('tls');

  const served: ServedBy = {
    id: target.id,
    name: target.name,
    image: target.image,
    standalone: target.config.labels['com.docker.compose.project'] === undefined,
  };
  const events = [...first.events];
  let next = first.world;
  // The browser asks for the site's icon after the page (nginx logs its 404).
  if (url.path === '/') {
    const icon = worldRequest(next, behaviors, url.port, {
      method: 'GET',
      path: '/favicon.ico',
      host,
      client,
    });
    next = icon.world;
    events.push(...icon.events);
  }
  const status = first.response.status;
  return {
    world: next,
    events,
    page: {
      outcome: 'page',
      status,
      body: first.response.body,
      ...(first.response.headers?.['Content-Type']
        ? { contentType: first.response.headers['Content-Type'] }
        : {}),
      served,
    },
    visit: { type: 'browser.visit', url: shown, outcome: 'page', status, served },
  };
}

/**
 * A product page of the Browser's store (Act 7): the page asks the API for the product through
 * lumen-web (`GET /api/products/<id>`). The new world, the simulator's events, the API's answer,
 * and the `store.product` event the desktop reports: the status (null if nothing answered on port
 * 80) and whether the answer brought recos's block (`recommendations`).
 */
export function storeProduct(
  world: DockerWorld,
  product: number,
  behaviors: Behaviors = lumenBehaviors,
  client = { address: NOTEBOOK_ADDRESS, agent: BROWSER_AGENT },
): {
  world: DockerWorld;
  events: SimEvent[];
  body?: string;
  visit: Extract<DesktopEvent, { type: 'store.product' }>;
} {
  const result = worldRequest(world, behaviors, 80, {
    method: 'GET',
    path: `/api/products/${product}`,
    host: 'lumen.example',
    client,
  });
  const status = result.response?.status ?? null;
  let recommendations = false;
  if (status === 200 && result.response) {
    try {
      const body = JSON.parse(result.response.body) as { recommendations?: unknown };
      recommendations = Array.isArray(body.recommendations);
    } catch {
      recommendations = false;
    }
  }
  return {
    world: result.world,
    events: result.events,
    ...(result.response ? { body: result.response.body } : {}),
    visit: { type: 'store.product', product, status, recommendations },
  };
}
