/**
 * Filesystem virtual: creación, resolución de rutas y permisos. Solo lectura en B1.
 */
import type { DirNode, FsNode, NodeMeta, VirtualFS } from './types';

/** mtime por defecto de los nodos que no declaran uno: 3 de diciembre, 10:15 UTC. */
export const DEFAULT_MTIME = Date.UTC(2025, 11, 3, 10, 15);

/** Tamaño que reporta `ls -l` para un directorio (un bloque de ext4). */
export const DIR_SIZE = 4096;

/**
 * Normaliza una ruta de forma léxica: resuelve `.`, `..` y `//`. Si es relativa, parte de `cwd`.
 * Si `home` está definido, también expande `~` y `~/...` al principio.
 * Para acceder a archivos usá `lookup`, que además verifica que cada componente exista.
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
 * Crea un FS a partir de rutas absolutas → contenido. Crea directorios intermedios.
 * `dirs` crea directorios vacíos. `meta` asigna permisos, dueño o fecha a rutas ya creadas.
 * Lanza un Error si una ruta no es absoluta o choca con otra (archivo donde va un directorio).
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
 * Resuelve una ruta como lo haría el kernel: recorre cada componente, exige que los intermedios
 * sean directorios con permiso de búsqueda (x) y trata `..` sobre el directorio real.
 * No expande `~`: eso lo hace el tokenizer, igual que en bash.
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

  // Una ruta relativa parte del directorio actual, que ya está abierto: como en el kernel, no se
  // vuelven a chequear los permisos de sus ancestros.
  if (!path.startsWith('/')) {
    const error = walk(cwd, false);
    if (error !== null) return { ok: false, error };
  }
  const error = walk(path, true);
  if (error !== null) return { ok: false, error };
  return { ok: true, path: '/' + stack.map((s) => s.name).join('/'), node: top() };
}

/** Permisos efectivos del nodo, como número (p. ej. 0o644). */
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
 * ¿Puede `user` leer (r), escribir (w) o atravesar/ejecutar (x) el nodo?
 * root puede todo. Se asume que cada usuario pertenece solo al grupo con su mismo nombre.
 */
export function canAccess(node: FsNode, user: string, perm: 'r' | 'w' | 'x'): boolean {
  if (user === 'root') return true;
  const bits = modeBits(node);
  const shift = user === ownerOf(node) ? 6 : user === groupOf(node) ? 3 : 0;
  const mask = { r: 4, w: 2, x: 1 }[perm];
  return ((bits >> shift) & mask) !== 0;
}

/** Tamaño en bytes (UTF-8) que reporta `ls -l`. */
export function sizeOf(node: FsNode): number {
  return node.kind === 'dir' ? DIR_SIZE : new TextEncoder().encode(node.content).length;
}

/** Bloques de 1 KiB ocupados en un ext4 con bloques de 4 KiB (lo que suma `total` en `ls -l`). */
export function blocksOf(node: FsNode): number {
  return Math.ceil(sizeOf(node) / 4096) * 4;
}
