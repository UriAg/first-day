/**
 * Expansión de palabras al momento de ejecutar: `~`, `$VAR` y división en campos (word splitting)
 * de las variables sin comillas, como bash con el IFS por defecto.
 */
import { unsupported, type ParseError, type Word } from './tokenizer';
import type { ShellState } from './types';

export type ExpandResult = { ok: true; fields: string[] } | { ok: false; error: ParseError };

const IFS = /[ \t\n]+/;

function tildeValue(user: string, state: ShellState): string | null {
  if (user === '') return state.env['HOME'] ?? state.home;
  if (user === state.user) return state.home;
  if (user === 'root') return '/root';
  return null;
}

export function expandWord(word: Word, state: ShellState): ExpandResult {
  const fields: string[] = [];
  let current = '';
  let started = false;

  const close = () => {
    if (started) fields.push(current);
    current = '';
    started = false;
  };

  for (const segment of word.segments) {
    if (segment.kind === 'tilde') {
      current += tildeValue(segment.user, state) ?? '~' + segment.user;
      started = true;
      continue;
    }
    if (segment.kind === 'text') {
      current += segment.text;
      started = true;
      continue;
    }
    const value = state.env[segment.name] ?? '';
    if (segment.quoted) {
      current += value;
      started = true;
      continue;
    }
    if (/[*?[]/.test(value)) {
      // bash haría pathname expansion sobre el resultado: no lo simulamos.
      return {
        ok: false,
        error: unsupported(
          `$${segment.name} contiene comodines (*, ?, [) y su expansión todavía no está disponible; usá "$${segment.name}"`,
        ),
      };
    }
    const pieces = value.split(IFS);
    pieces.forEach((piece, index) => {
      if (index > 0) close();
      if (piece !== '') {
        current += piece;
        started = true;
      }
    });
  }
  close();
  return { ok: true, fields };
}

export function expandWords(words: Word[], state: ShellState): ExpandResult {
  const fields: string[] = [];
  for (const word of words) {
    const result = expandWord(word, state);
    if (!result.ok) return result;
    fields.push(...result.fields);
  }
  return { ok: true, fields };
}
