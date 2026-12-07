/**
 * Pathname expansion (bash's globbing with the default options): `*`, `?` and `[…]` in the
 * unquoted part of a word match names in the filesystem, as the user running the shell sees it.
 *
 * - Listing a directory needs read permission, and going through one, search (x) permission. A
 *   folder the user cannot read matches nothing.
 * - A pattern that matches nothing stays as typed (no `nullglob`, no `failglob`): the command
 *   gets the asterisk literally. That is why `sudo du /root-only/*` fails: the user's shell
 *   expands the glob before `sudo` runs, and it cannot read the folder.
 * - `*` and `?` do not match a leading `.`; matches are sorted.
 */
import { canAccess, lookup } from './fs';
import type { ShellState } from './types';

/** Marks a character that came quoted (or escaped): it matches only itself. */
export const QUOTED = '\u0000';

/** Whether a pattern (with quoted characters marked) has an active glob character. */
export function hasGlob(pattern: string): boolean {
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === QUOTED) {
      i++;
      continue;
    }
    if (c === '*' || c === '?') return true;
    if (c === '[' && classEnd(pattern, i) !== -1) return true;
  }
  return false;
}

/** Index of the `]` that closes a bracket expression opened at `start`, or -1. */
function classEnd(pattern: string, start: number): number {
  let i = start + 1;
  if (pattern[i] === '!' || pattern[i] === '^') i++;
  if (pattern[i] === ']') i++;
  for (; i < pattern.length; i++) {
    if (pattern[i] === '/') return -1;
    if (pattern[i] === ']') return i;
  }
  return -1;
}

const escapeRegex = (c: string) => c.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');

/** One path component's pattern as a regular expression. */
function componentRegex(pattern: string): RegExp {
  let source = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i] ?? '';
    if (c === QUOTED) {
      source += escapeRegex(pattern[i + 1] ?? '');
      i++;
    } else if (c === '*') source += '[^/]*';
    else if (c === '?') source += '[^/]';
    else if (c === '[' && classEnd(pattern, i) !== -1) {
      const end = classEnd(pattern, i);
      let body = pattern.slice(i + 1, end);
      const negate = body.startsWith('!') || body.startsWith('^');
      if (negate) body = body.slice(1);
      source += `[${negate ? '^' : ''}${body.replace(/[\\\]]/g, '\\$&')}]`;
      i = end;
    } else source += escapeRegex(c);
  }
  return new RegExp(`^${source}$`);
}

/** The literal text of a pattern (its quoted marks removed). */
export function literal(pattern: string): string {
  let text = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i] ?? '';
    if (c === QUOTED) {
      text += pattern[i + 1] ?? '';
      i++;
    } else text += c;
  }
  return text;
}

/**
 * The paths a pattern matches, sorted, or `undefined` when it matches nothing (bash leaves the
 * word as typed). Relative patterns match relative paths.
 */
export function expandGlob(pattern: string, state: ShellState): string[] | undefined {
  const absolute = pattern.startsWith('/');
  const parts = pattern.split('/').filter((p, i) => p !== '' || i === 0);
  if (absolute) parts.shift();
  let candidates: string[] = [absolute ? '/' : ''];
  for (const [index, part] of parts.entries()) {
    const last = index === parts.length - 1;
    const next: string[] = [];
    for (const base of candidates) {
      const join = (name: string) =>
        base === '' ? name : base === '/' ? `/${name}` : `${base}/${name}`;
      if (!hasGlob(part)) {
        const path = join(literal(part));
        const found = lookup(state.fs, state.cwd, path, state.user);
        if (found.ok && (last || found.node.kind === 'dir')) next.push(path);
        continue;
      }
      const dir = lookup(state.fs, state.cwd, base === '' ? '.' : base, state.user);
      if (!dir.ok || dir.node.kind !== 'dir') continue;
      if (!canAccess(dir.node, state.user, 'r') || !canAccess(dir.node, state.user, 'x')) continue;
      const regex = componentRegex(part);
      const dotOk = literal(part).startsWith('.');
      for (const [name, node] of Object.entries(dir.node.children).sort(([a], [b]) =>
        a < b ? -1 : a > b ? 1 : 0,
      )) {
        if (name.startsWith('.') && !dotOk) continue;
        if (!regex.test(name)) continue;
        if (!last && node.kind !== 'dir') continue;
        next.push(join(name));
      }
    }
    candidates = next;
    if (candidates.length === 0) return undefined;
  }
  return candidates.length ? candidates : undefined;
}
