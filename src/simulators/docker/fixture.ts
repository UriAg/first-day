/**
 * Small fictional world for the simulator tests: independent from any chapter, so the tests
 * pin down Docker's behavior and not a story's data.
 */
import { createFS, createShell, type ShellState } from '../shell';
import { hexId } from './format';
import { createMachine, type Machine } from './machine';
import type { Behaviors, Container, ContainerConfig, DockerWorld, Image, RootFs } from './types';

const T = (day: number, h: number, m = 0, s = 0) => Date.UTC(2025, 2, day, h, m, s);
export const NOW = T(10, 12);

const busybox: RootFs = {
  shell: 'busybox',
  files: { '/app/server.js': 'console.log("hola")\n', '/etc/hostname': 'demo\n' },
  dirs: ['/tmp'],
  binaries: ['sh', 'ls', 'cat', 'echo', 'printenv', 'env', 'grep', 'node', 'curl'],
};

const image = (
  name: string,
  tags: string[],
  created: number,
  size: number,
  rootfs: RootFs,
): Image => ({
  id: hexId(`image/${name}`),
  tags,
  created,
  size,
  architecture: 'amd64',
  os: 'linux',
  config: {
    env: ['PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'],
    cmd: ['node', 'server.js'],
    entrypoint: [],
    workingDir: '/app',
    user: '',
    exposedPorts: ['8080/tcp'],
    labels: {},
  },
  rootfs,
});

export const appImage = image(
  'app',
  ['demo-app:v2', 'demo-app:latest'],
  T(9, 18),
  158_400_000,
  busybox,
);
export const oldImage = image('app-old', ['demo-app:v1'], T(1, 10), 157_900_000, busybox);
export const dashImage = image('cache', ['cache:7'], T(1, 9), 117_000_000, {
  shell: 'dash',
  files: {},
  binaries: ['sh', 'ls', 'cat', 'echo', 'printenv'],
});

const config = (over: Partial<ContainerConfig>): ContainerConfig => ({
  env: ['PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', 'CACHE_HOST=cache'],
  cmd: ['node', 'server.js'],
  entrypoint: [],
  workingDir: '/app',
  user: 'node',
  labels: {
    'com.docker.compose.project': 'demo',
    'com.docker.compose.project.working_dir': '/srv/demo',
  },
  exposedPorts: ['8080/tcp'],
  ports: [],
  mounts: [],
  restartPolicy: { name: 'unless-stopped', maximumRetryCount: 0 },
  memoryLimit: 0,
  networks: [{ name: 'demo_default', aliases: ['app'] }],
  ...over,
});

const container = (name: string, img: Image, over: Partial<Container>): Container => ({
  id: hexId(`container/${name}`),
  name,
  image: img.tags[0] ?? img.id,
  imageId: img.id,
  created: T(9, 18, 5),
  config: config({}),
  state: {
    status: 'running',
    exitCode: 0,
    oomKilled: false,
    pid: 4242,
    startedAt: T(9, 18, 6),
    finishedAt: 0,
    restartCount: 0,
  },
  logs: [],
  ipAddress: '172.20.0.3',
  ...over,
});

export function testWorld(): DockerWorld {
  return {
    now: NOW,
    images: [appImage, oldImage, dashImage],
    networks: [
      {
        id: hexId('network/demo_default'),
        name: 'demo_default',
        driver: 'bridge',
        created: T(1, 9),
        subnet: '172.20.0.0/16',
        gateway: '172.20.0.1',
        labels: { 'com.docker.compose.network': 'default', 'com.docker.compose.project': 'demo' },
      },
    ],
    volumes: [],
    containers: [
      container('demo-app', appImage, {
        behavior: 'app',
        config: config({
          ports: [{ hostIp: '0.0.0.0', hostPort: 8080, containerPort: 8080, protocol: 'tcp' }],
          labels: {
            'com.docker.compose.project': 'demo',
            'com.docker.compose.project.working_dir': '/srv/demo',
            'com.docker.compose.service': 'app',
          },
          healthcheck: {
            test: ['CMD-SHELL', 'curl -f localhost:8080/health'],
            interval: 30e9,
            timeout: 5e9,
            retries: 3,
          },
        }),
        state: {
          status: 'running',
          exitCode: 0,
          oomKilled: false,
          pid: 4242,
          startedAt: T(9, 18, 6),
          finishedAt: 0,
          restartCount: 0,
          health: 'healthy',
        },
        logs: [
          { time: T(9, 18, 6), stream: 'stdout', text: 'listening on :8080' },
          { time: T(10, 11, 58), stream: 'stdout', text: 'GET /items 200' },
          { time: T(10, 11, 59), stream: 'stderr', text: 'warn: slow query' },
        ],
      }),
      container('demo-cache', dashImage, {
        image: 'cache:7',
        config: config({
          cmd: ['cache-server'],
          workingDir: '/data',
          user: '',
          exposedPorts: ['6379/tcp'],
          networks: [{ name: 'demo_default', aliases: ['cache'] }],
          labels: { 'com.docker.compose.project': 'demo', 'com.docker.compose.service': 'cache' },
        }),
        created: T(1, 9, 30),
        state: {
          status: 'running',
          exitCode: 0,
          oomKilled: false,
          pid: 1200,
          startedAt: T(1, 9, 31),
          finishedAt: 0,
          restartCount: 0,
        },
        ipAddress: '172.20.0.2',
      }),
      container('demo-job', appImage, {
        config: config({
          cmd: ['node', 'migrate.js', '--all-the-pending-ones'],
          restartPolicy: { name: 'no', maximumRetryCount: 0 },
          labels: { 'com.docker.compose.project': 'demo', 'com.docker.compose.service': 'job' },
        }),
        state: {
          status: 'exited',
          exitCode: 0,
          oomKilled: false,
          pid: 0,
          startedAt: T(9, 18, 2),
          finishedAt: T(9, 18, 4),
          restartCount: 0,
        },
        ipAddress: '172.20.0.4',
      }),
    ],
  };
}

/** An app that answers HTTP and writes one log line per minute. */
export const testBehaviors: Behaviors = {
  app: {
    listens: [8080],
    onHttp: (ctx, req) => {
      if (req.path === '/health') return { status: 200, body: '{"status":"ok"}' };
      ctx.log(`${req.method} ${req.path} 404`);
      return { status: 404, body: 'Not Found' };
    },
    onTick: (ctx, from, to) => {
      const minute = 60_000;
      // One line on each whole minute in (from, to].
      for (let t = Math.floor(from / minute) * minute + minute; t <= to; t += minute) {
        ctx.log('tick', 'stdout', t);
      }
    },
  },
};

export function testHost(): ShellState {
  const fs = createFS(
    { '/srv/demo/compose.yaml': 'name: demo\nservices:\n  app:\n    image: demo-app:v2\n' },
    ['/tmp', '/home/dev'],
  );
  return createShell({ user: 'dev', host: 'srv-01', home: '/home/dev', fs });
}

export const testMachine = (): Machine => createMachine(testHost(), testWorld(), testBehaviors);
