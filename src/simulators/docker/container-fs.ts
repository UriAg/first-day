/**
 * What a process inside a container sees as its filesystem, and where what it writes lands:
 * - the image's files, under the container's **writable layer** (what processes wrote or removed
 *   outside any mount: it goes with the container);
 * - over them, each **mount**: a volume's files (and MySQL's data directory when it holds one) or
 *   a folder of the host (a bind mount; `:ro` makes it read-only).
 * After a line runs, `captureWrites` splits the changes: under a volume into the volume, under a
 * writable bind into the host, the rest into the layer.
 */
import {
  createFS,
  nodeAt,
  putNode,
  removeNode,
  type DirNode,
  type FileNode,
  type FsNode,
  type NodeMeta,
  type VirtualFS,
} from '../shell';
import { mysqlDatadirListing, mysqlStoreKey } from './mysql';
import type { Container, ContainerLayer, DockerWorld, LayerFile, RootFs } from './types';
import { imageOf } from './world';

const EMPTY_ROOTFS: RootFs = { shell: 'busybox', files: {}, binaries: [] };

const toNode = (file: LayerFile): FileNode => ({ ...file, kind: 'file' });

/** `record` without the given keys. */
const omit = <T extends object>(record: T, ...keys: string[]): Partial<T> =>
  Object.fromEntries(Object.entries(record).filter(([k]) => !keys.includes(k))) as Partial<T>;

const toLayerFile = (node: FileNode): LayerFile => omit(node, 'kind') as LayerFile;

const under = (path: string, root: string) =>
  root === '/' ? path.startsWith('/') : path === root || path.startsWith(root + '/');

/** The image's files plus the container's writable layer, without the mounts. */
function layered(world: DockerWorld, container: Container): VirtualFS {
  const rootfs = imageOf(world, container)?.rootfs ?? EMPTY_ROOTFS;
  let fs = createFS(rootfs.files, rootfs.dirs ?? [], rootfs.meta);
  const layer = container.layer;
  if (!layer) return fs;
  for (const path of layer.removed) fs = removeNode(fs, path);
  for (const [path, meta] of Object.entries(layer.dirs)) {
    const existing = nodeAt(fs, path);
    fs = putNode(fs, path, {
      ...(existing?.kind === 'dir' ? existing : { kind: 'dir', children: {} }),
      ...meta,
    } as DirNode);
  }
  for (const [path, file] of Object.entries(layer.files)) fs = putNode(fs, path, toNode(file));
  return fs;
}

/** A directory holding `files` (paths relative to it), with `meta` on the directory itself. */
function folder(files: Record<string, LayerFile>, meta: NodeMeta): DirNode {
  let fs: VirtualFS = { root: { kind: 'dir', children: {}, ...meta } };
  for (const [rel, file] of Object.entries(files)) fs = putNode(fs, `/${rel}`, toNode(file));
  return fs.root;
}

/**
 * The filesystem a process in `container` sees. `host`: the host's filesystem, for bind mounts
 * (without it, a bind mount shows an empty folder).
 */
export function containerView(
  world: DockerWorld,
  container: Container,
  host?: VirtualFS,
): { fs: VirtualFS; readOnly: string[]; managed: string[] } {
  let fs = layered(world, container);
  const readOnly: string[] = [];
  const managed: string[] = [];
  const mounts = [...container.config.mounts].sort(
    (a, b) => a.destination.length - b.destination.length,
  );
  for (const m of mounts) {
    const base = nodeAt(fs, m.destination);
    const meta: NodeMeta = base?.kind === 'dir' ? withoutChildren(base) : {};
    if (m.type === 'volume') {
      const volume = world.volumes.find((v) => v.name === m.name);
      let dir = folder(volume?.files ?? {}, meta);
      const data = world.mysql?.[m.name];
      if (data && m.destination === mysqlDatadirPath(container)) {
        // MySQL's own files: the simulator models their content, not their bytes.
        const listing = mysqlDatadirListing(data);
        dir = { ...dir, children: { ...listing, ...dir.children } };
        managed.push(...Object.keys(listing).map((name) => `${m.destination}/${name}`));
      }
      fs = putNode(fs, m.destination, dir);
    } else {
      const source = host ? nodeAt(host, m.name) : undefined;
      fs = putNode(
        fs,
        m.destination,
        source?.kind === 'dir' ? source : { kind: 'dir', children: {}, ...meta },
      );
    }
    if (m.readOnly) readOnly.push(m.destination);
  }
  return { fs, readOnly, managed };
}

/** Where MySQL keeps its data in this container (if it is a MySQL server). */
function mysqlDatadirPath(container: Container): string | undefined {
  return mysqlStoreKey(container) === undefined ? undefined : '/var/lib/mysql';
}

function withoutChildren(dir: DirNode): NodeMeta {
  return omit(dir, 'kind', 'children') as NodeMeta;
}

interface Change {
  path: string;
  /** The new node, or undefined if it was removed. */
  node?: FsNode;
}

/** What differs between two filesystems (untouched subtrees are the same objects: skipped). */
function diff(before: FsNode | undefined, after: FsNode | undefined, path: string, out: Change[]) {
  if (before === after) return;
  if (after === undefined) {
    out.push({ path });
    return;
  }
  if (before === undefined || before.kind !== after.kind || after.kind === 'file') {
    out.push({ path, node: after });
    return;
  }
  const prev = before as DirNode;
  if (JSON.stringify(omit(prev, 'children')) !== JSON.stringify(omit(after, 'children'))) {
    out.push({ path, node: { ...after, children: {} } });
  }
  const names = new Set([...Object.keys(prev.children), ...Object.keys(after.children)]);
  for (const name of names) {
    diff(
      prev.children[name],
      after.children[name],
      path === '/' ? `/${name}` : `${path}/${name}`,
      out,
    );
  }
}

/**
 * Applies what a line changed in the container's view (`before` → `after`) to the world: into
 * the volumes, the host (`host`, a writable bind) or the container's layer.
 */
export function captureWrites(
  world: DockerWorld,
  containerId: string,
  before: VirtualFS,
  after: VirtualFS,
  host?: VirtualFS,
): { world: DockerWorld; host?: VirtualFS } {
  if (before === after) return host ? { world, host } : { world };
  const container = world.containers.find((c) => c.id === containerId);
  if (!container) return host ? { world, host } : { world };
  const changes: Change[] = [];
  diff(before.root, after.root, '/', changes);
  if (changes.length === 0) return host ? { world, host } : { world };

  let current = world;
  let hostFs = host;
  const layer: ContainerLayer = {
    files: { ...(container.layer?.files ?? {}) },
    dirs: { ...(container.layer?.dirs ?? {}) },
    removed: [...(container.layer?.removed ?? [])],
  };
  let layerChanged = false;
  const mounts = [...container.config.mounts].sort(
    (a, b) => b.destination.length - a.destination.length,
  );
  for (const change of changes) {
    const mount = mounts.find(
      (m) => under(change.path, m.destination) && change.path !== m.destination,
    );
    if (mount?.type === 'volume') {
      const rel = change.path.slice(mount.destination.length + 1);
      current = {
        ...current,
        volumes: current.volumes.map((v) => {
          if (v.name !== mount.name) return v;
          const files = Object.fromEntries(
            Object.entries(v.files ?? {}).filter(
              ([key]) => key !== rel && !key.startsWith(rel + '/'),
            ),
          );
          if (change.node?.kind === 'file') files[rel] = toLayerFile(change.node);
          return { ...v, files };
        }),
      };
      continue;
    }
    if (mount?.type === 'bind') {
      if (hostFs && !mount.readOnly) {
        const target = mount.name + change.path.slice(mount.destination.length);
        hostFs = change.node ? putNode(hostFs, target, change.node) : removeNode(hostFs, target);
      }
      continue;
    }
    if (mounts.some((m) => m.destination === change.path)) continue;
    layerChanged = true;
    layer.files = Object.fromEntries(
      Object.entries(layer.files).filter(
        ([key]) => key !== change.path && !key.startsWith(change.path + '/'),
      ),
    );
    if (change.node === undefined) {
      layer.removed = [...layer.removed.filter((p) => p !== change.path), change.path];
      layer.dirs = Object.fromEntries(
        Object.entries(layer.dirs).filter(([k]) => k !== change.path),
      );
    } else if (change.node.kind === 'file') {
      layer.files[change.path] = toLayerFile(change.node);
      layer.removed = layer.removed.filter((p) => p !== change.path);
    } else {
      layer.dirs[change.path] = withoutChildren(change.node);
      layer.removed = layer.removed.filter((p) => p !== change.path);
      for (const [name, child] of Object.entries(change.node.children)) {
        const sub: Change[] = [];
        diff(undefined, child, `${change.path}/${name}`, sub);
        for (const c of sub) {
          if (c.node?.kind === 'file') layer.files[c.path] = toLayerFile(c.node);
          else if (c.node?.kind === 'dir') layer.dirs[c.path] = withoutChildren(c.node);
        }
      }
    }
  }
  if (layerChanged) {
    current = {
      ...current,
      containers: current.containers.map((c) => (c.id === containerId ? { ...c, layer } : c)),
    };
  }
  return hostFs ? { world: current, host: hostFs } : { world: current };
}

/**
 * The files processes wrote into volume `name` (`sh -c '… > /var/lib/mysql/backup.sql'`), by path
 * relative to the volume's root, sorted. Not MySQL's own data files: the simulator models those by
 * meaning (`world.mysql`). Empty when the volume does not exist (removed with `down -v` or
 * `volume rm`: its files went with it).
 */
export function volumeFiles(world: DockerWorld, name: string): { path: string; file: LayerFile }[] {
  const volume = world.volumes.find((v) => v.name === name);
  return Object.entries(volume?.files ?? {})
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, file]) => ({ path, file }));
}

/**
 * The files in the volumes `container` mounts, by the absolute path a process in it sees
 * (`/var/lib/mysql/backup.sql`) and the volume that holds them. A volume mounted under another
 * mount's path is listed under its own mount.
 */
export function volumeFilesOf(
  world: DockerWorld,
  container: Container,
): { path: string; volume: string; file: LayerFile }[] {
  return container.config.mounts.flatMap((m) =>
    m.type === 'volume'
      ? volumeFiles(world, m.name).map(({ path, file }) => ({
          path: `${m.destination === '/' ? '' : m.destination}/${path}`,
          volume: m.name,
          file,
        }))
      : [],
  );
}

/** Reads a file inside the container (through its layer and mounts). */
export function readInContainer(
  world: DockerWorld,
  container: Container,
  path: string,
  host?: VirtualFS,
): FsNode | undefined {
  return nodeAt(containerView(world, container, host).fs, path);
}

export { mysqlStoreKey };
