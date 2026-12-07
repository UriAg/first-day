/**
 * Word expansion at execution time: `~`, `$VAR`, word splitting of unquoted variables (bash's
 * default IFS) and pathname expansion of unquoted `*`, `?` and `[…]` (see `glob.ts`).
 */
import { QUOTED, expandGlob, hasGlob, literal } from './glob';
import { unsupported, type ParseError, type Word } from './tokenizer';
import type { ShellState } from './types';

export type ExpandResult = { ok: true; fields: string[] } | { ok: false; error: ParseError };

/** Runs the line of a `$(…)` and returns its standard output. */
export type Substitute = (line: string) => string;

/** A variable's value: the session's shell variables first, then the environment. */
export function variable(state: ShellState, name: string): string | undefined {
  return state.locals?.[name] ?? state.env[name];
}

const IFS = /[ \t\n]+/;

function tildeValue(user: string, state: ShellState): string | null {
  if (user === '') return state.env['HOME'] ?? state.home;
  if (user === state.user) return state.home;
  if (user === 'root') return '/root';
  return null;
}

/** Text that matches only itself in a glob pattern (a slash is never a glob character). */
const quote = (text: string): string => [...text].map((c) => (c === '/' ? c : QUOTED + c)).join('');

export function expandWord(word: Word, state: ShellState, substitute?: Substitute): ExpandResult {
  const fields: string[] = [];
  // The field as a glob pattern: unquoted text is active, the rest is marked as quoted.
  let current = '';
  let started = false;

  const close = () => {
    if (started) {
      const matches = hasGlob(current) ? expandGlob(current, state) : undefined;
      if (matches) fields.push(...matches);
      else fields.push(literal(current));
    }
    current = '';
    started = false;
  };

  for (const segment of word.segments) {
    if (segment.kind === 'tilde') {
      current += quote(tildeValue(segment.user, state) ?? '~' + segment.user);
      started = true;
      continue;
    }
    if (segment.kind === 'text') {
      current += segment.quoted ? quote(segment.text) : segment.text;
      started = true;
      continue;
    }
    let value: string;
    if (segment.kind === 'subst') {
      // Command substitution: the output without its trailing newlines.
      if (!substitute)
        return {
          ok: false,
          error: unsupported('la sustitución de comandos no está disponible acá'),
        };
      value = substitute(segment.line).replace(/\n+$/, '');
    } else {
      // `$?`: the exit code of the last command (a number, so it never splits).
      value =
        segment.name === '?' ? String(state.lastExit ?? 0) : (variable(state, segment.name) ?? '');
    }
    if (segment.quoted) {
      current += quote(value);
      started = true;
      continue;
    }
    const pieces = value.split(IFS);
    pieces.forEach((piece, index) => {
      if (index > 0) close();
      if (piece !== '') {
        // An unquoted expansion's text is a pattern too (bash globs $x when x='*').
        current += piece;
        started = true;
      }
    });
  }
  close();
  return { ok: true, fields };
}

export function expandWords(
  words: Word[],
  state: ShellState,
  substitute?: Substitute,
): ExpandResult {
  const fields: string[] = [];
  for (const word of words) {
    const result = expandWord(word, state, substitute);
    if (!result.ok) return result;
    fields.push(...result.fields);
  }
  return { ok: true, fields };
}
