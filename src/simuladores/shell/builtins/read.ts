import { canAccess, lookup, type FsError } from '../fs';
import type { ShellState } from '../types';

export type ReadError = FsError | 'EISDIR';

export const READ_ERROR_TEXT: Record<ReadError, string> = {
  ENOENT: 'No such file or directory',
  ENOTDIR: 'Not a directory',
  EACCES: 'Permission denied',
  EISDIR: 'Is a directory',
};

export type ReadResult = { ok: true; content: string } | { ok: false; error: ReadError };

/** Lee un archivo como lo haría open() + read(): un directorio se abre pero falla al leer. */
export function readFile(state: ShellState, path: string): ReadResult {
  const found = lookup(state.fs, state.cwd, path, state.user);
  if (!found.ok) return found;
  if (!canAccess(found.node, state.user, 'r')) return { ok: false, error: 'EACCES' };
  if (found.node.kind === 'dir') return { ok: false, error: 'EISDIR' };
  return { ok: true, content: found.node.content };
}
