/**
 * The host's disk as one byte count (script section 11, D159), and Docker's folders on it as the
 * shell sees them (`/var/lib/docker`, `/var/lib/containerd`).
 *
 * What is used is derived, never stored: the system's fixed share (`HostDisk.system`), the host's
 * own files (`HostDisk.files`), and what Docker keeps, read from the world:
 * - image content, each layer once (images that share a layer share its bytes);
 * - the build cache records no image shares;
 * - volumes (MySQL's data directory, Redis's save, files written into them);
 * - containers: their writable layers, their folders and their `json-file` logs (rotated files
 *   included), plus a removed log the daemon still holds open (`df` counts it, `du` cannot).
 * So every write and removal moves `df`, and each tool renders the same bytes its own way.
 *
 * Docker's folders are rebuilt from the world for every line typed (`withDockerTree`): root-only
 * like the real ones (`drwx--x---`), with the container logs as files of their real size. A log
 * removed or truncated by hand is read back into the world (`syncLogs`); the rest is Docker's and
 * the simulator does not let anyone write it by hand.
 */
import {
  nodeAt,
  putNode,
  removeNode,
  type DirNode,
  type FileNode,
  type FsNode,
  type NodeMeta,
  type VirtualFS,
} from '../shell';
import { treeBytes } from '../shell/builtins/du';
import { hexId, rfc3339Nano, shortId } from './format';
import { inspectContainer } from './inspect';
import { heldLogBytes, logFilesOf, logPath, removeLog, truncateLog } from './logs';
import { DEFAULT_HOST } from './memory';
import { mysqlDataBytes, mysqlDatadirListing } from './mysql';
import type { CachedLayer, Container, DockerWorld, HostDisk, Image, SimEvent } from './types';
import { DOCKER_ROOT, volumeSize } from './volumes';

export const CONTAINERD_ROOT = '/var/lib/containerd';

/** The simulator's answer to writing Docker's own files by hand. */
export const DOCKER_MANAGED =
  'lo que hay adentro de /var/lib/docker y /var/lib/containerd lo maneja Docker: el simulador no deja escribirlo ni borrarlo a mano (se limpia con comandos de docker)';

// --- Images: layers shared between them ---

/**
 * Bytes of an image's own small blobs in containerd's content store: its index, its platform
 * manifest and its config (the history is in the config), and, for an image BuildKit made, the
 * provenance attestation it adds (reference README). Implementation data in the kilobytes, like
 * the real ones; no other image has them, so removing an image always frees at least this much
 * (act8-23: a pruned image whose layers another image keeps reclaims 2.661kB).
 */
export function metadataBytes(image: Image): number {
  const history = image.history?.length ?? 1;
  const layers = (image.history ?? []).filter((h) => !h.empty && h.size > 0).length || 1;
  const config = 1_180 + 172 * history;
  const manifest = 402 + 96 * layers;
  const index = 856;
  const attestation = image.origin ? 1_310 : 0;
  return config + manifest + index + attestation;
}

/**
 * The layers an image's content takes on disk (see `Image.diskLayers`), plus its own blobs
 * (`metadataBytes`).
 */
export function layersOf(image: Image): { id: string; size: number }[] {
  const meta = { id: `meta:${image.id}`, size: metadataBytes(image) };
  if (image.diskLayers) return [...image.diskLayers, meta];
  const layers = (image.history ?? [])
    .filter((h) => !h.empty && h.size > 0)
    .map((h) => ({ id: `${h.created}|${h.createdBy}|${h.size}`, size: h.size }));
  const covered = layers.reduce((n, l) => n + l.size, 0);
  if (image.size > covered) layers.push({ id: `image:${image.id}`, size: image.size - covered });
  return [...layers, meta];
}

/**
 * Bytes an image takes on disk, its layers counted whole (shared or not): `docker images`' DISK
 * USAGE and `system df -v`'s SIZE, which is always its SHARED SIZE plus its UNIQUE SIZE.
 */
export function imageDiskBytes(image: Image): number {
  return layersOf(image).reduce((n, l) => n + l.size, 0);
}

export interface ImageUsage {
  image: Image;
  /** Bytes of its layers that another image also has. */
  shared: number;
  /** Bytes only it has: what removing it frees. */
  unique: number;
  /** Containers (any status) created from it. */
  containers: number;
}

/** Each image's shared and unique bytes, and the bytes all of them take together. */
export function imageUsage(
  world: DockerWorld,
  images: Image[] = world.images,
): { images: ImageUsage[]; total: number } {
  const owners = new Map<string, Set<string>>();
  const sizes = new Map<string, number>();
  for (const image of images) {
    for (const layer of layersOf(image)) {
      sizes.set(layer.id, layer.size);
      const set = owners.get(layer.id) ?? new Set<string>();
      set.add(image.id);
      owners.set(layer.id, set);
    }
  }
  const usage = images.map((image) => {
    let shared = 0;
    let unique = 0;
    for (const layer of layersOf(image)) {
      if ((owners.get(layer.id)?.size ?? 0) > 1) shared += layer.size;
      else unique += layer.size;
    }
    const containers = world.containers.filter((c) => c.imageId === image.id).length;
    return { image, shared, unique, containers };
  });
  const total = [...sizes.values()].reduce((n, s) => n + s, 0);
  return { images: usage, total };
}

/** Bytes freed by removing `gone` from the images there are: the layers no one else has. */
export function bytesFreedByRemoving(world: DockerWorld, gone: Image[]): number {
  const ids = new Set(gone.map((i) => i.id));
  const kept = [...world.images, ...(world.retiredImages ?? [])].filter((i) => !ids.has(i.id));
  const keptLayers = new Set(kept.flatMap((i) => layersOf(i).map((l) => l.id)));
  const freed = new Map<string, number>();
  for (const image of gone) {
    for (const layer of layersOf(image)) {
      if (!keptLayers.has(layer.id)) freed.set(layer.id, layer.size);
    }
  }
  return [...freed.values()].reduce((n, s) => n + s, 0);
}

/** Bytes of image content on disk (listed images and those containers still run on). */
function imageBytes(world: DockerWorld): number {
  return imageUsage(world, [...world.images, ...(world.retiredImages ?? [])]).total;
}

// --- Build cache records ---

export interface CacheRecord {
  layer: CachedLayer;
  /** BuildKit's 25-character record ID. */
  id: string;
  type: NonNullable<CachedLayer['type']>;
  /** Mutable records (a context transfer) get a `*` in `builder prune`'s list. */
  mutable: boolean;
  /** An image has this layer too: its bytes are the image's, not the cache's. */
  shared: boolean;
  lastUsed: number;
  usage: number;
}

const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';

/** A deterministic BuildKit-style record ID: 25 lowercase letters and digits. */
export function cacheRecordId(key: string): string {
  const hex = hexId(`buildkit-record/${key}`);
  let id = '';
  for (let i = 0; id.length < 25; i += 2) {
    id += BASE36[Number.parseInt(hex.slice(i % 62, (i % 62) + 2), 16) % 36] ?? 'a';
  }
  return id;
}

/** The build cache as BuildKit lists it. */
export function cacheRecords(world: DockerWorld): CacheRecord[] {
  const images = [...world.images, ...(world.retiredImages ?? [])];
  const imageLayers = new Set(
    images.flatMap((i) =>
      (i.history ?? []).filter((h) => !h.empty && h.size > 0).map((h) => `${h.created}|${h.size}`),
    ),
  );
  return (world.buildCache?.layers ?? []).map((layer) => {
    const type = layer.type ?? 'regular';
    return {
      layer,
      id: cacheRecordId(layer.key),
      type,
      mutable: type === 'source.local' || type === 'exec.cachemount',
      shared: layer.size > 0 && imageLayers.has(`${layer.created}|${layer.size}`),
      lastUsed: layer.lastUsed ?? layer.created,
      usage: layer.usage ?? 1,
    };
  });
}

/** Bytes the build cache takes besides what images already hold. */
function cacheBytes(world: DockerWorld): number {
  return cacheRecords(world)
    .filter((r) => !r.shared)
    .reduce((n, r) => n + r.layer.size, 0);
}

const BLOCK = 4096;

/**
 * Bytes of a container's writable layer (`docker system df`'s SIZE for it): what the snapshot's
 * upper folder takes on disk, as containerd measures it (blocks, like `du`): the folder itself
 * (an empty layer is 4.096kB, act8-01), each folder below it that holds what the container
 * wrote, and each file in whole 4 KiB blocks.
 */
export function layerBytes(c: Container): number {
  const layer = c.layer;
  const dirs = new Set<string>(Object.keys(layer?.dirs ?? {}));
  let bytes = 0;
  for (const [path, f] of Object.entries(layer?.files ?? {})) {
    const size = f.size ?? new TextEncoder().encode(f.content).length;
    bytes += Math.ceil(size / BLOCK) * BLOCK;
    const parts = path.split('/').filter(Boolean);
    for (let i = 1; i < parts.length; i++) dirs.add(`/${parts.slice(0, i).join('/')}`);
  }
  // A removed path leaves a whiteout in its folder: no blocks, but the folder is there.
  for (const path of layer?.removed ?? []) {
    const parts = path.split('/').filter(Boolean);
    for (let i = 1; i < parts.length; i++) dirs.add(`/${parts.slice(0, i).join('/')}`);
  }
  return BLOCK + dirs.size * BLOCK + bytes;
}

// --- Docker's folders, as the host's shell sees them ---

const ROOT_META = { owner: 'root', group: 'root' };

const dir = (
  mode: string,
  children: Record<string, FsNode> = {},
  extra: Partial<DirNode> = {},
): DirNode => ({ kind: 'dir', children, mode, ...ROOT_META, managed: DOCKER_MANAGED, ...extra });

const managedFile = (content: string, meta: NodeMeta = {}, size?: number): FileNode => ({
  kind: 'file',
  content,
  mode: '644',
  ...ROOT_META,
  ...meta,
  ...(size !== undefined ? { size } : {}),
  managed: DOCKER_MANAGED,
});

/** The JSON lines of a log as the file holds them (the stand-in content of a big file). */
function logContent(c: Container, since: number): string {
  return c.logs
    .filter((l) => l.time >= since)
    .map(
      (l) =>
        `${JSON.stringify({ log: `${l.text}\n`, stream: l.stream, time: rfc3339Nano(l.time) })}\n`,
    )
    .join('');
}

function containerFolder(world: DockerWorld, c: Container): DirNode {
  const files = logFilesOf(c);
  const created = { mtime: c.created };
  const resolv = c.config.networks.some((n) => !['bridge', 'host', 'none'].includes(n.name))
    ? 'nameserver 127.0.0.11\noptions ndots:0\n'
    : `nameserver ${(world.host?.nameservers ?? ['8.8.8.8'])[0] ?? '8.8.8.8'}\n`;
  const { HostConfig, ...record } = inspectContainer(world, c);
  const children: Record<string, FsNode> = {
    checkpoints: dir('700', {}, created),
    hostname: managedFile(`${shortId(c.id)}\n`, created),
    hosts: managedFile(
      `127.0.0.1\tlocalhost\n::1\tlocalhost ip6-localhost ip6-loopback\n${c.ipAddress ? `${c.ipAddress}\t${shortId(c.id)}\n` : ''}`,
      created,
    ),
    // Empty: with the default `private` IPC mode the container's /dev/shm is mounted only inside
    // its own namespace, never under `mounts/` (act8b-04/-05).
    mounts: dir('710', {}, created),
    'resolv.conf': managedFile(resolv, created),
    // The daemon's own record of the container (act8b-05): what `docker inspect` reads.
    'config.v2.json': managedFile(JSON.stringify({ StreamConfig: {}, ...record }), {
      ...created,
      mode: '600',
    }),
    'hostconfig.json': managedFile(JSON.stringify(HostConfig ?? {}), { ...created, mode: '600' }),
    'resolv.conf.hash': managedFile(`sha256:${hexId(`resolv/${resolv}`)}`, created),
  };
  const logMeta = { mode: '640', ...ROOT_META };
  if (!files.removed) {
    children[`${c.id}-json.log`] = {
      kind: 'file',
      content: logContent(c, files.current.since),
      size: files.current.size,
      ...logMeta,
      mtime: files.current.written ?? files.current.since,
    };
  }
  (files.rotated ?? []).forEach((f, i) => {
    children[`${c.id}-json.log.${i + 1}`] = {
      kind: 'file',
      content: '',
      size: f.size,
      ...logMeta,
      mtime: f.written ?? f.since,
      managed: DOCKER_MANAGED,
    };
  });
  return dir('710', children, created);
}

/** The merged root filesystem a running container sees, mounted under `rootfs/overlayfs`. */
function rootfsMount(world: DockerWorld, c: Container): DirNode {
  const image = [...world.images, ...(world.retiredImages ?? [])].find((i) => i.id === c.imageId);
  const tops = new Set<string>();
  for (const path of [...Object.keys(image?.rootfs.files ?? {}), ...(image?.rootfs.dirs ?? [])]) {
    const top = path.split('/')[1];
    if (top) tops.add(top);
  }
  const children = Object.fromEntries([...tops].sort().map((t) => [t, dir('755')]));
  return dir('755', children, {
    mount: 'overlay',
    hiddenBytes: image?.size ?? 0,
    mtime: c.state.startedAt,
  });
}

function volumeFolder(world: DockerWorld, name: string): DirNode {
  const volume = world.volumes.find((v) => v.name === name);
  const meta = { mtime: volume?.created ?? world.now };
  const data: Record<string, FsNode> = {};
  const mysql = world.mysql?.[name];
  // The image's user (uid 999) has no name on the host.
  const owned = { owner: '999', group: '999' };
  if (mysql) {
    for (const [file, node] of Object.entries(mysqlDatadirListing(mysql))) {
      data[file] = {
        ...node,
        ...owned,
        ...(node.kind === 'file' ? { managed: DOCKER_MANAGED } : {}),
      };
    }
  }
  if (world.redis?.[name] && Object.keys(world.redis[name] ?? {}).length) {
    data['dump.rdb'] = managedFile('', { mode: '600', ...owned }, volumeSize(world, name));
  }
  for (const [path, file] of Object.entries(volume?.files ?? {})) {
    data[path.replace(/^\//, '')] = {
      kind: 'file',
      content: file.content,
      ...(file.size !== undefined ? { size: file.size } : {}),
      mode: file.mode ?? '644',
      owner: file.owner ?? 'root',
      group: file.group ?? 'root',
      ...(file.mtime !== undefined ? { mtime: file.mtime } : {}),
      managed: DOCKER_MANAGED,
    };
  }
  const listed = treeBytes(dir('755', data)) - 4096;
  const hidden = Math.max(0, (mysql ? mysqlDataBytes(mysql) : volumeSize(world, name)) - listed);
  const dataDir = dir(mysql ? '750' : '755', data, {
    ...meta,
    ...(mysql || data['dump.rdb'] ? owned : {}),
    ...(hidden > 0 && mysql ? { hiddenBytes: hidden } : {}),
  });
  return dir('701', { _data: dataDir }, meta);
}

/** `/var/lib/docker` and `/var/lib/containerd` for the world as it is now. */
export function dockerTree(world: DockerWorld): { docker: DirNode; containerd: DirNode } {
  const containers = Object.fromEntries(
    world.containers.map((c) => [c.id, containerFolder(world, c)]),
  );
  const running = world.containers.filter((c) => c.state.status === 'running');
  const overlays = Object.fromEntries(running.map((c) => [c.id, rootfsMount(world, c)]));
  const volumes: Record<string, FsNode> = {
    'metadata.db': managedFile('', { mode: '600' }, 32_768),
    ...Object.fromEntries(world.volumes.map((v) => [v.name, volumeFolder(world, v.name)])),
  };
  // The folders Engine 29.10 keeps here with the containerd store (act8b-28/29). Its content
  // store and snapshots live under /var/lib/containerd, the system containerd's root.
  const docker = dir('710', {
    buildkit: dir('711'),
    containers: dir('710', containers),
    'engine-id': managedFile(
      `${hexId('engine-id').slice(0, 8)}-${hexId('engine-id').slice(8, 12)}-4${hexId('engine-id').slice(13, 16)}-8${hexId('engine-id').slice(17, 20)}-${hexId('engine-id').slice(20, 32)}`,
      { mode: '600' },
    ),
    image: dir('700', { 'identity-cache.db': managedFile('', { mode: '600' }, 32_768) }),
    network: dir('750'),
    plugins: dir('700'),
    rootfs: dir('710', { overlayfs: dir('710', overlays) }),
    runtimes: dir('700'),
    swarm: dir('700'),
    tmp: dir('700'),
    volumes: dir('701', volumes),
  });
  const layers = world.containers.reduce((n, c) => n + layerBytes(c), 0);
  const containerd = dir('711', {
    'io.containerd.content.v1.content': dir('755', {}, { hiddenBytes: imageBytes(world) }),
    'io.containerd.snapshotter.v1.overlayfs': dir(
      '700',
      {},
      { hiddenBytes: cacheBytes(world) + layers },
    ),
  });
  return { docker, containerd };
}

// --- The disk ---

/** Bytes a removed log still takes while the daemon holds it. */
export const heldBytes = (world: DockerWorld): number =>
  // In whole 4 KiB blocks, as the file took them before it was removed.
  world.containers.reduce((n, c) => n + Math.ceil(heldLogBytes(c) / 4096) * 4096, 0);

/** Bytes Docker takes on the disk (what `du -x` of its folders adds up, plus held logs). */
export function dockerBytes(world: DockerWorld): number {
  const { docker, containerd } = dockerTree(world);
  return treeBytes(docker) + treeBytes(containerd) + heldBytes(world);
}

export interface DiskStatus {
  disk: HostDisk;
  used: number;
  free: number;
}

/** The disk now, or undefined when the world has no disk model. */
export function diskStatus(world: DockerWorld): DiskStatus | undefined {
  const disk = world.host?.disk;
  if (!disk) return undefined;
  const used = Math.min(disk.size, disk.system + disk.files + dockerBytes(world));
  return { disk, used, free: disk.size - used };
}

/** Free bytes now (Infinity without a disk model). */
export function freeBytes(world: DockerWorld): number {
  return diskStatus(world)?.free ?? Infinity;
}

/** Bytes the host's own files take (Docker's folders and other mounts left out). */
export function hostFileBytes(fs: VirtualFS): number {
  // Docker's folders always hang from `/var/lib`: count those parents whether or not the host's
  // files already had them, so projecting the tree never changes the host's share.
  const empty: DirNode = { kind: 'dir', children: {} };
  let bare = putNode(putNode(fs, DOCKER_ROOT, empty), CONTAINERD_ROOT, empty);
  bare = removeNode(removeNode(bare, DOCKER_ROOT), CONTAINERD_ROOT);
  return treeBytes(bare.root);
}

/**
 * Gives the world a disk of `size` bytes with `free` bytes free now, given the host's files:
 * the system's share is what is left (for snapshots: "327,155,712 bytes free at 09:30").
 */
export function calibrateDisk(
  world: DockerWorld,
  fs: VirtualFS,
  options: { size: number; free: number; device?: string },
): DockerWorld {
  const files = hostFileBytes(fs);
  const system = options.size - options.free - files - dockerBytes(world);
  if (system < 0) throw new Error('calibrateDisk: Docker and the files already take more');
  const disk: HostDisk = {
    device: options.device ?? '/dev/vda1',
    size: options.size,
    system,
    files,
  };
  return withDisk(world, disk);
}

function withDisk(world: DockerWorld, disk: HostDisk): DockerWorld {
  return { ...world, host: { ...(world.host ?? DEFAULT_HOST), disk } };
}

/** The world after the host's files changed (`HostDisk.files` follows them). */
export function withHostFiles(world: DockerWorld, fs: VirtualFS): DockerWorld {
  const disk = world.host?.disk;
  if (!disk) return world;
  const files = hostFileBytes(fs);
  return files === disk.files ? world : withDisk(world, { ...disk, files });
}

/** The host's files with Docker's folders as they are in the world (when it has a disk model). */
export function withDockerTree(fs: VirtualFS, world: DockerWorld): VirtualFS {
  if (!world.host?.disk) return fs;
  const { docker, containerd } = dockerTree(world);
  return putNode(putNode(fs, DOCKER_ROOT, docker), CONTAINERD_ROOT, containerd);
}

/** The host's files without Docker's folders (they live in the world). */
export function withoutDockerTree(fs: VirtualFS, world: DockerWorld): VirtualFS {
  if (!world.host?.disk) return fs;
  return removeNode(removeNode(fs, DOCKER_ROOT), CONTAINERD_ROOT);
}

/**
 * Reads back into the world what the user did by hand to a container's log in `fs` (Docker's
 * folders as `withDockerTree` left them): a removed file, a truncated one.
 */
export function syncLogs(
  world: DockerWorld,
  fs: VirtualFS,
): { world: DockerWorld; events: SimEvent[] } {
  if (!world.host?.disk) return { world, events: [] };
  const events: SimEvent[] = [];
  const containers = world.containers.map((c) => {
    const files = logFilesOf(c);
    if (files.removed) return c;
    const node = nodeAt(fs, logPath(c.id));
    if (node === undefined) {
      // The folder itself is still there: only the file went.
      if (nodeAt(fs, `${DOCKER_ROOT}/containers/${c.id}`) === undefined) return c;
      events.push({ type: 'log.removed', id: c.id, name: c.name });
      return removeLog(c);
    }
    if (node.kind !== 'file') return c;
    const size = node.size ?? new TextEncoder().encode(node.content).length;
    if (size >= files.current.size) return c;
    events.push({ type: 'log.truncated', id: c.id, name: c.name });
    return truncateLog(c, size, world.now);
  });
  if (!events.length) return { world, events };
  return { world: { ...world, containers }, events };
}

/** The container a log path (or its folder) under `/var/lib/docker/containers` belongs to. */
export function containerOfPath(world: DockerWorld, path: string): Container | undefined {
  const match = /\/var\/lib\/docker\/containers\/([0-9a-f]{64})(\/|$)/.exec(path);
  return match ? world.containers.find((c) => c.id === match[1]) : undefined;
}
