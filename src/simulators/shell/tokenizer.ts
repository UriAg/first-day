/**
 * Tokenizer and parser for a command line, with the bash syntax the simulator supports:
 * words, single and double quotes, `\`, `|`, `&&`, `;`, `~`, `$VAR`, `${VAR}` and the usual
 * redirections (`<`, `>`, `>>`, `2>`, `2>>`, `&>`, `&>>`, `2>&1`, `>&2`).
 *
 * What bash understands but the simulator does not yet (redirections, `||`, globs, subshells…)
 * is NOT interpreted some other way: parsing fails with an honest simulator message.
 * Variable expansion happens later, when each command runs (see expand.ts), because in bash
 * `cd /x && echo $PWD` expands `$PWD` only when `echo` runs.
 */

export type Segment =
  | { kind: 'text'; text: string; quoted: boolean }
  | { kind: 'var'; name: string; quoted: boolean }
  | { kind: 'tilde'; user: string }
  /** `$(command)`: replaced by the command's output when the word is expanded. */
  | { kind: 'subst'; line: string; quoted: boolean };

export interface Word {
  segments: Segment[];
}

export type Operator = '|' | '&&' | ';';

/** A redirection to or from a file: it takes the next word as its target. */
export type FileRedirectOp = '<' | '>' | '>>' | '2>' | '2>>' | '&>' | '&>>';
/** A descriptor copy: `2>&1` (stderr goes where stdout goes) or `>&2` (the other way). */
export type DupRedirectOp = '2>&1' | '>&2';
export type RedirectOp = FileRedirectOp | DupRedirectOp;

export type Token =
  | { type: 'word'; word: Word }
  | { type: 'op'; op: Operator }
  | { type: 'redirect'; redirect: RedirectOp };

/**
 * A redirection, in the order written: bash applies them left to right before the command runs
 * (`> f 2>&1` sends both to `f`; `2>&1 > f` sends stderr where stdout was before).
 */
export type Redirect = { op: FileRedirectOp; target: Word } | { op: DupRedirectOp };

/** `NAME=value` before the command (or alone: a shell variable). */
export interface Assignment {
  name: string;
  value: Word;
}

export interface SimpleCommand {
  words: Word[];
  /** It has a `2>&1` (also listed in `redirects`, where its position matters). */
  mergeStderr?: boolean;
  /** Redirections in the order written: bash applies them left to right before running. */
  redirects?: Redirect[];
  assignments?: Assignment[];
}

export interface Pipeline {
  commands: SimpleCommand[];
}

export interface ListItem {
  /** Connector with the previous command: `null` for the first one. */
  connector: '&&' | ';' | null;
  pipeline: Pipeline;
}

export interface ParseError {
  message: string;
  exitCode: number;
}

export type TokenizeResult = { ok: true; tokens: Token[] } | { ok: false; error: ParseError };
export type ParseResult = { ok: true; items: ListItem[] } | { ok: false; error: ParseError };

/** Simulator message (not bash's) for something bash does support. Exit 2. */
export function unsupported(what: string): ParseError {
  return { message: `simulador: ${what}`, exitCode: 2 };
}

function syntaxError(token: string): ParseError {
  return { message: `bash: syntax error near unexpected token \`${token}'`, exitCode: 2 };
}

const MSG = {
  redirect:
    'esa redirección todavía no está disponible; funcionan <, >, >>, 2>, 2>>, &>, 2>&1 y >&2',
  loneRedirect: 'una redirección sin comando todavía no está disponible',
  or: 'el operador || todavía no está disponible; usá && o ;',
  background: 'ejecutar en segundo plano (&) todavía no está disponible',
  subshell:
    'las subshells y la sustitución de comandos con comillas invertidas todavía no están disponibles; probá con $(comando)',
  substitution: 'falta cerrar el $( … ); en esta terminal cada comando va en una sola línea',
  glob: "los comodines (*, ?, [...]) todavía no están disponibles; si querés el carácter literal, ponelo entre comillas: 'texto*'",
  brace: 'la expansión de llaves ({a,b}) todavía no está disponible',
  history:
    'la expansión del historial (!) todavía no está disponible; si querés el carácter literal, ponelo entre comillas simples',
  special: (p: string) => `la variable especial ${p} todavía no está disponible`,
  paramOp: (p: string) => `la expansión \${${p}} todavía no está disponible; usá \${NOMBRE}`,
  ansiC: "las comillas $'...' todavía no están disponibles",
  negation: 'negar un comando con ! todavía no está disponible',
  quote: (q: string) =>
    `falta cerrar las comillas (${q}); en esta terminal cada comando va en una sola línea`,
  continuation: 'la línea termina en \\; en esta terminal cada comando va en una sola línea',
  incomplete: (op: string) => `el comando quedó incompleto: falta un comando después de '${op}'`,
  brace_open: 'falta cerrar la llave de ${...}',
} as const;

const NAME_START = /[A-Za-z_]/;
const NAME_CHAR = /[A-Za-z0-9_]/;
const SPECIAL_PARAMS = '?$!#@*-0123456789';
const BLANK = /[ \t\n]/;
/** Characters that end an unquoted word. */
const META = /[ \t\n|&;<>()]/;
const TILDE_USER = /^[A-Za-z0-9._-]*$/;

class Unsupported extends Error {
  constructor(public readonly parseError: ParseError) {
    super(parseError.message);
  }
}

/** Splits a line into words and operators. */
export function tokenize(line: string): TokenizeResult {
  try {
    return { ok: true, tokens: tokenizeOrThrow(line) };
  } catch (e) {
    if (e instanceof Unsupported) return { ok: false, error: e.parseError };
    throw e;
  }
}

function tokenizeOrThrow(line: string): Token[] {
  const tokens: Token[] = [];
  let segments: Segment[] | null = null;
  let i = 0;

  const fail = (error: ParseError): never => {
    throw new Unsupported(error);
  };

  const pushText = (text: string, quoted: boolean) => {
    segments ??= [];
    const last = segments[segments.length - 1];
    if (last?.kind === 'text' && last.quoted === quoted) last.text += text;
    else segments.push({ kind: 'text', text, quoted });
  };

  const endWord = () => {
    if (segments === null) return;
    checkPatterns(segments, fail);
    tokens.push({ type: 'word', word: { segments } });
    segments = null;
  };

  /** Reads `$...` starting at line[i] === '$'. Returns the new index. */
  const readDollar = (quoted: boolean): void => {
    const next = line[i + 1];
    if (next === undefined || (quoted && next === '"')) {
      pushText('$', quoted);
      i += 1;
      return;
    }
    if (next === '{') {
      const close = line.indexOf('}', i + 2);
      if (close === -1) fail(unsupported(MSG.brace_open));
      const inner = line.slice(i + 2, close);
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(inner)) {
        segments ??= [];
        segments.push({ kind: 'var', name: inner, quoted });
        i = close + 1;
        return;
      }
      if (inner === '?') {
        segments ??= [];
        segments.push({ kind: 'var', name: '?', quoted });
        i = close + 1;
        return;
      }
      if (inner.length === 1 && SPECIAL_PARAMS.includes(inner)) {
        fail(unsupported(MSG.special('$' + inner)));
      }
      fail(unsupported(MSG.paramOp(inner)));
    }
    if (next === '(') {
      if (line[i + 2] === '(') fail(unsupported(MSG.subshell));
      const close = matchingParen(line, i + 2);
      if (close === -1) fail(unsupported(MSG.substitution));
      segments ??= [];
      segments.push({ kind: 'subst', line: line.slice(i + 2, close), quoted });
      i = close + 1;
      return;
    }
    if (next === '?') {
      segments ??= [];
      segments.push({ kind: 'var', name: '?', quoted });
      i += 2;
      return;
    }
    if (SPECIAL_PARAMS.includes(next)) fail(unsupported(MSG.special('$' + next)));
    if (!quoted && next === "'") fail(unsupported(MSG.ansiC));
    if (!quoted && next === '"') {
      // $"..." is locale translation; without catalogs, it equals "...".
      i += 1;
      return;
    }
    if (NAME_START.test(next)) {
      let j = i + 1;
      while (j < line.length && NAME_CHAR.test(line[j] ?? '')) j++;
      segments ??= [];
      segments.push({ kind: 'var', name: line.slice(i + 1, j), quoted });
      i = j;
      return;
    }
    pushText('$', quoted);
    i += 1;
  };

  /** `!` triggers history expansion except before a blank, `=`, `(` or the end. */
  const checkBang = () => {
    const next = line[i + 1];
    if (next !== undefined && !BLANK.test(next) && next !== '=' && next !== '(') {
      fail(unsupported(MSG.history));
    }
  };

  while (i < line.length) {
    const c = line[i] ?? '';

    if (BLANK.test(c)) {
      endWord();
      i++;
      continue;
    }

    if (c === '#' && segments === null) break; // comment

    if (c === "'") {
      const close = line.indexOf("'", i + 1);
      if (close === -1) fail(unsupported(MSG.quote("'")));
      pushText(line.slice(i + 1, close), true);
      i = close + 1;
      continue;
    }

    if (c === '"') {
      pushText('', true);
      i++;
      for (;;) {
        const d = line[i];
        if (d === undefined) fail(unsupported(MSG.quote('"')));
        if (d === '"') {
          i++;
          break;
        }
        if (d === '\\') {
          const e = line[i + 1];
          if (e === undefined) fail(unsupported(MSG.quote('"')));
          if (e === '$' || e === '`' || e === '"' || e === '\\' || e === '\n') {
            pushText(e ?? '', true);
          } else {
            pushText('\\' + (e ?? ''), true);
          }
          i += 2;
          continue;
        }
        if (d === '$') {
          readDollar(true);
          continue;
        }
        if (d === '`') fail(unsupported(MSG.subshell));
        if (d === '!') checkBang();
        pushText(d ?? '', true);
        i++;
      }
      continue;
    }

    if (c === '\\') {
      const e = line[i + 1];
      if (e === undefined) fail(unsupported(MSG.continuation));
      pushText(e ?? '', true);
      i += 2;
      continue;
    }

    if (c === '$') {
      readDollar(false);
      continue;
    }

    if (c === '`') fail(unsupported(MSG.subshell));
    if (c === '(' || c === ')') fail(unsupported(MSG.subshell));
    if (c === '&' && line[i + 1] === '>') {
      // `&>file` and `&>>file`: stdout and stderr to the same file.
      endWord();
      const append = line[i + 2] === '>';
      if (line[i + (append ? 3 : 2)] === '&') fail(unsupported(MSG.redirect));
      tokens.push({ type: 'redirect', redirect: append ? '&>>' : '&>' });
      i += append ? 3 : 2;
      continue;
    }
    if (c === '<' || c === '>') {
      // A number glued before it is the descriptor (`2>file`), not a word.
      const fd: string | null = segments !== null && isDigits(segments) ? fdOf(segments) : null;
      if (fd !== null && fd !== '1' && fd !== '2' && !(fd === '0' && c === '<')) {
        fail(unsupported(MSG.redirect));
      }
      const after = line[i + 1];
      if (c === '<') {
        // `<<`, `<<<`, `<&`, `<(` and `<>` are not simulated.
        if (after === '<' || after === '&' || after === '(' || after === '>') {
          fail(unsupported(MSG.redirect));
        }
        if (fd !== null && fd !== '0') fail(unsupported(MSG.redirect));
        segments = fd !== null ? null : segments;
        endWord();
        tokens.push({ type: 'redirect', redirect: '<' });
        i++;
        continue;
      }
      if (after === '&') {
        // `2>&1` and `>&2` / `1>&2`; other descriptor copies are not simulated.
        const target = line[i + 2];
        const end = line[i + 3];
        const ends = end === undefined || META.test(end);
        if (fd === '2' && target === '1' && ends) {
          segments = null;
          tokens.push({ type: 'redirect', redirect: '2>&1' });
          i += 3;
          continue;
        }
        if ((fd === null || fd === '1') && target === '2' && ends) {
          segments = fd !== null ? null : segments;
          endWord();
          tokens.push({ type: 'redirect', redirect: '>&2' });
          i += 3;
          continue;
        }
        fail(unsupported(MSG.redirect));
      }
      if (after === '(' || after === '|') fail(unsupported(MSG.redirect));
      const append = after === '>';
      if (append && (line[i + 2] === '>' || line[i + 2] === '&')) fail(unsupported(MSG.redirect));
      segments = fd !== null ? null : segments;
      endWord();
      const op: RedirectOp = fd === '2' ? (append ? '2>>' : '2>') : append ? '>>' : '>';
      tokens.push({ type: 'redirect', redirect: op });
      i += append ? 2 : 1;
      continue;
    }

    if (c === '|') {
      if (line[i + 1] === '|') fail(unsupported(MSG.or));
      endWord();
      tokens.push({ type: 'op', op: '|' });
      i++;
      continue;
    }

    if (c === '&') {
      if (line[i + 1] !== '&') fail(unsupported(MSG.background));
      endWord();
      tokens.push({ type: 'op', op: '&&' });
      i += 2;
      continue;
    }

    if (c === ';') {
      if (line[i + 1] === ';') fail(syntaxError(';;'));
      endWord();
      tokens.push({ type: 'op', op: ';' });
      i++;
      continue;
    }

    if (c === '~' && segments === null) {
      let j = i + 1;
      while (j < line.length && !META.test(line[j] ?? '') && line[j] !== '/') j++;
      const user = line.slice(i + 1, j);
      if (TILDE_USER.test(user)) {
        segments = [{ kind: 'tilde', user }];
        i = j;
        continue;
      }
    }

    if (c === '!') checkBang();
    pushText(c, false);
    i++;
  }

  endWord();
  return tokens;
}

/** The descriptor a word of digits names (`2` in `2>file`). */
function fdOf(segments: Segment[]): string {
  const [only] = segments;
  return only?.kind === 'text' ? only.text : '';
}

/** The word read so far is an unquoted number (a file descriptor before a redirection). */
function isDigits(segments: Segment[]): boolean {
  const [only, ...rest] = segments;
  return rest.length === 0 && only?.kind === 'text' && !only.quoted && /^\d+$/.test(only.text);
}

/** Index of the `)` that closes a `$(` whose content starts at `start`, or -1. */
function matchingParen(line: string, start: number): number {
  let depth = 1;
  let quote: string | null = null;
  for (let j = start; j < line.length; j++) {
    const ch = line[j];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return j;
  }
  return -1;
}

/**
 * Detects globs and braces in the unquoted part of a word. Quoted characters are replaced by a
 * marker, so `'*'` or `a','b` do not count.
 */
function checkPatterns(segments: Segment[], fail: (e: ParseError) => never): void {
  const unquoted = segments.map((s) => (s.kind === 'text' && !s.quoted ? s.text : '\0')).join('');
  if (/[*?]/.test(unquoted) || /\[[^\]]*\]/.test(unquoted)) fail(unsupported(MSG.glob));
  if (/\{[^{}]*(,|\.\.)[^{}]*\}/.test(unquoted)) fail(unsupported(MSG.brace));
}

/** Builds the pipeline list and validates the syntax before running anything (like bash). */
export function parse(line: string): ParseResult {
  const tokenized = tokenize(line);
  if (!tokenized.ok) return tokenized;

  const items: ListItem[] = [];
  let connector: ListItem['connector'] = null;
  let commands: SimpleCommand[] = [];
  let words: Word[] = [];
  let mergeStderr = false;
  let redirects: Redirect[] = [];
  let assignments: Assignment[] = [];
  let lastOp: Operator | null = null;
  const command = (): SimpleCommand => ({
    words,
    ...(mergeStderr ? { mergeStderr } : {}),
    ...(redirects.length ? { redirects } : {}),
    ...(assignments.length ? { assignments } : {}),
  });
  const empty = () =>
    words.length === 0 &&
    redirects.every((r) => r.op === '2>&1' || r.op === '>&2') &&
    assignments.length === 0;
  const onlyDups = () => words.length === 0 && redirects.length > 0 && empty();

  const tokens = tokenized.tokens;
  for (let t = 0; t < tokens.length; t++) {
    const token = tokens[t] as Token;
    if (token.type === 'redirect') {
      if (token.redirect === '2>&1' || token.redirect === '>&2') {
        if (token.redirect === '2>&1') mergeStderr = true;
        redirects.push({ op: token.redirect });
        continue;
      }
      // Like bash, a redirection needs a file name right after it.
      const target = tokens[t + 1];
      if (target?.type !== 'word') {
        return {
          ok: false,
          error: syntaxError(
            target === undefined
              ? 'newline'
              : target.type === 'op'
                ? target.op
                : target.redirect === '2>&1'
                  ? '2'
                  : target.redirect === '>&2'
                    ? '>&'
                    : target.redirect,
          ),
        };
      }
      redirects.push({ op: token.redirect, target: target.word });
      t++;
      continue;
    }
    if (token.type === 'word') {
      if (words.length === 0) {
        const assignment = asAssignment(token.word);
        if (assignment) {
          assignments.push(assignment);
          continue;
        }
      }
      if (words.length === 0 && isBang(token.word)) {
        return { ok: false, error: unsupported(MSG.negation) };
      }
      words.push(token.word);
      lastOp = null;
      continue;
    }
    if (empty())
      return {
        ok: false,
        error: onlyDups() ? unsupported(MSG.loneRedirect) : syntaxError(token.op),
      };
    commands.push(command());
    words = [];
    redirects = [];
    assignments = [];
    mergeStderr = false;
    lastOp = token.op;
    if (token.op !== '|') {
      items.push({ connector, pipeline: { commands } });
      commands = [];
      connector = token.op;
    }
  }

  if (onlyDups()) return { ok: false, error: unsupported(MSG.loneRedirect) };
  if (!empty()) {
    commands.push(command());
    items.push({ connector, pipeline: { commands } });
  } else if (lastOp === '|' || lastOp === '&&') {
    return { ok: false, error: unsupported(MSG.incomplete(lastOp)) };
  }
  return { ok: true, items };
}

/** `NAME=value` (the value may be empty, quoted or have variables). */
function asAssignment(word: Word): Assignment | undefined {
  const [first, ...rest] = word.segments;
  if (first?.kind !== 'text' || first.quoted) return undefined;
  const match = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(first.text);
  if (!match) return undefined;
  const remainder = first.text.slice(match[0].length);
  const segments: Segment[] = remainder ? [{ ...first, text: remainder }, ...rest] : rest;
  return { name: match[1] ?? '', value: { segments } };
}

function isBang(word: Word): boolean {
  const [only, ...rest] = word.segments;
  return rest.length === 0 && only?.kind === 'text' && !only.quoted && only.text === '!';
}
