/**
 * The official `alpine` image as the simulated registry offers it (script section 7, "Added for
 * Act 6/7": `alpine:latest` and `alpine:3.20`). Its command is `/bin/sh`; its tools are BusyBox's
 * applets plus musl's `getent`, which is what Act 7's DNS checks use (`nslookup`, `wget`,
 * `getent hosts`). No app runs in it: a container of it runs what it is given (`sleep 36000`
 * stays up, `nslookup recos` prints and exits).
 *
 * Which tags exist, their dates and sizes are the world's data: the chapter calls this builder.
 */
import { hexId } from './format';
import type { Image } from './types';

const PATH = 'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';

/**
 * The applets the simulator runs (the rest of BusyBox answers with the shell's honest message):
 * the generic shell's tools, and the network ones of `net-tools.ts`.
 */
export const ALPINE_BINARIES = [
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
  'wc',
  'rm',
  'date',
  'sleep',
  'getent',
  'nslookup',
  'wget',
];

export interface AlpineRelease {
  /** Tags of this image (`['alpine:3.20']`, or `['alpine:latest', 'alpine:3.22']`). */
  tags: string[];
  /** Full version for `/etc/os-release` (`3.20.8`). */
  version: string;
  created: number;
  /** Bytes (about 8 MB). */
  size: number;
}

export function alpineImage(release: AlpineRelease): Image {
  const short = release.version.split('.').slice(0, 2).join('.');
  return {
    id: hexId(`registry/alpine:${release.version}/${release.created}`),
    tags: [...release.tags],
    created: release.created,
    size: release.size,
    architecture: 'amd64',
    os: 'linux',
    config: {
      env: [PATH],
      cmd: ['/bin/sh'],
      entrypoint: [],
      workingDir: '/',
      user: '',
      exposedPorts: [],
      labels: {},
    },
    rootfs: {
      shell: 'busybox',
      binaries: [...ALPINE_BINARIES],
      files: {
        '/etc/os-release': `NAME="Alpine Linux"\nID=alpine\nVERSION_ID=${release.version}\nPRETTY_NAME="Alpine Linux v${short}"\nHOME_URL="https://alpinelinux.org/"\nBUG_REPORT_URL="https://gitlab.alpinelinux.org/alpine/aports/-/issues"\n`,
      },
      dirs: ['/tmp', '/root', '/home'],
      meta: { '/root': { mode: '700' }, '/tmp': { mode: '1777' } },
    },
  };
}
