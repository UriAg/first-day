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
  hexId,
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

/** What `docker run` and `docker pull` can download. */
export const REGISTRY: Image[] = [
  nginxImage('latest', 'nginx', Date.UTC(2025, 10, 19, 17, 4, 2), 160_734_208, LATEST_PULL),
  nginxImage('alpine', 'nginx-alpine', Date.UTC(2025, 10, 19, 17, 9, 30), 52_662_771),
  nginxImage('1.27', 'nginx-1.27', Date.UTC(2025, 3, 16, 12, 3, 5), 192_043_512),
  nginxImage('1.27-alpine', 'nginx-1.27-alpine', Date.UTC(2025, 3, 16, 12, 11, 47), 47_964_118),
];
