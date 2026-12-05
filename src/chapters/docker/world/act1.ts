/**
 * Initial state of Act 1: Lumen's prod-01 on Monday at 09:40, after Friday's deploy of 4f2a91c.
 * Source of truth: chapters/docker/script.md, section 0 ("Lumen's system" and "World details
 * for Act 1"). IDs and sizes are implementation data: deterministic and consistent.
 */
import {
  hexId,
  type Container,
  type DockerWorld,
  type Image,
  type LogLine,
  type RootFs,
} from '../../../simulators/docker';
import { historicTraffic, nestLine, workerLines } from '../apps/lumen';
import { envFile } from './files';

const at = (day: number, h: number, m: number, s = 0, ms = 0) =>
  Date.UTC(2025, 11, day, h, m, s, ms);
const nov = (day: number, h: number, m: number, s = 0, ms = 0) =>
  Date.UTC(2025, 10, day, h, m, s, ms);

/** Monday, 09:40. */
export const ACT1_START = at(8, 9, 40);
/** Friday 18:20: `docker compose up -d` with the 4f2a91c images. */
export const DEPLOY = at(5, 18, 20, 11, 402);
/** When redis and db were created (not touched by later deploys). */
const BASE_UP = nov(14, 17, 5, 3, 118);

const COMPOSE_VERSION = '2.29.7';
const PROJECT = 'lumen';
const NETWORK = 'lumen_default';

// --- Images ---

const NODE_PATH = 'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';

const BUSYBOX = [
  'sh',
  'ash',
  'ls',
  'cat',
  'grep',
  'head',
  'tail',
  'echo',
  'printenv',
  'env',
  'pwd',
  'hostname',
  'whoami',
  'id',
  'ps',
  'wget',
];

function apiRootfs(tag: string): RootFs {
  return {
    shell: 'busybox',
    binaries: [...BUSYBOX, 'node', 'npm', 'npx', 'curl'],
    files: {
      '/app/package.json': `{\n  "name": "lumen-api",\n  "version": "1.0.0",\n  "private": true,\n  "scripts": {\n    "start": "node dist/main.js",\n    "worker": "node dist/worker.js",\n    "migrate": "node dist/migrate.js"\n  },\n  "dependencies": {\n    "@nestjs/common": "10.4.15",\n    "@nestjs/core": "10.4.15",\n    "ioredis": "5.4.1",\n    "mysql2": "3.11.5"\n  }\n}\n`,
      '/app/dist/main.js': `"use strict";\n// build ${tag}\nObject.defineProperty(exports, "__esModule", { value: true });\nconst core_1 = require("@nestjs/core");\nconst app_module_1 = require("./app.module");\n`,
      '/app/dist/worker.js': `"use strict";\n// build ${tag}\nconst worker_module_1 = require("./worker.module");\n`,
      '/app/dist/migrate.js': `"use strict";\n// build ${tag}\nconst migrations_1 = require("./migrations");\n`,
      '/app/dist/app.module.js': `"use strict";\n// build ${tag}\n`,
      '/etc/os-release':
        'NAME="Alpine Linux"\nID=alpine\nVERSION_ID=3.20.3\nPRETTY_NAME="Alpine Linux v3.20"\nHOME_URL="https://alpinelinux.org/"\nBUG_REPORT_URL="https://gitlab.alpinelinux.org/alpine/aports/-/issues"\n',
    },
    dirs: [
      '/app/node_modules/@nestjs',
      '/app/node_modules/ioredis',
      '/app/node_modules/mysql2',
      '/tmp',
      '/home/node',
      '/root',
    ],
    meta: {
      '/app': { owner: 'node', group: 'node' },
      '/app/package.json': { owner: 'node', group: 'node' },
      '/app/dist': { owner: 'node', group: 'node' },
      '/home/node': { owner: 'node', group: 'node' },
      '/root': { mode: '700' },
      '/tmp': { mode: '1777' },
    },
  };
}

const NGINX_CONF = `server {
    listen       80;
    server_name  _;
    root   /usr/share/nginx/html;

    location / {
        try_files $uri /index.html;
    }

    location /api/ {
        proxy_pass http://api:3000/;
    }
}
`;

function webRootfs(): RootFs {
  return {
    shell: 'busybox',
    binaries: [...BUSYBOX, 'nginx', 'curl'],
    files: {
      '/etc/nginx/conf.d/default.conf': NGINX_CONF,
      '/usr/share/nginx/html/index.html':
        '<!doctype html>\n<html lang="es">\n<head><meta charset="utf-8"><title>Lumen — Iluminá tu casa</title><script type="module" src="/assets/index-4f2a91c.js"></script></head>\n<body><div id="app"></div></body>\n</html>\n',
      '/usr/share/nginx/html/assets/index-4f2a91c.js':
        '(function(){"use strict";/* Lumen store */})();\n',
      '/etc/os-release':
        'NAME="Alpine Linux"\nID=alpine\nVERSION_ID=3.20.3\nPRETTY_NAME="Alpine Linux v3.20"\n',
    },
    dirs: ['/var/log/nginx', '/tmp', '/root'],
    meta: { '/root': { mode: '700' }, '/tmp': { mode: '1777' } },
  };
}

function image(
  tags: string[],
  created: number,
  size: number,
  config: Partial<Image['config']>,
  rootfs: RootFs,
): Image {
  return {
    id: hexId(`image/${tags.join(',')}/${created}`),
    tags,
    created,
    size,
    architecture: 'amd64',
    os: 'linux',
    config: {
      env: [NODE_PATH],
      cmd: [],
      entrypoint: [],
      workingDir: '',
      user: '',
      exposedPorts: [],
      labels: {},
      ...config,
    },
    rootfs,
  };
}

const NODE_ENV = [NODE_PATH, 'NODE_VERSION=20.18.1', 'YARN_VERSION=1.22.22', 'NODE_ENV=production'];

const apiImage = (tags: string[], created: number, size: number, tag: string) =>
  image(
    tags,
    created,
    size,
    {
      env: NODE_ENV,
      cmd: ['node', 'dist/main.js'],
      entrypoint: ['docker-entrypoint.sh'],
      workingDir: '/app',
      user: 'node',
      exposedPorts: ['3000/tcp'],
    },
    apiRootfs(tag),
  );

const webImage = (tags: string[], created: number, size: number) =>
  image(
    tags,
    created,
    size,
    {
      env: [NODE_PATH, 'NGINX_VERSION=1.27.3', 'PKG_RELEASE=1'],
      cmd: ['nginx', '-g', 'daemon off;'],
      entrypoint: ['/docker-entrypoint.sh'],
      exposedPorts: ['80/tcp'],
      labels: { maintainer: 'NGINX Docker Maintainers <docker-maint@nginx.com>' },
    },
    webRootfs(),
  );

const IMAGES: Image[] = [
  apiImage(['lumen-api:4f2a91c', 'lumen-api:latest'], at(5, 17, 54, 38), 238_412_331, '4f2a91c'),
  apiImage(['lumen-api:9c1d2e0'], nov(21, 16, 31, 2), 236_907_118, '9c1d2e0'),
  webImage(['lumen-web:4f2a91c', 'lumen-web:latest'], at(5, 17, 56, 12), 52_318_664),
  webImage(['lumen-web:9c1d2e0'], nov(21, 16, 33, 40), 52_207_190),
  // Patch versions as of the world's date (December 2025). The reference stack, captured later,
  // runs newer patches (7.2.17, 8.0.46) with the same output formats.
  image(
    ['redis:7.2'],
    Date.UTC(2025, 9, 3, 19, 42, 10),
    116_871_090,
    {
      env: [
        'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
        'GOSU_VERSION=1.17',
        'REDIS_VERSION=7.2.11',
      ],
      cmd: ['redis-server'],
      entrypoint: ['docker-entrypoint.sh'],
      workingDir: '/data',
      exposedPorts: ['6379/tcp'],
    },
    {
      shell: 'dash',
      binaries: [
        'sh',
        'bash',
        'dash',
        'ls',
        'cat',
        'grep',
        'head',
        'tail',
        'echo',
        'printenv',
        'env',
        'pwd',
        'hostname',
        'whoami',
        'id',
        'redis-cli',
        'redis-server',
      ],
      files: {
        '/etc/os-release':
          'PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\nNAME="Debian GNU/Linux"\nVERSION_ID="12"\nID=debian\n',
      },
      dirs: ['/data', '/tmp', '/root'],
      meta: {
        '/data': { owner: 'redis', group: 'redis' },
        '/root': { mode: '700' },
        '/tmp': { mode: '1777' },
      },
    },
  ),
  image(
    ['mysql:8.0'],
    Date.UTC(2025, 9, 21, 22, 4, 51),
    772_301_224,
    {
      env: [
        'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
        'GOSU_VERSION=1.17',
        'MYSQL_MAJOR=8.0',
        'MYSQL_VERSION=8.0.44-1.el9',
        'MYSQL_SHELL_VERSION=8.0.44-1.el9',
      ],
      cmd: ['mysqld'],
      entrypoint: ['docker-entrypoint.sh'],
      exposedPorts: ['3306/tcp', '33060/tcp'],
    },
    {
      shell: 'bash',
      binaries: [
        'sh',
        'bash',
        'ls',
        'cat',
        'grep',
        'head',
        'tail',
        'echo',
        'printenv',
        'env',
        'pwd',
        'hostname',
        'whoami',
        'id',
        'mysql',
        'mysqld',
        'mysqldump',
      ],
      files: {
        '/etc/os-release':
          'NAME="Oracle Linux Server"\nVERSION="9.6"\nID="ol"\nVERSION_ID="9.6"\nPRETTY_NAME="Oracle Linux Server 9.6"\n',
      },
      dirs: ['/var/lib/mysql', '/tmp', '/root'],
      meta: {
        '/var/lib/mysql': { owner: 'mysql', group: 'mysql' },
        '/root': { mode: '550' },
        '/tmp': { mode: '1777' },
      },
    },
  ),
];

const imageId = (ref: string) => IMAGES.find((i) => i.tags.includes(ref))?.id ?? '';

// --- Containers ---

/** `${VAR}` from .env, as Compose interpolates it. */
const ENV = Object.fromEntries(
  envFile
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);

interface ServiceDef {
  service: string;
  image: string;
  created: number;
  started: number;
  /** Compose environment (sorted, as Compose passes it), before the image's own env. */
  env: Record<string, string>;
  cmd?: string[];
  restart: 'no' | 'unless-stopped';
  ports?: { host: number; container: number }[];
  memoryLimit?: number;
  healthcheck?: boolean;
  mounts?: Container['config']['mounts'];
  dependsOn?: string[];
  ip: string;
  pid: number;
  behavior?: string;
  exited?: { at: number; code: number };
  logs: LogLine[];
}

function container(def: ServiceDef): Container {
  const img = IMAGES.find((i) => i.tags.includes(def.image));
  if (!img) throw new Error(`Unknown image ${def.image}`);
  const name = `lumen-${def.service}`;
  const id = hexId(`container/${name}/${def.created}`);
  const composeEnv = Object.entries(def.env)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`);
  const imageEnv = img.config.env.filter(
    (pair) => !Object.hasOwn(def.env, pair.split('=')[0] ?? ''),
  );
  return {
    id,
    name,
    image: def.image,
    imageId: img.id,
    created: def.created,
    ...(def.behavior ? { behavior: def.behavior } : {}),
    ipAddress: def.ip,
    config: {
      env: [...composeEnv, ...imageEnv],
      cmd: def.cmd ?? img.config.cmd,
      entrypoint: img.config.entrypoint,
      workingDir: img.config.workingDir,
      user: img.config.user,
      labels: {
        ...img.config.labels,
        'com.docker.compose.config-hash': hexId(`config-hash/${def.service}/${def.image}`),
        'com.docker.compose.container-number': '1',
        'com.docker.compose.depends_on': (def.dependsOn ?? [])
          .map((d) => `${d}:service_started:false`)
          .join(','),
        'com.docker.compose.image': `sha256:${img.id}`,
        'com.docker.compose.oneoff': 'False',
        'com.docker.compose.project': PROJECT,
        'com.docker.compose.project.config_files': '/srv/lumen/compose.yaml',
        'com.docker.compose.project.working_dir': '/srv/lumen',
        'com.docker.compose.service': def.service,
        'com.docker.compose.version': COMPOSE_VERSION,
      },
      exposedPorts: img.config.exposedPorts,
      ports: (def.ports ?? []).map((p) => ({
        hostIp: '0.0.0.0',
        hostPort: p.host,
        containerPort: p.container,
        protocol: 'tcp' as const,
      })),
      mounts: def.mounts ?? [],
      restartPolicy: { name: def.restart, maximumRetryCount: 0 },
      memoryLimit: def.memoryLimit ?? 0,
      ...(def.healthcheck
        ? {
            healthcheck: {
              test: ['CMD', 'curl', '-f', 'http://localhost:3000/health'],
              interval: 30e9,
              timeout: 5e9,
              retries: 3,
            },
          }
        : {}),
      networks: [{ name: NETWORK, aliases: [name, def.service] }],
    },
    state: def.exited
      ? {
          status: 'exited',
          exitCode: def.exited.code,
          oomKilled: false,
          pid: 0,
          startedAt: def.started,
          finishedAt: def.exited.at,
          restartCount: 0,
        }
      : {
          status: 'running',
          exitCode: 0,
          oomKilled: false,
          pid: def.pid,
          startedAt: def.started,
          finishedAt: 0,
          restartCount: 0,
          ...(def.healthcheck ? { health: 'healthy' as const } : {}),
        },
    logs: def.logs.sort((a, b) => a.time - b.time),
  };
}

const out = (time: number, text: string): LogLine => ({ time, stream: 'stdout', text });
const err = (time: number, text: string): LogLine => ({ time, stream: 'stderr', text });

function apiStartLogs(t: number): LogLine[] {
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

function nginxStartLogs(t: number): LogLine[] {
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

function redisStartLogs(t: number): LogLine[] {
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

function mysqlStartLogs(t: number): LogLine[] {
  const day = new Date(t).toISOString().slice(0, 10);
  const time = new Date(t).toISOString().slice(11, 19);
  const iso = (ms: number, us: string) => `${new Date(t + ms).toISOString().slice(0, 19)}.${us}Z`;
  return [
    out(
      t,
      `${day} ${time}+00:00 [Note] [Entrypoint]: Entrypoint script for MySQL Server 8.0.44-1.el9 started.`,
    ),
    out(t, `${day} ${time}+00:00 [Note] [Entrypoint]: Switching to dedicated user 'mysql'`),
    out(
      t + 40,
      `${day} ${time}+00:00 [Note] [Entrypoint]: Entrypoint script for MySQL Server 8.0.44-1.el9 started.`,
    ),
    out(t + 60, "'/var/lib/mysql/mysql.sock' -> '/var/run/mysqld/mysqld.sock'"),
    err(
      t + 900,
      `${iso(900, '211520')} 0 [System] [MY-010116] [Server] /usr/sbin/mysqld (mysqld 8.0.44) starting as process 1`,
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
      `${iso(1580, '893301')} 0 [System] [MY-010931] [Server] /usr/sbin/mysqld: ready for connections. Version: '8.0.44'  socket: '/var/run/mysqld/mysqld.sock'  port: 3306  MySQL Community Server - GPL.`,
    ),
  ];
}

const API_ENV = {
  DB_HOST: 'db',
  DB_USER: 'lumen',
  DB_PASSWORD: ENV.DB_PASSWORD ?? '',
  REDIS_HOST: 'redis',
};

export function act1World(): DockerWorld {
  const migStart = DEPLOY + 820;
  const apiStart = DEPLOY + 1340;
  const workerStart = DEPLOY + 1360;
  const webStart = DEPLOY + 2010;
  const traffic = historicTraffic(webStart + 1000, ACT1_START);

  const containers: Container[] = [
    container({
      service: 'db',
      image: 'mysql:8.0',
      created: BASE_UP - 400,
      started: BASE_UP,
      env: {
        MYSQL_DATABASE: 'lumen',
        MYSQL_PASSWORD: ENV.DB_PASSWORD ?? '',
        MYSQL_ROOT_PASSWORD: ENV.DB_ROOT_PASSWORD ?? '',
        MYSQL_USER: 'lumen',
      },
      restart: 'unless-stopped',
      mounts: [
        { type: 'volume', name: 'lumen_dbdata', destination: '/var/lib/mysql', readOnly: false },
      ],
      ip: '172.18.0.2',
      pid: 2214,
      logs: mysqlStartLogs(BASE_UP),
    }),
    container({
      service: 'redis',
      image: 'redis:7.2',
      created: BASE_UP - 380,
      started: BASE_UP + 20,
      env: {},
      restart: 'unless-stopped',
      ip: '172.18.0.3',
      pid: 2236,
      logs: redisStartLogs(BASE_UP + 20),
    }),
    container({
      service: 'migrations',
      image: 'lumen-api:4f2a91c',
      created: DEPLOY,
      started: migStart,
      env: { DB_HOST: 'db', DB_PASSWORD: ENV.DB_PASSWORD ?? '', DB_USER: 'lumen' },
      cmd: ['node', 'dist/migrate.js'],
      restart: 'no',
      dependsOn: ['db'],
      ip: '172.18.0.4',
      pid: 0,
      exited: { at: migStart + 2870, code: 0 },
      logs: [
        out(migStart + 410, '[migrate] Connecting to db:3306...'),
        out(migStart + 2600, '[migrate] 14 migrations already applied'),
        out(migStart + 2620, '[migrate] No pending migrations'),
      ],
    }),
    container({
      service: 'api',
      image: 'lumen-api:4f2a91c',
      created: DEPLOY + 150,
      started: apiStart,
      env: { ...API_ENV, PAYMENT_API_KEY: ENV.PAYMENT_API_KEY ?? '' },
      restart: 'unless-stopped',
      healthcheck: true,
      dependsOn: ['db', 'redis'],
      ip: '172.18.0.5',
      pid: 2911,
      behavior: 'api',
      logs: [...apiStartLogs(apiStart + 480), ...traffic.api.map((l) => out(l.time, l.text))],
    }),
    container({
      service: 'worker',
      image: 'lumen-api:4f2a91c',
      created: DEPLOY + 160,
      started: workerStart,
      env: { ...API_ENV, SMTP_HOST: 'smtp.lumen.example', SMTP_PASSWORD: ENV.SMTP_PASSWORD ?? '' },
      cmd: ['node', 'dist/worker.js'],
      restart: 'unless-stopped',
      memoryLimit: 256 * 1024 * 1024,
      dependsOn: ['redis'],
      ip: '172.18.0.6',
      pid: 2925,
      behavior: 'worker',
      logs: [
        out(
          workerStart + 512,
          nestLine(workerStart + 512, 'NestFactory', 'Starting Nest application...'),
        ),
        out(
          workerStart + 760,
          nestLine(workerStart + 760, 'QueueService', 'Connected to Redis at redis:6379'),
        ),
        out(
          workerStart + 771,
          nestLine(workerStart + 771, 'Worker', 'Worker started: queues emails, invoices'),
        ),
        ...workerLines(workerStart + 1000, ACT1_START).map((l) => out(l.time, l.text)),
      ],
    }),
    container({
      service: 'web',
      image: 'lumen-web:4f2a91c',
      created: DEPLOY + 170,
      started: webStart,
      env: {},
      restart: 'unless-stopped',
      ports: [{ host: 80, container: 80 }],
      dependsOn: ['api'],
      ip: '172.18.0.7',
      pid: 2988,
      behavior: 'web',
      logs: [...nginxStartLogs(webStart), ...traffic.web.map((l) => out(l.time, l.text))],
    }),
  ];

  return {
    now: ACT1_START,
    images: IMAGES,
    containers,
    networks: [
      {
        id: hexId('network/lumen_default'),
        name: NETWORK,
        driver: 'bridge',
        created: BASE_UP - 600,
        subnet: '172.18.0.0/16',
        gateway: '172.18.0.1',
        labels: {
          'com.docker.compose.network': 'default',
          'com.docker.compose.project': PROJECT,
          'com.docker.compose.version': COMPOSE_VERSION,
        },
      },
    ],
    volumes: [
      {
        name: 'lumen_dbdata',
        driver: 'local',
        created: BASE_UP - 500,
        labels: {
          'com.docker.compose.project': PROJECT,
          'com.docker.compose.version': COMPOSE_VERSION,
          'com.docker.compose.volume': 'dbdata',
        },
      },
    ],
  };
}

export { imageId };
