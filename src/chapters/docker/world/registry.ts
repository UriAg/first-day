/**
 * prod-01 as a machine (RAM, vCPUs, swap, its names) and the simulated registry: the official
 * `nginx` tags M3.5 and the Playground pull. Source of truth: chapters/docker/script.md, "World
 * details for Act 3" (memory model, images) and section 7 ("Added for Act 3").
 *
 * `nginx:latest` copies act3-21's pull (layers, blobs, completion order, digest) and act3-27/29's
 * release; the other tags are implementation data. IDs, sizes and dates are deterministic and
 * earlier than the world's December 2025.
 */
import {
  DEFAULT_HOST,
  alpineImage,
  hexId,
  shortId,
  type Host,
  type Image,
  type RootFs,
} from '../../../simulators/docker';
import { NGINX_RELEASES, type NginxRelease } from '../apps/nginx';

/** prod-01: 8 GB of RAM (7.765 GiB), 2 vCPUs, no swap; its hostname and its public name. */
export const PROD01_HOST: Host = {
  ...DEFAULT_HOST,
  names: ['prod-01', 'prod-01.lumen.example'],
};

const PATH = 'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';

const COMMON = ['sh', 'ls', 'cat', 'grep', 'head', 'tail', 'echo', 'printenv', 'env', 'pwd'];
const MORE = ['hostname', 'whoami', 'id', 'curl', 'nginx'];

/** The base each release is built on: Debian 13 and Alpine 3.22 now; Debian 12 and 3.21 for 1.27. */
function osRelease(release: NginxRelease, alpine: boolean): string {
  const old = release.version.startsWith('1.27');
  if (alpine) {
    const [v, short] = old ? ['3.21.3', '3.21'] : ['3.22.2', '3.22'];
    return `NAME="Alpine Linux"\nID=alpine\nVERSION_ID=${v}\nPRETTY_NAME="Alpine Linux v${short}"\n`;
  }
  return old
    ? 'PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\nNAME="Debian GNU/Linux"\nVERSION_ID="12"\nID=debian\n'
    : 'PRETTY_NAME="Debian GNU/Linux 13 (trixie)"\nNAME="Debian GNU/Linux"\nVERSION_ID="13"\nID=debian\n';
}

function nginxRootfs(release: NginxRelease, alpine: boolean): RootFs {
  return {
    shell: alpine ? 'busybox' : 'dash',
    binaries: alpine
      ? [...COMMON, 'ash', 'ps', 'wget', ...MORE]
      : [...COMMON, 'dash', 'bash', ...MORE],
    files: {
      '/usr/share/nginx/html/index.html': release.page,
      '/etc/os-release': osRelease(release, alpine),
    },
    dirs: ['/etc/nginx/conf.d', '/var/log/nginx', '/tmp', '/root'],
    meta: { '/root': { mode: '700' }, '/tmp': { mode: '1777' } },
  };
}

function nginxImage(
  tag: string,
  behavior: string,
  created: number,
  size: number,
  pull?: Image['pull'] & { layers: string[] },
): Image {
  const release = NGINX_RELEASES[behavior] as NginxRelease;
  const alpine = behavior.endsWith('alpine');
  const image: Image = {
    id: hexId(`registry/nginx:${tag}/${created}`),
    tags: [`nginx:${tag}`],
    created,
    size,
    architecture: 'amd64',
    os: 'linux',
    config: {
      env: [PATH, `NGINX_VERSION=${release.version}`, 'PKG_RELEASE=1'],
      cmd: ['nginx', '-g', 'daemon off;'],
      entrypoint: ['/docker-entrypoint.sh'],
      workingDir: '',
      user: '',
      exposedPorts: ['80/tcp'],
      labels: { maintainer: 'NGINX Docker Maintainers <docker-maint@nginx.com>' },
    },
    rootfs: nginxRootfs(release, alpine),
    apps: [{ cmd: ['nginx', '-g', 'daemon off;'], behavior }],
  };
  if (!pull) return image;
  const { layers, ...rest } = pull;
  return { ...image, layers, pull: rest };
}

/** act3-21's pull of `nginx:latest`. */
const LATEST_PULL = {
  layers: [
    '96b93a1524c5',
    '9c2c223cd436',
    '40748add9f4f',
    '7863f34d5b18',
    'cf84a1d9ec18',
    '0e963785aec6',
    '2930fe57ac18',
  ],
  blobs: ['49964ceee462', '93dea5ffef3a'],
  downloaded: [
    '96b93a1524c5',
    '9c2c223cd436',
    '0e963785aec6',
    'cf84a1d9ec18',
    '2930fe57ac18',
    '49964ceee462',
    '93dea5ffef3a',
    '40748add9f4f',
    '7863f34d5b18',
  ],
  extracted: [
    '40748add9f4f',
    '7863f34d5b18',
    '9c2c223cd436',
    '0e963785aec6',
    'cf84a1d9ec18',
    '2930fe57ac18',
    '96b93a1524c5',
  ],
  digest: '6a3df739b6312289e87d70947d900669c1b3087474ece5814b9c01bbf2e6dde3',
};

/**
 * `alpine` (section 7, "The simulated registry also has `alpine` (`latest` and `3.20`)", used in
 * Act 7). script gap: versions, dates and sizes are not given; releases of the autumn, one layer
 * each (an Alpine image is its minirootfs), pulled act3-21-style.
 */
function alpine(tags: string[], version: string, created: number, size: number): Image {
  const image = alpineImage({ tags, version, created, size });
  return { ...image, layers: [shortId(hexId(`layer/alpine/${version}`))] };
}

/** What `docker run` and `docker pull` can download. */
export const REGISTRY: Image[] = [
  alpine(['alpine:latest'], '3.22.2', Date.UTC(2025, 9, 8, 18, 4, 11), 8_312_000),
  alpine(['alpine:3.20'], '3.20.8', Date.UTC(2025, 9, 8, 18, 1, 47), 7_805_000),
  nginxImage('latest', 'nginx', Date.UTC(2025, 10, 19, 17, 4, 2), 160_734_208, LATEST_PULL),
  nginxImage('alpine', 'nginx-alpine', Date.UTC(2025, 10, 19, 17, 9, 30), 52_662_771),
  nginxImage('1.27', 'nginx-1.27', Date.UTC(2025, 3, 16, 12, 3, 5), 192_043_512),
  nginxImage('1.27-alpine', 'nginx-1.27-alpine', Date.UTC(2025, 3, 16, 12, 11, 47), 47_964_118),
];

// --- node:20-alpine (Acts 4 and 5: the API's base image) ---------------------------------------

/** When the `node:20-alpine` of the day was built (its history rows say "7 months ago"). */
const NODE_BUILT = Date.UTC(2025, 4, 2, 12, 0);

/** Its history, oldest first, as act4-10 captured it (sizes and commands). */
const NODE_HISTORY: [string, number][] = [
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
];

/**
 * `node:20-alpine`, as BuildKit resolves it on every build (`load metadata for …`) and keeps it
 * in its own cache: never listed by `docker images` (act4-05). Digest from act4-09.
 */
export const NODE_20_ALPINE: Image = {
  id: hexId('registry/node:20-alpine'),
  tags: ['node:20-alpine'],
  created: NODE_BUILT,
  size: 135_000_000,
  architecture: 'amd64',
  os: 'linux',
  config: {
    env: [PATH, 'NODE_VERSION=20.20.2', 'YARN_VERSION=1.22.22'],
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
      '/usr/local/bin/docker-entrypoint.sh': '#!/bin/sh\nset -e\nexec "$@"\n',
      '/etc/os-release':
        'NAME="Alpine Linux"\nID=alpine\nVERSION_ID=3.23.4\nPRETTY_NAME="Alpine Linux v3.23"\n',
    },
    dirs: ['/tmp', '/home/node', '/root'],
    meta: {
      '/home/node': { owner: 'node', group: 'node' },
      '/root': { mode: '700' },
      '/tmp': { mode: '1777' },
    },
    binaries: [
      ...COMMON,
      'ash',
      'ps',
      'wget',
      // BusyBox's `nslookup` and musl's `getent` (section 10, C7-09).
      'nslookup',
      'getent',
      'hostname',
      'whoami',
      'id',
      'node',
      'npm',
      'npx',
    ],
  },
  history: NODE_HISTORY.map(([createdBy, size]) => ({
    created: NODE_BUILT,
    createdBy,
    size,
    empty: size === 0,
    comment: 'buildkit.dockerfile.v0',
  })),
  pull: {
    blobs: [],
    downloaded: [],
    extracted: [],
    digest: 'fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293',
  },
};
