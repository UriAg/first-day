/**
 * Tokenizer and parser for a command line, with the bash syntax the simulator supports:
 * words, single and double quotes, `\`, `|`, `&&`, `;`, `~`, `$VAR` and `${VAR}`.
 *
 * What bash understands but the simulator does not yet (redirections, `||`, globs, subshells…)
 * is NOT interpreted some other way: parsing fails with an honest simulator message.
 * Variable expansion happens later, when each command runs (see expand.ts), because in bash
 * `cd /x && echo $PWD` expands `$PWD` only when `echo` runs.
 */

export type Segment =
  | { kind: 'text'; text: string; quoted: boolean }
  | { kind: 'var'; name: string; quoted: boolean }
  | { kind: 'tilde'; user: string };

export interface Word {
  segments: Segment[];
}

export type Operator = '|' | '&&' | ';';

/** `2>&1`: the only redirection the simulator supports (stderr goes where stdout goes). */
export type Token =
  | { type: 'word'; word: Word }
  | { type: 'op'; op: Operator }
  | { type: 'redirect'; redirect: '2>&1' };

export interface SimpleCommand {
  words: Word[];
  /** `2>&1`: the command's stderr goes where its stdout goes (the pipe, if there is one). */
  mergeStderr?: boolean;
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
    'las redirecciones (>, >>, <) todavía no están disponibles; la única que funciona es 2>&1',
  loneRedirect: 'una redirección sin comando todavía no está disponible',
  or: 'el operador || todavía no está disponible; usá && o ;',
  background: 'ejecutar en segundo plano (&) todavía no está disponible',
  subshell: 'las subshells y la sustitución de comandos todavía no están disponibles',
  glob: "los comodines (*, ?, [...]) todavía no están disponibles; si querés el carácter literal, ponelo entre comillas: 'texto*'",
  brace: 'la expansión de llaves ({a,b}) todavía no está disponible',
  history:
    'la expansión del historial (!) todavía no está disponible; si querés el carácter literal, ponelo entre comillas simples',
  special: (p: string) => `la variable especial ${p} todavía no está disponible`,
  paramOp: (p: string) => `la expansión \${${p}} todavía no está disponible; usá \${NOMBRE}`,
  ansiC: "las comillas $'...' todavía no están disponibles",
  assignment: 'asignar variables (NOMBRE=valor) todavía no está disponible',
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
    if (next === '(') fail(unsupported(MSG.subshell));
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
    if (c === '>' && isFdTwo(segments) && line.startsWith('>&1', i)) {
      const after = line[i + 3];
      if (after === undefined || META.test(after)) {
        // `2>&1`: the `2` read so far is the descriptor, not a word.
        segments = null;
        tokens.push({ type: 'redirect', redirect: '2>&1' });
        i += 3;
        continue;
      }
    }
    if (c === '<' || c === '>') fail(unsupported(MSG.redirect));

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

/** The word read so far is exactly an unquoted `2` (the start of `2>&1`). */
function isFdTwo(segments: Segment[] | null): boolean {
  const [only, ...rest] = segments ?? [];
  return rest.length === 0 && only?.kind === 'text' && !only.quoted && only.text === '2';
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
  let lastOp: Operator | null = null;
  const command = (): SimpleCommand => (mergeStderr ? { words, mergeStderr } : { words });

  for (const token of tokenized.tokens) {
    if (token.type === 'redirect') {
      mergeStderr = true;
      continue;
    }
    if (token.type === 'word') {
      if (words.length === 0 && isAssignment(token.word)) {
        return { ok: false, error: unsupported(MSG.assignment) };
      }
      if (words.length === 0 && isBang(token.word)) {
        return { ok: false, error: unsupported(MSG.negation) };
      }
      words.push(token.word);
      lastOp = null;
      continue;
    }
    if (words.length === 0)
      return {
        ok: false,
        error: mergeStderr ? unsupported(MSG.loneRedirect) : syntaxError(token.op),
      };
    commands.push(command());
    words = [];
    mergeStderr = false;
    lastOp = token.op;
    if (token.op !== '|') {
      items.push({ connector, pipeline: { commands } });
      commands = [];
      connector = token.op;
    }
  }

  if (words.length === 0 && mergeStderr) return { ok: false, error: unsupported(MSG.loneRedirect) };
  if (words.length > 0) {
    commands.push(command());
    items.push({ connector, pipeline: { commands } });
  } else if (lastOp === '|' || lastOp === '&&') {
    return { ok: false, error: unsupported(MSG.incomplete(lastOp)) };
  }
  return { ok: true, items };
}

function isAssignment(word: Word): boolean {
  const first = word.segments[0];
  return first?.kind === 'text' && !first.quoted && /^[A-Za-z_][A-Za-z0-9_]*=/.test(first.text);
}

function isBang(word: Word): boolean {
  const [only, ...rest] = word.segments;
  return rest.length === 0 && only?.kind === 'text' && !only.quoted && only.text === '!';
}
