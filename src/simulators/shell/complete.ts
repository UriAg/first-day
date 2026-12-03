/**
 * Tab completion helpers shared by every shell (the notebook's, the server's, a container's):
 * the word at the cursor, the common prefix of the candidates and paths of the filesystem.
 */
import { lookup } from './fs';
import type { ShellState } from './types';

export interface Completion {
  /** Text that replaces the word being completed (the common prefix of the candidates). */
  word: string;
  /** Whether there was a single candidate: the completion is final (a space or `/` follows). */
  unique: boolean;
  /** Every candidate, for the list shown on the second Tab. */
  candidates: string[];
}

/** Separators after which a new command starts. */
export const COMMAND_SEPARATORS = new Set(['|', '||', '&&', ';']);

function commonPrefix(words: string[]): string {
  if (words.length === 0) return '';
  let prefix = words[0] ?? '';
  for (const w of words.slice(1)) {
    while (!w.startsWith(prefix)) prefix = prefix.slice(0, -1);
  }
  return prefix;
}

export function finish(word: string, candidates: string[]): Completion | null {
  const matches = [...new Set(candidates.filter((c) => c.startsWith(word)))].sort();
  if (matches.length === 0) return null;
  const unique = matches.length === 1;
  return {
    word: unique ? (matches[0] ?? word) : commonPrefix(matches),
    unique,
    candidates: matches,
  };
}

/** Paths in the shell's filesystem. Directories end in `/`. */
export function completePath(
  state: ShellState,
  word: string,
  dirsOnly: boolean,
): Completion | null {
  const slash = word.lastIndexOf('/');
  const dirPart = slash === -1 ? '' : word.slice(0, slash + 1);
  const namePart = word.slice(slash + 1);
  const expanded = dirPart.startsWith('~') ? state.home + dirPart.slice(1) : dirPart;
  const found = lookup(state.fs, state.cwd, expanded === '' ? '.' : expanded, state.user);
  if (!found.ok || found.node.kind !== 'dir') return null;
  const names = Object.entries(found.node.children)
    .filter(
      ([name]) => name.startsWith(namePart) && (namePart.startsWith('.') || !name.startsWith('.')),
    )
    .filter(([, node]) => !dirsOnly || node.kind === 'dir')
    .map(([name, node]) => dirPart + name + (node.kind === 'dir' ? '/' : ''));
  const result = finish(word, names);
  // A single directory is not final: you keep typing inside it, with no space.
  if (result?.unique && result.word.endsWith('/')) return { ...result, unique: false };
  return result;
}

/** Words of the current command, without quotes handling beyond plain splitting. */
export function splitWords(before: string): { words: string[]; current: string } {
  const tokens = before.split(/\s+/);
  const current = tokens.pop() ?? '';
  let words = tokens.filter((t) => t !== '');
  const lastSeparator = words.findLastIndex((t) => COMMAND_SEPARATORS.has(t));
  words = words.slice(lastSeparator + 1);
  return { words, current };
}
