/**
 * Traducción de las expresiones regulares de grep (BRE, ERE y -F) a RegExp de JavaScript.
 *
 * Cubre lo que se usa en la práctica: `.`, `*`, `^`, `$`, `[...]` con clases POSIX
 * (`[[:digit:]]`), y en BRE los operadores con barra (`\+`, `\?`, `\|`, `\(…\)`, `\{n,m\}`),
 * más `\<`, `\>`, `\w`, `\s` y backreferences. Lo que no se puede traducir con confianza
 * (`[[.x.]]`, `[[=x=]]`) devuelve un error en vez de buscar otra cosa.
 */

export type RegexSyntax = 'basic' | 'extended' | 'fixed';

export type RegexResult =
  | { ok: true; source: string }
  | { ok: false; grepError: string }
  | { ok: false; unsupported: string };

const JS_SPECIAL = /[.*+?^${}()|[\]\\/]/g;

export function escapeLiteral(text: string): string {
  return text.replace(JS_SPECIAL, '\\$&');
}

const POSIX_CLASSES: Record<string, string> = {
  alpha: 'a-zA-Z',
  digit: '0-9',
  alnum: 'a-zA-Z0-9',
  upper: 'A-Z',
  lower: 'a-z',
  space: ' \\t\\n\\r\\f\\v',
  blank: ' \\t',
  punct: '!-\\/:-@\\[-`{-~',
  xdigit: '0-9A-Fa-f',
  cntrl: '\\x00-\\x1f\\x7f',
  print: '\\x20-\\x7e',
  graph: '\\x21-\\x7e',
};

const UNMATCHED_BRACKET = 'Unmatched [, [^, [:, [., or [=';

type BracketResult = { ok: true; out: string; next: number } | Exclude<RegexResult, { ok: true }>;

/** Traduce una expresión entre corchetes que empieza en `pattern[start] === '['`. */
function convertBracket(pattern: string, start: number): BracketResult {
  let j = start + 1;
  let out = '[';
  if (pattern[j] === '^') {
    out += '^';
    j++;
  }
  if (pattern[j] === ']') {
    out += '\\]';
    j++;
  }
  while (j < pattern.length) {
    const c = pattern[j] ?? '';
    if (c === ']') return { ok: true, out: out + ']', next: j + 1 };
    if (c === '[' && pattern[j + 1] === ':') {
      const end = pattern.indexOf(':]', j + 2);
      if (end === -1) return { ok: false, grepError: UNMATCHED_BRACKET };
      const name = pattern.slice(j + 2, end);
      const cls = POSIX_CLASSES[name];
      if (cls === undefined) return { ok: false, grepError: 'Invalid character class name' };
      out += cls;
      j = end + 2;
      continue;
    }
    if (c === '[' && (pattern[j + 1] === '.' || pattern[j + 1] === '=')) {
      return {
        ok: false,
        unsupported: `grep: las expresiones [${pattern[j + 1]}...${pattern[j + 1]}] todavía no están disponibles`,
      };
    }
    // Dentro de corchetes, POSIX toma la barra y el corchete como literales.
    if (c === '\\' || c === '[') out += '\\' + c;
    else out += c;
    j++;
  }
  return { ok: false, grepError: UNMATCHED_BRACKET };
}

export function toJsSource(pattern: string, syntax: RegexSyntax): RegexResult {
  if (syntax === 'fixed') return { ok: true, source: escapeLiteral(pattern) };
  const basic = syntax === 'basic';
  let out = '';
  // En BRE, `*` al principio (o después de `^`, `\(` o `\|`) es literal.
  let atStart = true;
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i] ?? '';

    if (c === '\\') {
      const n = pattern[i + 1];
      if (n === undefined) return { ok: false, grepError: 'Trailing backslash' };
      i += 2;
      if (basic && '(|'.includes(n)) {
        out += n;
        atStart = true;
        continue;
      }
      atStart = false;
      if (basic && '){}+?'.includes(n)) out += n;
      else if (n === '<' || n === '>') out += '\\b';
      else if ('wWsSbB'.includes(n) || /[1-9]/.test(n)) out += '\\' + n;
      else out += escapeLiteral(n);
      continue;
    }

    if (c === '[') {
      const bracket = convertBracket(pattern, i);
      if (!bracket.ok) return bracket;
      out += bracket.out;
      i = bracket.next;
      atStart = false;
      continue;
    }

    if (c === '^') {
      out += atStart || !basic ? '^' : '\\^';
      i++;
      continue;
    }

    if (c === '$') {
      const rest = pattern.slice(i + 1);
      const anchor = !basic || rest === '' || rest.startsWith('\\)') || rest.startsWith('\\|');
      out += anchor ? '$' : '\\$';
      i++;
      atStart = false;
      continue;
    }

    if (c === '*' && atStart) {
      out += '\\*';
      i++;
      atStart = false;
      continue;
    }

    if (basic && '+?|(){}'.includes(c)) out += '\\' + c;
    else if (!basic && '()|'.includes(c)) {
      out += c;
      i++;
      atStart = c !== ')';
      continue;
    } else if ('.*+?{}'.includes(c)) out += c;
    else out += escapeLiteral(c);
    i++;
    atStart = false;
  }
  return { ok: true, source: out };
}
