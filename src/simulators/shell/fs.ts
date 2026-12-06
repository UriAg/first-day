/**
 * Virtual filesystem: creation, path resolution, permissions and pure updates.
 */
import type { DirNode, FileNode, FsNode, NodeMeta, VirtualFS } from './types';

/** Default mtime for nodes that do not declare one: December 3, 10:15 UTC. */
export const DEFAULT_MTIME = Date.UTC(2025, 11, 3, 10, 15);

/** Size `ls -l` reports for a directory (one ext4 block). */
export const DIR_SIZE = 4096;

/**
 * Normalizes a path lexically: resolves `.`, `..` and `//`. Relative paths start at `cwd`.
 * If `home` is set, it also expands a leading `~` and `~/...`.
 * To access files use `lookup`, which also checks that each component exists.
 */
export function normalizePath(path: string, cwd = '/', home?: string): string {
  let p = path;
  if (home !== undefined && (p === '~' || p.startsWith('~/'))) p = home + p.slice(1);
  const base = p.startsWith('/') ? [] : splitComponents(cwd);
  for (const comp of splitComponents(p)) {
    if (comp === '.') continue;
    if (comp === '..') base.pop();
    else base.push(comp);
  }
  return '/' + base.join('/');
}

function splitComponents(path: string): string[] {
  return path.split('/').filter((c) => c !== '');
}

/**
 * Creates an FS from absolute paths → content. Creates intermediate directories.
 * `dirs` creates empty directories. `meta` sets permissions, owner or date on created paths.
 * Throws if a path is not absolute or clashes with another (a file where a directory goes).
 */
export function createFS(
  files: Record<string, string>,
  dirs: string[] = [],
  meta: Record<string, NodeMeta> = {},
): VirtualFS {
  const root: DirNode = { kind: 'dir', children: {} };

  const ensureDir = (path: string): DirNode => {
    let current = root;
    for (const comp of splitComponents(path)) {
      const child = current.children[comp];
      if (child === undefined) {
        const created: DirNode = { kind: 'dir', children: {} };
        current.children[comp] = created;
        current = created;
      } else if (child.kind === 'dir') {
        current = child;
      } else {
        throw new Error(`createFS: '${path}' necesita que '${comp}' sea un directorio`);
      }
    }
    return current;
  };

  const absolute = (path: string): string => {
    if (!path.startsWith('/')) throw new Error(`createFS: la ruta '${path}' no es absoluta`);
    return normalizePath(path);
  };

  for (const dir of dirs) ensureDir(absolute(dir));

  for (const [rawPath, content] of Object.entries(files)) {
    const path = absolute(rawPath);
    const comps = splitComponents(path);
    const name = comps.pop();
    if (name === undefined) throw new Error('createFS: "/" no puede ser un archivo');
    const parent = ensureDir('/' + comps.join('/'));
    if (parent.children[name]?.kind === 'dir') {
      throw new Error(`createFS: '${path}' ya existe como directorio`);
    }
    parent.children[name] = { kind: 'file', content };
  }

  for (const [rawPath, nodeMeta] of Object.entries(meta)) {
    const path = absolute(rawPath);
    let node: FsNode = root;
    for (const comp of splitComponents(path)) {
      const next: FsNode | undefined = node.kind === 'dir' ? node.children[comp] : undefined;
      if (next === undefined) throw new Error(`createFS: meta para '${path}', que no existe`);
      node = next;
    }
    Object.assign(node, nodeMeta);
  }

  return { root };
}

export type FsError = 'ENOENT' | 'ENOTDIR' | 'EACCES';

export const FS_ERROR_TEXT: Record<FsError, string> = {
  ENOENT: 'No such file or directory',
  ENOTDIR: 'Not a directory',
  EACCES: 'Permission denied',
};

export type LookupResult = { ok: true; path: string; node: FsNode } | { ok: false; error: FsError };

/**
 * Resolves a path like the kernel would: walks each component, requires intermediate ones to
 * be directories with search (x) permission and applies `..` to the real directory.
 * Does not expand `~`: the tokenizer does that, like in bash.
 */
export function lookup(fs: VirtualFS, cwd: string, path: string, user: string): LookupResult {
  if (path === '') return { ok: false, error: 'ENOENT' };
  const stack: { name: string; node: FsNode }[] = [];
  const top = (): FsNode => stack[stack.length - 1]?.node ?? fs.root;

  const walk = (p: string, checkSearch: boolean): FsError | null => {
    for (const comp of p.split('/')) {
      const current = top();
      if (current.kind !== 'dir') return 'ENOTDIR';
      if (comp === '' || comp === '.') continue;
      if (checkSearch && !canAccess(current, user, 'x')) return 'EACCES';
      if (comp === '..') {
        stack.pop();
        continue;
      }
      const child = Object.hasOwn(current.children, comp) ? current.children[comp] : undefined;
      if (child === undefined) return 'ENOENT';
      stack.push({ name: comp, node: child });
    }
    return null;
  };

  // A relative path starts at the current directory, which is already open: like the kernel,
  // the permissions of its ancestors are not checked again.
  if (!path.startsWith('/')) {
    const error = walk(cwd, false);
    if (error !== null) return { ok: false, error };
  }
  const error = walk(path, true);
  if (error !== null) return { ok: false, error };
  return { ok: true, path: '/' + stack.map((s) => s.name).join('/'), node: top() };
}

/** Effective node permissions, as a number (e.g. 0o644). */
export function modeBits(node: FsNode): number {
  const fallback = node.kind === 'dir' ? '755' : '644';
  const parsed = parseInt(node.mode ?? fallback, 8);
  return Number.isNaN(parsed) ? parseInt(fallback, 8) : parsed;
}

export function ownerOf(node: FsNode): string {
  return node.owner ?? 'root';
}

export function groupOf(node: FsNode): string {
  return node.group ?? 'root';
}

export function mtimeOf(node: FsNode): number {
  return node.mtime ?? DEFAULT_MTIME;
}

/**
 * Can `user` read (r), write (w) or traverse/execute (x) the node?
 * root can do anything. Each user is assumed to belong only to the group with its own name.
 */
export function canAccess(node: FsNode, user: string, perm: 'r' | 'w' | 'x'): boolean {
  if (user === 'root') return true;
  const bits = modeBits(node);
  const shift = user === ownerOf(node) ? 6 : user === groupOf(node) ? 3 : 0;
  const mask = { r: 4, w: 2, x: 1 }[perm];
  return ((bits >> shift) & mask) !== 0;
}

/** Bytes of a text in UTF-8. */
export const byteLength = (text: string): number => new TextEncoder().encode(text).length;

/** Size in bytes (UTF-8) reported by `ls -l` (a stand-in's declared `size`, if it has one). */
export function sizeOf(node: FsNode): number {
  if (node.kind === 'dir') return DIR_SIZE;
  return node.size ?? byteLength(node.content);
}

/** 1 KiB blocks used on ext4 with 4 KiB blocks (what `total` adds up in `ls -l`). */
export function blocksOf(node: FsNode): number {
  return Math.ceil(sizeOf(node) / 4096) * 4;
}

/**
 * A new filesystem with `content` at `path` (directories created on the way, with `dirMeta`).
 * An existing file keeps its metadata unless `meta` replaces it. The given one is not touched.
 */
export function writeFile(
  fs: VirtualFS,
  path: string,
  content: string,
  meta: NodeMeta = {},
  dirMeta: NodeMeta = {},
  size?: number,
): VirtualFS {
  const comps = splitComponents(normalizePath(path));
  const write = (dir: DirNode, depth: number): DirNode => {
    const name = comps[depth] ?? '';
    const child = dir.children[name];
    if (depth === comps.length - 1) {
      const base: Partial<FileNode> = child?.kind === 'file' ? { ...child } : {};
      delete base.size;
      const node: FileNode = {
        ...base,
        ...meta,
        kind: 'file',
        content,
        ...(size !== undefined ? { size } : {}),
      };
      return { ...dir, children: { ...dir.children, [name]: node } };
    }
    const next: DirNode = child?.kind === 'dir' ? child : { kind: 'dir', children: {}, ...dirMeta };
    return { ...dir, children: { ...dir.children, [name]: write(next, depth + 1) } };
  };
  return { root: write(fs.root, 0) };
}

/** A new filesystem without the node at `path` (unchanged if it does not exist). */
export function removeNode(fs: VirtualFS, path: string): VirtualFS {
  const comps = splitComponents(normalizePath(path));
  const remove = (dir: DirNode, depth: number): DirNode => {
    const name = comps[depth] ?? '';
    const child = dir.children[name];
    if (!child) return dir;
    if (depth === comps.length - 1) {
      const children = without(dir.children, name);
      return { ...dir, children };
    }
    if (child.kind !== 'dir') return dir;
    return { ...dir, children: { ...dir.children, [name]: remove(child, depth + 1) } };
  };
  return comps.length ? { root: remove(fs.root, 0) } : fs;
}

/**
 * Every node under a directory, by path relative to it (`src/main.ts`), directories included
 * (without content). Missing or not a directory: empty.
 */
export function walk(fs: VirtualFS, dir: string): { path: string; node: FsNode }[] {
  let node: FsNode | undefined = fs.root;
  for (const comp of splitComponents(normalizePath(dir))) {
    node = node?.kind === 'dir' ? node.children[comp] : undefined;
  }
  const result: { path: string; node: FsNode }[] = [];
  const visit = (d: DirNode, prefix: string) => {
    for (const name of Object.keys(d.children).sort()) {
      const child = d.children[name] as FsNode;
      const path = prefix ? `${prefix}/${name}` : name;
      result.push({ path, node: child });
      if (child.kind === 'dir') visit(child, path);
    }
  };
  if (node?.kind === 'dir') visit(node, '');
  return result;
}

/** A copy of `record` without `key`. */
export function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
}

/** Puts `node` at `path` (a new filesystem; directories on the way are created). */
export function putNode(fs: VirtualFS, path: string, node: FsNode): VirtualFS {
  const comps = splitComponents(normalizePath(path));
  if (comps.length === 0) return node.kind === 'dir' ? { root: node } : fs;
  const put = (dir: DirNode, depth: number): DirNode => {
    const name = comps[depth] ?? '';
    if (depth === comps.length - 1) return { ...dir, children: { ...dir.children, [name]: node } };
    const child = dir.children[name];
    const next: DirNode = child?.kind === 'dir' ? child : { kind: 'dir', children: {} };
    return { ...dir, children: { ...dir.children, [name]: put(next, depth + 1) } };
  };
  return { root: put(fs.root, 0) };
}

/** The node at an absolute path, without permission checks (for the simulators). */
export function nodeAt(fs: VirtualFS, path: string): FsNode | undefined {
  let node: FsNode | undefined = fs.root;
  for (const comp of splitComponents(normalizePath(path))) {
    node =
      node?.kind === 'dir' && Object.hasOwn(node.children, comp) ? node.children[comp] : undefined;
  }
  return node;
}

/** The parent directory of an absolute path (`/` for `/x`). */
export function parentPath(path: string): string {
  const comps = splitComponents(normalizePath(path));
  comps.pop();
  return '/' + comps.join('/');
}

/** The last component of a path. */
export function baseName(path: string): string {
  return splitComponents(normalizePath(path)).pop() ?? '/';
}
