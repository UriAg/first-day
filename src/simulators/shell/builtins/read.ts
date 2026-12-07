import { canAccess, lookup, type FsError } from '../fs';
import type { ShellState } from '../types';

export type ReadError = FsError | 'EISDIR';

export const READ_ERROR_TEXT: Record<ReadError, string> = {
  ENOENT: 'No such file or directory',
  ENOTDIR: 'Not a directory',
  EACCES: 'Permission denied',
  EISDIR: 'Is a directory',
};

/** `size`: the file's real bytes when its content is a shorter stand-in (`FileNode.size`). */
export type ReadResult =
  { ok: true; content: string; size?: number } | { ok: false; error: ReadError };

/** Reads a file like open() + read() would: a directory opens but fails to read. */
export function readFile(state: ShellState, path: string): ReadResult {
  const found = lookup(state.fs, state.cwd, path, state.user);
  if (!found.ok) return found;
  if (!canAccess(found.node, state.user, 'r')) return { ok: false, error: 'EACCES' };
  if (found.node.kind === 'dir') return { ok: false, error: 'EISDIR' };
  const { content, size } = found.node;
  return size === undefined ? { ok: true, content } : { ok: true, content, size };
}
