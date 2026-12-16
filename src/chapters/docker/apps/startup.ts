/**
 * What each of Lumen's apps writes when its process starts: the same lines at the same offsets in
 * the snapshots (the containers' history) and live (`AppBehavior.onStart`, on every start).
 * Source of truth: chapters/docker/script.md, "World details for Act 1" and "for Act 2".
 */
import type { LogLine } from '../../../simulators/docker';
import { nestLine } from './format';

export const out = (time: number, text: string): LogLine => ({ time, stream: 'stdout', text });
export const err = (time: number, text: string): LogLine => ({ time, stream: 'stderr', text });

export function apiStartLogs(t: number): LogLine[] {
  const lines: [number, string][] = [
    [0, 'Starting Nest application...'],
    [21, 'AppModule dependencies initialized +18ms'],
    [22, 'ConfigModule dependencies initialized +1ms'],
    [236, 'DatabaseModule dependencies initialized +212ms'],
    [270, 'QueueModule dependencies initialized +34ms'],
  ];
  const ctx = [
    'NestFactory',
    'InstanceLoader',
    'InstanceLoader',
    'InstanceLoader',
    'InstanceLoader',
  ];
  const result = lines.map(([dt, text], i) => out(t + dt, nestLine(t + dt, ctx[i] ?? '', text)));
  const more: [number, string, string][] = [
    [281, 'DatabaseService', 'Connected to MySQL at db:3306'],
    [284, 'QueueService', 'Connected to Redis at redis:6379'],
    [290, 'RoutesResolver', 'ProductsController {/products}: +6ms'],
    [292, 'RouterExplorer', 'Mapped {/products, GET} route +2ms'],
    [293, 'RouterExplorer', 'Mapped {/products/:id, GET} route +1ms'],
    [294, 'RoutesResolver', 'CheckoutController {/checkout}: +1ms'],
    [295, 'RouterExplorer', 'Mapped {/checkout, POST} route +1ms'],
    [296, 'RoutesResolver', 'HealthController {/health}: +1ms'],
    [297, 'RouterExplorer', 'Mapped {/health, GET} route +1ms'],
    [301, 'NestApplication', 'Nest application successfully started +4ms'],
    [302, 'Bootstrap', 'Listening on port 3000'],
  ];
  return [...result, ...more.map(([dt, c, text]) => out(t + dt, nestLine(t + dt, c, text)))];
}

export function nginxStartLogs(t: number): LogLine[] {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
  return [
    out(
      t,
      '/docker-entrypoint.sh: /docker-entrypoint.d/ is not empty, will attempt to perform configuration',
    ),
    out(t, '/docker-entrypoint.sh: Looking for shell scripts in /docker-entrypoint.d/'),
    out(
      t + 1,
      '/docker-entrypoint.sh: Launching /docker-entrypoint.d/10-listen-on-ipv6-by-default.sh',
    ),
    out(
      t + 4,
      '10-listen-on-ipv6-by-default.sh: info: Getting the checksum of /etc/nginx/conf.d/default.conf',
    ),
    out(
      t + 6,
      '10-listen-on-ipv6-by-default.sh: info: /etc/nginx/conf.d/default.conf differs from the packaged version',
    ),
    out(t + 6, '/docker-entrypoint.sh: Sourcing /docker-entrypoint.d/15-local-resolvers.envsh'),
    out(t + 7, '/docker-entrypoint.sh: Launching /docker-entrypoint.d/20-envsubst-on-templates.sh'),
    out(t + 9, '/docker-entrypoint.sh: Launching /docker-entrypoint.d/30-tune-worker-processes.sh'),
    out(t + 10, '/docker-entrypoint.sh: Configuration complete; ready for start up'),
    err(t + 12, `${stamp} [notice] 1#1: using the "epoll" event method`),
    err(t + 12, `${stamp} [notice] 1#1: nginx/1.27.3`),
    err(t + 12, `${stamp} [notice] 1#1: built by gcc 13.2.1 20240309 (Alpine 13.2.1_git20240309) `),
    err(t + 12, `${stamp} [notice] 1#1: OS: Linux 6.8.0-49-generic`),
    err(t + 12, `${stamp} [notice] 1#1: getrlimit(RLIMIT_NOFILE): 1048576:1048576`),
    err(t + 12, `${stamp} [notice] 1#1: start worker processes`),
    err(t + 12, `${stamp} [notice] 1#1: start worker process 29`),
    err(t + 12, `${stamp} [notice] 1#1: start worker process 30`),
  ];
}

export function redisStartLogs(t: number): LogLine[] {
  const d = new Date(t);
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  const stamp = (ms: number) =>
    `${p(d.getUTCDate())} ${months[d.getUTCMonth()] ?? ''} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.${p(ms, 3)}`;
  return [
    out(t, `1:C ${stamp(112)} * oO0OoO0OoO0Oo Redis is starting oO0OoO0OoO0Oo`),
    out(
      t,
      `1:C ${stamp(112)} * Redis version=7.2.11, bits=64, commit=00000000, modified=0, pid=1, just started`,
    ),
    out(
      t,
      `1:C ${stamp(112)} # Warning: no config file specified, using the default config. In order to specify a config file use redis-server /path/to/redis.conf`,
    ),
    out(t + 1, `1:M ${stamp(113)} * monotonic clock: POSIX clock_gettime`),
    out(t + 1, `1:M ${stamp(113)} * Running mode=standalone, port=6379.`),
    out(t + 2, `1:M ${stamp(114)} * Server initialized`),
    out(t + 2, `1:M ${stamp(114)} * Ready to accept connections tcp`),
  ];
}

export function mysqlStartLogs(t: number): LogLine[] {
  const day = new Date(t).toISOString().slice(0, 10);
  const time = new Date(t).toISOString().slice(11, 19);
  const iso = (ms: number, us: string) => `${new Date(t + ms).toISOString().slice(0, 19)}.${us}Z`;
  return [
    out(
      t,
      `${day} ${time}+00:00 [Note] [Entrypoint]: Entrypoint script for MySQL Server 8.0.46-1.el9 started.`,
    ),
    out(t, `${day} ${time}+00:00 [Note] [Entrypoint]: Switching to dedicated user 'mysql'`),
    out(
      t + 40,
      `${day} ${time}+00:00 [Note] [Entrypoint]: Entrypoint script for MySQL Server 8.0.46-1.el9 started.`,
    ),
    out(t + 60, "'/var/lib/mysql/mysql.sock' -> '/var/run/mysqld/mysqld.sock'"),
    err(
      t + 900,
      `${iso(900, '211520')} 0 [System] [MY-010116] [Server] /usr/sbin/mysqld (mysqld 8.0.46) starting as process 1`,
    ),
    err(
      t + 910,
      `${iso(910, '220711')} 1 [System] [MY-013576] [InnoDB] InnoDB initialization has started.`,
    ),
    err(
      t + 1300,
      `${iso(1300, '611054')} 1 [System] [MY-013577] [InnoDB] InnoDB initialization has ended.`,
    ),
    err(
      t + 1560,
      `${iso(1560, '873331')} 0 [Warning] [MY-010068] [Server] CA certificate ca.pem is self signed.`,
    ),
    err(
      t + 1560,
      `${iso(1560, '873372')} 0 [System] [MY-013602] [Server] Channel mysql_main configured to support TLS. Encrypted connections are now supported for this channel.`,
    ),
    err(
      t + 1580,
      `${iso(1580, '893180')} 0 [System] [MY-011323] [Server] X Plugin ready for connections. Bind-address: '::' port: 33060, socket: /var/run/mysqld/mysqlx.sock`,
    ),
    err(
      t + 1580,
      `${iso(1580, '893301')} 0 [System] [MY-010931] [Server] /usr/sbin/mysqld: ready for connections. Version: '8.0.46'  socket: '/var/run/mysqld/mysqld.sock'  port: 3306  MySQL Community Server - GPL.`,
    ),
  ];
}

/** The API's start-up begins 480 ms after the process starts; it listens 782 ms after. */
export const API_LOGS_AFTER = 480;
export const API_READY_AFTER = 782;

/** The worker's start-up, from its process start. */
export function workerStartLogs(start: number): LogLine[] {
  return [
    out(start + 512, nestLine(start + 512, 'NestFactory', 'Starting Nest application...')),
    out(start + 760, nestLine(start + 760, 'QueueService', 'Connected to Redis at redis:6379')),
    out(start + 771, nestLine(start + 771, 'Worker', 'Worker started: queues emails, invoices')),
  ];
}

/** One run of the migrations job, from its process start; it exits with 0 at +2870 ms. */
export const MIGRATIONS_EXIT_AFTER = 2870;
export function migrationLogs(start: number): LogLine[] {
  return [
    out(start + 410, '[migrate] Connecting to db:3306...'),
    out(start + 2600, '[migrate] 14 migrations already applied'),
    out(start + 2620, '[migrate] No pending migrations'),
  ];
}

/** The job retries a database that does not answer yet every 2 s, up to 30 times (section 9). */
export const MIGRATIONS_RETRY_EVERY = 2_000;
export const MIGRATIONS_TRIES = 30;

// script gap: section 9 gives the retry line (`Waiting for database (n/30)`) but not its prefix;
// it goes with the job's own `[migrate]` lines.
export const waitingLine = (time: number, n: number): LogLine =>
  out(time, `[migrate] Waiting for database (${n}/${MIGRATIONS_TRIES})`);

/**
 * After the 30th try with no database (Act 7's challenge, D211: `db` does not resolve on the
 * network the job was started on), it gives up and exits 1. script gap: the script gives
 * `ERROR Database not reachable after 30 attempts` without a prefix; the job's own `[migrate]`.
 */
export const giveUpLine = (time: number): LogLine => ({
  time,
  stream: 'stderr',
  text: `[migrate] ERROR Database not reachable after ${MIGRATIONS_TRIES} attempts`,
});
