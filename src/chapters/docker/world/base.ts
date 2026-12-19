/**
 * What every act's snapshot of prod-01 shares: the images, the network, the volume, and how a
 * container of project `lumen` looks once Compose created it. Source of truth:
 * chapters/docker/script.md, section 0 ("Lumen's system", "World details for Act 1") and "World
 * details for Act 2". IDs and sizes are implementation data: deterministic and consistent.
 */
import {
  ANONYMOUS_LABEL,
  COMPOSE_VERSION,
  anonymousName,
  composeServices,
  hexId,
  networkConfigHash,
  parseDotenv,
  type Container,
  type Image,
  type LogLine,
  type Network,
  type RootFs,
  type Volume,
} from '../../../simulators/docker';
import { composeYaml } from './files';

export const at = (day: number, h: number, m: number, s = 0, ms = 0) =>
  Date.UTC(2025, 11, day, h, m, s, ms);
const nov = (day: number, h: number, m: number, s = 0, ms = 0) =>
  Date.UTC(2025, 10, day, h, m, s, ms);

/** Friday 18:20: `docker compose up -d` with the 4f2a91c images. */
export const DEPLOY = at(5, 18, 20, 11, 402);
/**
 * When redis and db were created (not touched by later deploys): Monday 17 November (script,
 * section 9: redis's anonymous volume is from that day), early enough that Monday 8 December's
 * 09:40 already shows `Up 3 weeks`.
 */
export const BASE_UP = nov(17, 8, 5, 3, 118);

/** The day Lumen first went up on prod-01: `lumen_dbdata` and MySQL's data directory (section 9). */
export const FIRST_UP = Date.UTC(2025, 2, 4, 14, 22, 9);

export const PROJECT = 'lumen';

/** The Compose version that created `lumen_default` in March (world data, script D219). */
export const NETWORK_CREATED_BY = '2.33.1';
export const PROJECT_DIR = '/srv/lumen';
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

/** Lumen's nginx re-resolves `api` with Docker's DNS (script: "nginx re-resolves `api`"). */
const NGINX_CONF = `server {
    listen       80;
    server_name  _;
    root   /usr/share/nginx/html;

    # DNS de Docker: vuelve a resolver "api" si se reemplaza el contenedor.
    resolver 127.0.0.11 valid=10s;

    location / {
        try_files $uri /index.html;
    }

    location /api/ {
        set $api_upstream http://api:3000;
        rewrite ^/api/(.*)$ /$1 break;
        proxy_pass $api_upstream;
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
  apps: NonNullable<Image['apps']>,
): Image {
  return {
    apps,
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
    // One image, three programs: what a container runs decides which app comes alive.
    [
      { cmd: ['node', 'dist/main.js'], behavior: 'api' },
      { cmd: ['node', 'dist/worker.js'], behavior: 'worker' },
      { cmd: ['node', 'dist/migrate.js'], behavior: 'migrations' },
    ],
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
    [{ behavior: 'web' }],
  );

export const IMAGES: Image[] = [
  apiImage(['lumen-api:4f2a91c', 'lumen-api:latest'], at(5, 17, 54, 38), 238_412_331, '4f2a91c'),
  apiImage(['lumen-api:9c1d2e0'], nov(21, 16, 31, 2), 236_907_118, '9c1d2e0'),
  webImage(['lumen-web:4f2a91c', 'lumen-web:latest'], at(5, 17, 56, 12), 52_318_664),
  webImage(['lumen-web:9c1d2e0'], nov(21, 16, 33, 40), 52_207_190),
  // Redis: the patch version as of the world's date (December 2025); the reference stack, captured
  // later, runs 7.2.17 with the same output formats. MySQL: 8.0.46, the version Act 6's captures
  // and the script's outputs show (section 9).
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
      // D134: the image declares it; Lumen's compose.yaml mounts nothing there.
      volumes: ['/data'],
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
    // Only its own command starts the server: `docker run --rm redis:7.2 ls /data` runs `ls`
    // (playtest 2026-12-19: any command started redis).
    [{ cmd: ['redis-server'], behavior: 'redis' }],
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
        'MYSQL_VERSION=8.0.46-1.el9',
        'MYSQL_SHELL_VERSION=8.0.46-1.el9',
      ],
      cmd: ['mysqld'],
      entrypoint: ['docker-entrypoint.sh'],
      exposedPorts: ['3306/tcp', '33060/tcp'],
      volumes: ['/var/lib/mysql'],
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
        'rm',
        'wc',
        'mysql',
        'mysqld',
        'mysqldump',
      ],
      files: {
        '/etc/os-release':
          'NAME="Oracle Linux Server"\nVERSION="9.6"\nID="ol"\nVERSION_ID="9.6"\nPRETTY_NAME="Oracle Linux Server 9.6"\n',
      },
      dirs: ['/var/lib/mysql', '/docker-entrypoint-initdb.d', '/tmp', '/root'],
      meta: {
        '/var/lib/mysql': { owner: 'mysql', group: 'mysql' },
        '/root': { mode: '550' },
        '/tmp': { mode: '1777' },
      },
    },
    [{ behavior: 'db' }],
  ),
];

export const imageId = (ref: string) => IMAGES.find((i) => i.tags.includes(ref))?.id ?? '';

// --- Containers ---

/** The variables of a `.env` file, as Compose reads them. */
export const envVars = (content: string): Record<string, string> => parseDotenv(content);

/** The behavior an image gives a container that runs `cmd` (see `Image.apps`). */
function behaviorOf(img: Image, cmd: string[]): string | undefined {
  return img.apps?.find(
    (a) =>
      a.cmd === undefined || (a.cmd.length === cmd.length && a.cmd.every((w, i) => w === cmd[i])),
  )?.behavior;
}

export interface ServiceDef {
  service: string;
  /** The `.env` the container was created with: its environment and its config hash. */
  env: string;
  created: number;
  started: number;
  /** Address while it runs; `''` once it exited. */
  ip: string;
  pid: number;
  exited?: { at: number; code: number };
  /** Its health, if it has a healthcheck and is running. */
  health?: 'healthy' | 'starting';
  logs: LogLine[];
}

/**
 * A container exactly as Compose creates it from `compose.yaml` with that `.env` (same
 * environment, labels and `com.docker.compose.config-hash` as `docker compose up` computes), so
 * `up -d` recreates only what changed since.
 */
export function composeContainer(def: ServiceDef): Container {
  const { services } = composeServices(PROJECT, composeYaml, envVars(def.env), PROJECT_DIR);
  const service = services.find((s) => s.name === def.service);
  if (!service) throw new Error(`Unknown service ${def.service}`);
  const { config } = service;
  const ref = String(config.image);
  const img = IMAGES.find((i) => i.tags.includes(ref));
  if (!img) throw new Error(`Unknown image ${ref}`);
  const name = service.containerName;
  const environment = Object.entries((config.environment ?? {}) as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => [k, String(v)] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const keys = new Set(environment.map(([k]) => k));
  const imageEnv = img.config.env.filter((pair) => !keys.has(pair.split('=')[0] ?? ''));
  const cmd = Array.isArray(config.command) ? config.command.map(String) : img.config.cmd;
  const behavior = behaviorOf(img, cmd);
  const ports = (Array.isArray(config.ports) ? config.ports : []).map((p) => {
    const port = p as Record<string, unknown>;
    return {
      hostIp: '0.0.0.0',
      hostPort: Number(port.published),
      containerPort: Number(port.target),
      protocol: 'tcp' as const,
    };
  });
  const mounts: Container['config']['mounts'] = (
    Array.isArray(config.volumes) ? config.volumes : []
  ).map((v) => {
    const volume = v as Record<string, unknown>;
    return {
      type: 'volume' as const,
      name: `${PROJECT}_${String(volume.source)}`,
      destination: String(volume.target),
      readOnly: false,
      mode: 'rw',
    };
  });
  // The image's `VOLUME`s nothing mounts get an anonymous volume (redis's `/data`, D134).
  const id = hexId(`container/${name}/${def.created}`);
  for (const path of img.config.volumes ?? []) {
    if (mounts.some((m) => m.destination === path)) continue;
    mounts.push({
      type: 'volume',
      name: anonymousName(id, path),
      destination: path,
      readOnly: false,
      mode: '',
    });
  }
  const restart = String(config.restart ?? 'no') as Container['config']['restartPolicy']['name'];
  const healthcheck = config.healthcheck !== undefined;
  const memory = typeof config.mem_limit === 'string' ? Number(config.mem_limit) || 0 : 0;
  return {
    id,
    name,
    image: ref,
    imageId: img.id,
    created: def.created,
    ...(behavior ? { behavior } : {}),
    ipAddress: def.ip,
    config: {
      env: [...environment.map(([k, v]) => `${k}=${v}`), ...imageEnv],
      cmd,
      entrypoint: img.config.entrypoint,
      workingDir: img.config.workingDir,
      user: img.config.user,
      labels: {
        ...img.config.labels,
        'com.docker.compose.config-hash': service.hash,
        'com.docker.compose.container-number': '1',
        'com.docker.compose.depends_on': service.dependsOn
          .map((d) => `${d}:service_started:false`)
          .join(','),
        'com.docker.compose.image': `sha256:${img.id}`,
        'com.docker.compose.oneoff': 'False',
        'com.docker.compose.project': PROJECT,
        'com.docker.compose.project.config_files': `${PROJECT_DIR}/compose.yaml`,
        'com.docker.compose.project.working_dir': PROJECT_DIR,
        'com.docker.compose.service': def.service,
        'com.docker.compose.version': COMPOSE_VERSION,
      },
      exposedPorts: img.config.exposedPorts,
      ports,
      mounts,
      restartPolicy: { name: restart, maximumRetryCount: 0 },
      memoryLimit: memory,
      ...(healthcheck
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
          ...(healthcheck ? { health: def.health ?? ('healthy' as const) } : {}),
        },
    logs: [...def.logs].sort((a, b) => a.time - b.time),
  };
}

export const lumenNetwork = (): Network => ({
  id: hexId('network/lumen_default'),
  name: NETWORK,
  driver: 'bridge',
  created: BASE_UP - 600,
  subnet: '172.18.0.0/16',
  gateway: '172.18.0.1',
  // Created in March by the Compose prod-01 had then (script, Act 7 snapshot, D219): its version
  // label stays, and the config hash is what M7.4's rename plan compares with the file.
  labels: {
    'com.docker.compose.config-hash': networkConfigHash(NETWORK),
    'com.docker.compose.network': 'default',
    'com.docker.compose.project': PROJECT,
    'com.docker.compose.version': NETWORK_CREATED_BY,
  },
});

export const lumenVolume = (): Volume => ({
  name: 'lumen_dbdata',
  driver: 'local',
  created: FIRST_UP,
  // Compose's four labels (C6-07), the hash as Compose computes it for this volume.
  labels: {
    'com.docker.compose.config-hash': hexId(`compose-volume/${PROJECT}/dbdata`),
    'com.docker.compose.project': PROJECT,
    'com.docker.compose.version': COMPOSE_VERSION,
    'com.docker.compose.volume': 'dbdata',
  },
});

/** The anonymous volumes the daemon created for a container (its image's `VOLUME`s). */
export const anonymousVolumes = (container: Container): Volume[] =>
  container.config.mounts
    .filter((m) => m.type === 'volume' && m.mode === '')
    .map((m) => ({
      name: m.name,
      driver: 'local',
      created: container.created,
      labels: { [ANONYMOUS_LABEL]: '' },
    }));
