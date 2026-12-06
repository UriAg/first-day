/**
 * A fictional build server for the `docker build` tests: a clone with a Node API and its
 * Dockerfiles, `node:20-alpine` in the registry and RUN hooks for apk and npm. Independent from
 * the chapters: it pins down BuildKit's behavior, not the story's data.
 */
import { createFS, createShell, writeFile, type ShellState, type VirtualFS } from '../shell';
import type { GitWorld } from '../git';
import type { BuildHooks } from './build';
import { hexId } from './format';
import { createMachine, type Machine } from './machine';
import type { DockerWorld, HistoryEntry, Image } from './types';

export const B0 = Date.UTC(2025, 11, 11, 9, 30);
const BASE_BUILT = Date.UTC(2025, 4, 2, 12, 0);
/** When `demo-lib` 2.4.0 was published: installs from then on resolve it. */
export const LIB_RELEASE = Date.UTC(2025, 11, 10, 15, 0);

const baseHistory = (): HistoryEntry[] =>
  [
    ['ADD alpine-minirootfs-3.23.4-x86_64.tar.gz / # buildkit', 9_110_000],
    ['CMD ["/bin/sh"]', 0],
    ['ENV NODE_VERSION=20.20.2', 0],
    [
      'RUN /bin/sh -c addgroup -g 1000 node     && adduser -u 1000 -G node -s /bin/sh -D node     && apk add --no-cache         libstdc++',
      130_000_000,
    ],
    ['ENV YARN_VERSION=1.22.22', 0],
    [
      'RUN /bin/sh -c apk add --no-cache --virtual .build-deps-yarn curl gnupg tar   && export GNUPGHOME="$(mktemp -d)"',
      5_480_000,
    ],
    ['COPY docker-entrypoint.sh /usr/local/bin/ # buildkit', 20_500],
    ['ENTRYPOINT ["docker-entrypoint.sh"]', 0],
    ['CMD ["node"]', 0],
  ].map(([createdBy, size]) => ({
    created: BASE_BUILT,
    createdBy: createdBy as string,
    size: size as number,
    empty: size === 0,
    comment: 'buildkit.dockerfile.v0',
  }));

export const nodeBase: Image = {
  id: hexId('image/node-20-alpine'),
  tags: ['node:20-alpine'],
  created: BASE_BUILT,
  size: 135_000_000,
  architecture: 'amd64',
  os: 'linux',
  config: {
    env: [
      'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
      'NODE_VERSION=20.20.2',
      'YARN_VERSION=1.22.22',
    ],
    cmd: ['node'],
    entrypoint: ['docker-entrypoint.sh'],
    workingDir: '',
    user: '',
    exposedPorts: [],
    labels: {},
  },
  rootfs: {
    shell: 'busybox',
    files: {
      '/usr/local/bin/docker-entrypoint.sh': '#!/bin/sh\nexec "$@"\n',
      '/etc/alpine-release': '3.23.4\n',
    },
    dirs: ['/tmp', '/home/node'],
    binaries: ['sh', 'ls', 'cat', 'echo', 'printenv', 'env', 'grep', 'node', 'npm'],
  },
  history: baseHistory(),
  pull: {
    blobs: [],
    downloaded: [],
    extracted: [],
    digest: 'fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293',
  },
};

export const PACKAGE_JSON =
  '{\n  "name": "demo-api",\n  "version": "1.0.0",\n  "scripts": { "build": "tsc -p tsconfig.json" },\n  "dependencies": { "demo-lib": "^2.3.0" }\n}\n';
export const LOCKFILE =
  '{\n  "name": "demo-api",\n  "packages": { "node_modules/demo-lib": { "version": "2.3.1" } }\n}\n';

export const DOCKERFILE_V1 = `FROM node:20-alpine
RUN apk add --no-cache curl
WORKDIR /app
COPY package.json ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
`;

export const DOCKERFILE_A = `FROM node:20-alpine
RUN apk add --no-cache curl
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
`;

export const DOCKERFILE_B = `FROM node:20-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:20-alpine
RUN apk add --no-cache curl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
`;

const API = '/srv/build/demo/api';
const PULLED = Date.UTC(2025, 11, 11, 8, 52);
const OLD = Date.UTC(2025, 10, 18, 11, 29);

export function buildHostFs(dockerfile = DOCKERFILE_A): VirtualFS {
  return createFS(
    {
      [`${API}/Dockerfile`]: dockerfile,
      [`${API}/package.json`]: PACKAGE_JSON,
      [`${API}/package-lock.json`]: LOCKFILE,
      [`${API}/tsconfig.json`]: '{}\n',
      [`${API}/src/main.ts`]: 'console.log("api");\n',
      [`${API}/.env`]: 'DB_PASSWORD=demo-secret\n',
      [`${API}/.gitignore`]: 'node_modules\ndist\n.env\n',
      '/srv/build/demo/.git/HEAD': 'ref: refs/heads/main\n',
      '/home/dev/.bashrc': '',
    },
    ['/srv/build/demo/web'],
    {
      [`${API}/package.json`]: { mtime: OLD, owner: 'dev', group: 'dev' },
      [`${API}/package-lock.json`]: { mtime: OLD, owner: 'dev', group: 'dev' },
      [`${API}/Dockerfile`]: { mtime: PULLED, owner: 'dev', group: 'dev' },
      [`${API}/.env`]: { mtime: Date.UTC(2025, 7, 14, 16, 2), owner: 'dev', group: 'dev' },
    },
  );
}

/** What `RUN` does in these builds: apk adds curl, npm resolves `demo-lib` by date. */
export const buildHooks: BuildHooks = {
  run: ({ command, files, now }) => {
    if (command === 'apk add --no-cache curl') {
      return { binaries: ['curl'], duration: 1500, size: 5_370_000 };
    }
    if (command === 'npm install' || command === 'npm ci') {
      const lockfile = files['/app/package-lock.json'];
      const version =
        command === 'npm ci' && lockfile ? '2.3.1' : now >= LIB_RELEASE ? '2.4.0' : '2.3.1';
      return {
        files: {
          '/app/node_modules/demo-lib/package.json': `{\n  "name": "demo-lib",\n  "version": "${version}"\n}\n`,
          ...(command === 'npm install' && !lockfile ? { '/app/package-lock.json': LOCKFILE } : {}),
        },
        dirs: ['/app/node_modules', '/app/node_modules/demo-lib'],
        output: [
          { at: 17_000, text: '' },
          { at: 17_000, text: 'added 1 package, and audited 2 packages in 17s' },
        ],
        duration: 17_800,
        size: 217_000,
      };
    }
    if (command === 'npm run build') {
      if (!files['/app/package.json']) return { exitCode: 254, duration: 400 };
      return {
        files: { '/app/dist/main.js': 'console.log("api");\n' },
        dirs: ['/app/dist'],
        output: [
          { at: 512, text: '' },
          { at: 512, text: '> demo-api@1.0.0 build' },
          { at: 512, text: '> tsc -p tsconfig.json' },
          { at: 512, text: '' },
        ],
        duration: 8_900,
      };
    }
    return undefined;
  },
};

export const gitWorld = (): GitWorld => {
  const sha = (s: string) => s + hexId(`sha/${s}`).slice(0, 40 - s.length);
  const head = sha('b81e4d7');
  return {
    commits: {
      [head]: {
        sha: head,
        author: { name: 'Dev', email: 'dev@demo.example' },
        date: PULLED,
        message: 'api: v2',
        changes: {},
      },
    },
    remotes: [{ url: 'git@git.demo.example:demo/demo.git', branch: 'main', tip: head }],
    repos: [
      {
        path: '/srv/build/demo',
        branch: 'main',
        remoteUrl: 'git@git.demo.example:demo/demo.git',
        head,
        fetched: head,
        owner: 'dev',
      },
    ],
  };
};

export function buildWorld(): DockerWorld {
  return {
    now: B0,
    images: [],
    containers: [],
    networks: [],
    volumes: [],
    registry: [nodeBase],
    git: gitWorld(),
  };
}

export function buildHost(fs = buildHostFs()): ShellState {
  return createShell({ user: 'dev', host: 'prod-01', home: '/home/dev', cwd: API, fs });
}

export const buildMachine = (fs?: VirtualFS): Machine =>
  createMachine(buildHost(fs), buildWorld(), {}, buildHooks);

export const API_DIR = API;
export { writeFile };
