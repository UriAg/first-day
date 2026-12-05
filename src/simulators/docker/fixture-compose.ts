/**
 * A Compose project with the shape of the reference stack (reference/compose.yaml): web, api,
 * worker, migrations, redis and db, in `/srv/lumen`. Independent of the chapter's world, so the
 * tests pin down Docker's and Compose's rules, compared with reference/outputs.
 */
import { createFS, createShell, type ShellState } from '../shell';
import { advanceWorld } from './clock';
import { hexId } from './format';
import { createMachine, run, type Machine } from './machine';
import type { AppBehavior, AppContext, Behaviors, DockerWorld, Image, RootFs } from './types';

export const T0 = Date.UTC(2025, 11, 9, 9, 20);

export const COMPOSE_YAML = `services:
  web:
    image: lumen-web:4f2a91c
    container_name: lumen-web
    ports:
      - "80:80"
    depends_on:
      - api
    restart: unless-stopped

  api:
    image: lumen-api:4f2a91c
    container_name: lumen-api
    environment:
      DB_PASSWORD: \${DB_PASSWORD}
      PAYMENT_API_KEY: \${PAYMENT_API_KEY}
    depends_on:
      - db
      - redis
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 30s
      timeout: 5s
      retries: 3

  worker:
    image: lumen-api:4f2a91c
    container_name: lumen-worker
    command: ["node", "dist/worker.js"]
    environment:
      DB_PASSWORD: \${DB_PASSWORD}
      SMTP_PASSWORD: \${SMTP_PASSWORD}
    depends_on:
      - redis
    restart: unless-stopped

  migrations:
    image: lumen-api:4f2a91c
    container_name: lumen-migrations
    command: ["node", "dist/migrate.js"]
    environment:
      DB_PASSWORD: \${DB_PASSWORD}
    depends_on:
      - db
    restart: "no"

  redis:
    image: redis:7.2
    container_name: lumen-redis
    restart: unless-stopped

  db:
    image: mysql:8.0
    container_name: lumen-db
    environment:
      MYSQL_PASSWORD: \${DB_PASSWORD}
    volumes:
      - dbdata:/var/lib/mysql
    restart: unless-stopped

volumes:
  dbdata:
`;

export const dotenv = (paymentKey: string, smtp = 'demo-smtp-1') =>
  `DB_PASSWORD=demo-db\nPAYMENT_API_KEY=${paymentKey}\nSMTP_PASSWORD=${smtp}\n`;

const rootfs = (binaries: string[]): RootFs => ({ shell: 'busybox', files: {}, binaries });
const BASE = ['sh', 'ls', 'cat', 'echo', 'printenv', 'env', 'grep'];

const image = (tags: string[], cmd: string[], apps: Image['apps'], exposed: string[]): Image => ({
  id: hexId(`image/${tags[0] ?? ''}`),
  tags,
  created: T0 - 86_400_000 * 4,
  size: 100_000_000,
  architecture: 'amd64',
  os: 'linux',
  config: {
    env: ['PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'],
    cmd,
    entrypoint: ['docker-entrypoint.sh'],
    workingDir: '/app',
    user: '',
    exposedPorts: exposed,
    labels: {},
  },
  rootfs: rootfs([...BASE, 'node', 'curl']),
  ...(apps ? { apps } : {}),
});

export const nginxImage: Image = {
  ...image(
    ['nginx:1.27-alpine'],
    ['nginx', '-g', 'daemon off;'],
    [{ behavior: 'web' }],
    ['80/tcp'],
  ),
  config: {
    env: ['PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'],
    cmd: ['nginx', '-g', 'daemon off;'],
    entrypoint: ['/docker-entrypoint.sh'],
    workingDir: '',
    user: '',
    exposedPorts: ['80/tcp'],
    labels: {},
  },
  layers: ['f18232174bc9', '61ca4f733c80', 'b464cfdf2a63'],
};

export function emptyWorld(): DockerWorld {
  return {
    now: T0,
    images: [
      image(
        ['lumen-api:4f2a91c'],
        ['node', 'dist/main.js'],
        [
          { cmd: ['node', 'dist/main.js'], behavior: 'api' },
          { cmd: ['node', 'dist/worker.js'], behavior: 'worker' },
          { cmd: ['node', 'dist/migrate.js'], behavior: 'migrations' },
        ],
        ['3000/tcp'],
      ),
      image(
        ['lumen-web:4f2a91c'],
        ['nginx', '-g', 'daemon off;'],
        [{ behavior: 'web' }],
        ['80/tcp'],
      ),
      image(['redis:7.2'], ['redis-server'], [{ behavior: 'redis' }], ['6379/tcp']),
      image(['mysql:8.0'], ['mysqld'], [{ behavior: 'db' }], ['3306/tcp']),
    ],
    containers: [],
    networks: [
      {
        id: hexId('network/lumen_default'),
        name: 'lumen_default',
        driver: 'bridge',
        created: T0 - 86_400_000 * 30,
        subnet: '172.18.0.0/16',
        gateway: '172.18.0.1',
        labels: { 'com.docker.compose.network': 'default', 'com.docker.compose.project': 'lumen' },
      },
    ],
    volumes: [
      {
        name: 'lumen_dbdata',
        driver: 'local',
        created: T0 - 86_400_000 * 30,
        labels: { 'com.docker.compose.project': 'lumen', 'com.docker.compose.volume': 'dbdata' },
      },
    ],
    registry: [nginxImage],
  };
}

const started =
  (text: string) =>
  (ctx: AppContext): undefined => {
    ctx.log(text);
    return undefined;
  };

const api: AppBehavior = {
  listens: [3000],
  stop: { after: 400, exitCode: 0 },
  onStart(ctx) {
    ctx.log('Starting Nest application...', 'stdout', ctx.world.now + 480);
    ctx.log('Listening on port 3000', 'stdout', ctx.world.now + 782);
    return { readyAfter: 782 };
  },
  onHttp(ctx, req) {
    if (req.path === '/health') return { status: 200, body: '{"status":"ok"}' };
    if (req.method === 'POST' && req.path === '/checkout') {
      const key = ctx.container.config.env.find((e) => e.startsWith('PAYMENT_API_KEY='));
      if (!key || key === 'PAYMENT_API_KEY=') {
        ctx.log('ERROR [CheckoutService] PAYMENT_API_KEY is not set', 'stderr');
        ctx.log('POST /checkout 500');
        return { status: 500, body: '{"statusCode":500,"message":"Internal server error"}' };
      }
      ctx.log('POST /checkout 201');
      return { status: 201, body: '{"order":1,"status":"paid"}' };
    }
    ctx.log(`${req.method} ${req.path} 404`);
    return { status: 404, body: '{}' };
  },
};

const web: AppBehavior = {
  listens: [80],
  onStart: started('nginx ready'),
  onHttp(ctx, req) {
    if (!req.path.startsWith('/api/')) return { status: 200, body: 'store' };
    const response = ctx.request('api', 3000, { method: req.method, path: req.path.slice(4) });
    const status = response?.status ?? 502;
    ctx.log(`"${req.method} ${req.path} HTTP/1.1" ${status}`);
    return response ?? { status: 502, body: '502 Bad Gateway' };
  },
};

export const composeBehaviors: Behaviors = {
  api,
  web,
  worker: { onStart: started('Worker started') },
  migrations: {
    onStart(ctx) {
      ctx.log('[migrate] Connecting to db:3306...', 'stdout', ctx.world.now + 410);
      ctx.log('[migrate] No pending migrations', 'stdout', ctx.world.now + 2620);
      return { exit: { after: 2870, code: 0 } };
    },
  },
  redis: { onStart: started('Ready to accept connections tcp') },
  db: { onStart: started('ready for connections') },
};

export function composeHost(env = dotenv('demo-pay-old')): ShellState {
  const fs = createFS({ '/srv/lumen/compose.yaml': COMPOSE_YAML, '/srv/lumen/.env': env }, [
    '/tmp',
    '/home/dev',
  ]);
  return createShell({ user: 'dev', host: 'prod-01', home: '/home/dev', cwd: '/srv/lumen', fs });
}

/** Replaces `/srv/lumen/.env` (Lucía's edit). */
export function editEnv(machine: Machine, content: string): Machine {
  const host = composeHost(content);
  return { ...machine, host: { ...machine.host, fs: host.fs } };
}

/**
 * The project created with `docker compose up -d` by the simulator itself, an hour before T0, and
 * left running (migrations ran and exited).
 */
export function composeMachine(): Machine {
  const world = { ...emptyWorld(), now: T0 - 3_600_000 };
  const machine = createMachine(composeHost(), world, composeBehaviors);
  const up = run(machine, 'docker compose up -d', {}, { tty: false });
  if (up.exitCode !== 0) throw new Error(up.output.map((c) => c.text).join(''));
  let next = up.machine;
  // An hour later.
  next = { ...next, world: advanceWorld(next.world, next.behaviors, T0 - next.world.now) };
  return next;
}
