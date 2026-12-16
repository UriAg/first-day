/**
 * The official `nginx` image run on its own (M3.5's `status` container and the Playground): its
 * entrypoint and start-up lines, the default page, a 404 for anything else (with its `[error]`
 * line) and the access log in the image's `main` format. Source of truth: chapters/docker/script.md
 * (M3.5, "World details for Act 3") and reference/outputs/act3-27/28/29.
 *
 * Adapted to prod-01: its Ubuntu kernel and one worker process per vCPU (the capture, on a
 * 6-CPU WSL2 machine, shows six).
 */
import {
  DEFAULT_HOST,
  MIB,
  type AppBehavior,
  type AppContext,
  type Behaviors,
  type HttpRequest,
  type HttpResponse,
  type LogLine,
} from '../../../simulators/docker';
import { accessLine } from './format';
import { noise } from './traffic';

/** One `nginx` release as an image ships it. */
export interface NginxRelease {
  version: string;
  /** The `built by` line's compiler. */
  gcc: string;
  /** The default page's text. */
  page: string;
  /** When the page was written into the image (its `Last-Modified`). */
  pageModified: number;
}

/** prod-01's kernel, as `uname -r` gives it (the same as `lumen-web`'s start-up). */
export const PROD01_KERNEL = '6.8.0-49-generic';

/** The current default page (act3-27, 896 bytes; its two trailing spaces kept as escapes). */
export const WELCOME_PAGE = `<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
<style>
html { color-scheme: light dark; }
body { width: 35em; margin: 0 auto;
font-family: Tahoma, Verdana, Arial, sans-serif; }
</style>
</head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, nginx is successfully installed and working.
Further configuration is required for the web server, reverse proxy,\x20
API gateway, load balancer, content cache, or other features.</p>

<p>For online documentation and support please refer to
<a href="https://nginx.org/">nginx.org</a>.<br/>
To engage with the community please visit
<a href="https://community.nginx.org/">community.nginx.org</a>.<br/>
For enterprise grade support, professional services, additional\x20
security features and capabilities please refer to
<a href="https://f5.com/nginx">f5.com/nginx</a>.</p>

<p><em>Thank you for using nginx.</em></p>
</body>
</html>
`;

/** The older default page of the 1.27 releases (615 bytes). */
export const OLD_WELCOME_PAGE = `<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
<style>
html { color-scheme: light dark; }
body { width: 35em; margin: 0 auto;
font-family: Tahoma, Verdana, Arial, sans-serif; }
</style>
</head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and
working. Further configuration is required.</p>

<p>For online documentation and support please refer to
<a href="http://nginx.org/">nginx.org</a>.<br/>
Commercial support is available at
<a href="http://nginx.com/">nginx.com</a>.</p>

<p><em>Thank you for using nginx.</em></p>
</body>
</html>
`;

const bytes = (text: string) => new TextEncoder().encode(text).length;

/** nginx's built-in error page. */
const errorPage = (status: string, version: string) =>
  `<html>\r\n<head><title>${status}</title></head>\r\n<body>\r\n<center><h1>${status}</h1></center>\r\n<hr><center>nginx/${version}</center>\r\n</body>\r\n</html>\r\n`;

const pad = (n: number) => String(n).padStart(2, '0');

/** The error log's timestamp (UTC): `2026/12/05 16:43:16`. */
export function errorStamp(time: number): string {
  const d = new Date(time);
  return `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

const cpusOf = (ctx: AppContext) => (ctx.world.host ?? DEFAULT_HOST).cpus;

/** The entrypoint and the master's start-up, for an image with its default configuration. */
export function nginxImageStartLogs(t: number, release: NginxRelease, cpus: number): LogLine[] {
  const out = (dt: number, text: string): LogLine => ({ time: t + dt, stream: 'stdout', text });
  const notice = (text: string): LogLine => ({
    time: t + 12,
    stream: 'stderr',
    text: `${errorStamp(t + 12)} [notice] 1#1: ${text}`,
  });
  return [
    out(
      0,
      '/docker-entrypoint.sh: /docker-entrypoint.d/ is not empty, will attempt to perform configuration',
    ),
    out(0, '/docker-entrypoint.sh: Looking for shell scripts in /docker-entrypoint.d/'),
    out(1, '/docker-entrypoint.sh: Launching /docker-entrypoint.d/10-listen-on-ipv6-by-default.sh'),
    out(
      4,
      '10-listen-on-ipv6-by-default.sh: info: Getting the checksum of /etc/nginx/conf.d/default.conf',
    ),
    out(
      6,
      '10-listen-on-ipv6-by-default.sh: info: Enabled listen on IPv6 in /etc/nginx/conf.d/default.conf',
    ),
    out(6, '/docker-entrypoint.sh: Sourcing /docker-entrypoint.d/15-local-resolvers.envsh'),
    out(7, '/docker-entrypoint.sh: Launching /docker-entrypoint.d/20-envsubst-on-templates.sh'),
    out(9, '/docker-entrypoint.sh: Launching /docker-entrypoint.d/30-tune-worker-processes.sh'),
    out(10, '/docker-entrypoint.sh: Configuration complete; ready for start up'),
    notice('using the "epoll" event method'),
    notice(`nginx/${release.version}`),
    notice(`built by ${release.gcc} `),
    notice(`OS: Linux ${PROD01_KERNEL}`),
    notice('getrlimit(RLIMIT_NOFILE): 1048576:1048576'),
    notice('start worker processes'),
    ...Array.from({ length: cpus }, (_, i) => notice(`start worker process ${29 + i}`)),
  ];
}

/** The client as nginx sees it: the Browser's or curl's address, or the calling container's. */
function clientOf(ctx: AppContext, req: HttpRequest): { address: string; agent: string } {
  if (req.client) return req.client;
  const from = ctx.world.containers.find((c) => c.name === req.from);
  const address = from && from.id !== ctx.container.id ? from.ipAddress : '127.0.0.1';
  // TODO(reference): the curl version inside the nginx images.
  return { address, agent: 'curl/8.14.1' };
}

/** The behavior of a container running `release`'s image with its default configuration. */
export function nginxApp(release: NginxRelease): AppBehavior {
  const notFound = errorPage('404 Not Found', release.version);
  const notAllowed = errorPage('405 Not Allowed', release.version);
  const etag = `"${Math.floor(release.pageModified / 1000).toString(16)}-${bytes(release.page).toString(16)}"`;
  return {
    listens: [80],
    // STOPSIGNAL SIGQUIT: a graceful shutdown, done well before Docker's timeout.
    // TODO(reference): nginx's shutdown lines (`signal 3 (SIGQUIT) received…`) are not logged.
    stop: { after: 100, exitCode: 0 },
    onStart(ctx) {
      for (const line of nginxImageStartLogs(ctx.world.now, release, cpusOf(ctx))) {
        ctx.log(line.text, line.stream, line.time);
      }
      return undefined;
    },
    onHttp(ctx, req) {
      const now = ctx.world.now;
      // Each request is a new connection (`*N` in the error log), served by one of the workers.
      const connection = Number(ctx.memo('connections') ?? 0) + 1;
      ctx.setMemo('connections', connection);
      const workerPid = 29 + ((connection - 1) % cpusOf(ctx));
      const client = clientOf(ctx, req);
      const path = req.path.split('?')[0] ?? '/';
      const head = req.method === 'HEAD';
      const common = { Server: `nginx/${release.version}`, Date: new Date(now).toUTCString() };
      let response: HttpResponse;
      let error: string | undefined;
      if (req.method !== 'GET' && !head) {
        response = {
          status: 405,
          headers: {
            ...common,
            'Content-Type': 'text/html',
            'Content-Length': String(bytes(notAllowed)),
            Connection: 'keep-alive',
          },
          body: notAllowed,
        };
      } else if (path === '/' || path === '/index.html') {
        response = {
          status: 200,
          headers: {
            ...common,
            'Content-Type': 'text/html',
            'Content-Length': String(bytes(release.page)),
            'Last-Modified': new Date(release.pageModified).toUTCString(),
            Connection: 'keep-alive',
            ETag: etag,
            'Accept-Ranges': 'bytes',
          },
          body: head ? '' : release.page,
        };
      } else {
        response = {
          status: 404,
          headers: {
            ...common,
            'Content-Type': 'text/html',
            'Content-Length': String(bytes(notFound)),
            Connection: 'keep-alive',
          },
          body: head ? '' : notFound,
        };
        error =
          `${errorStamp(now)} [error] ${workerPid}#${workerPid}: *${connection} open() "/usr/share/nginx/html${path}" failed (2: No such file or directory), ` +
          `client: ${client.address}, server: localhost, request: "${req.method} ${req.path} HTTP/1.1", host: "${req.host}"`;
      }
      // The image's `main` format: combined plus `"$http_x_forwarded_for"`.
      ctx.log(
        `${accessLine(now, client.address, `${req.method} ${req.path}`, response.status, bytes(response.body), client.agent)} "-"`,
        'stdout',
      );
      if (error) ctx.log(error, 'stderr');
      return response;
    },
    usage(ctx) {
      const jitter = 1 + (noise(Math.floor(ctx.world.now / 1000) + 41) - 0.5) * 0.02;
      return { memory: 4.3 * MIB * jitter, cpu: 0, pids: 1 + cpusOf(ctx) };
    },
  };
}

/** Releases, by the behavior name a container of each image gets. */
export const NGINX_RELEASES: Record<string, NginxRelease> = {
  nginx: {
    version: '1.31.10',
    gcc: 'gcc 14.2.0 (Debian 14.2.0-19)',
    page: WELCOME_PAGE,
    pageModified: Date.UTC(2025, 10, 19, 16, 56, 13),
  },
  // TODO(reference): the `built by` line and the page date of the tags other than `latest`.
  'nginx-alpine': {
    version: '1.31.10',
    gcc: 'gcc 14.2.0 (Alpine 14.2.0)',
    page: WELCOME_PAGE,
    pageModified: Date.UTC(2025, 10, 19, 17, 2, 41),
  },
  'nginx-1.27': {
    version: '1.27.5',
    gcc: 'gcc 12.2.0 (Debian 12.2.0-14)',
    page: OLD_WELCOME_PAGE,
    pageModified: Date.UTC(2025, 3, 16, 12, 1, 11),
  },
  'nginx-1.27-alpine': {
    version: '1.27.5',
    gcc: 'gcc 14.2.0 (Alpine 14.2.0)',
    page: OLD_WELCOME_PAGE,
    pageModified: Date.UTC(2025, 3, 16, 12, 9, 53),
  },
};

/** The behaviors of the registry's images (part of `lumenBehaviors`). */
export const nginxBehaviors: Behaviors = Object.fromEntries(
  Object.entries(NGINX_RELEASES).map(([name, release]) => [name, nginxApp(release)]),
);
