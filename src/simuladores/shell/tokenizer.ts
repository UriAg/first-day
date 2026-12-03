/**
 * Tokenizer y parser de una línea de comandos, con la sintaxis de bash que soporta el simulador:
 * palabras, comillas simples y dobles, `\`, `|`, `&&`, `;`, `~`, `$VAR` y `${VAR}`.
 *
 * Lo que bash entiende pero el simulador todavía no (redirecciones, `||`, globs, subshells…) NO
 * se interpreta de otra forma: el parse falla con un mensaje honesto del simulador.
 * La expansión de variables se resuelve después, al ejecutar cada comando (ver expand.ts), porque
 * en bash `cd /x && echo $PWD` expande `$PWD` recién cuando le toca a `echo`.
 */

export type Segment =
  | { kind: 'text'; text: string; quoted: boolean }
  | { kind: 'var'; name: string; quoted: boolean }
  | { kind: 'tilde'; user: string };

export interface Word {
  segments: Segment[];
}

export type Operator = '|' | '&&' | ';';

export type Token = { type: 'word'; word: Word } | { type: 'op'; op: Operator };

export interface SimpleCommand {
  words: Word[];
}

export interface Pipeline {
  commands: SimpleCommand[];
}

export interface ListItem {
  /** Conector con el comando anterior: `null` en el primero. */
  connector: '&&' | ';' | null;
  pipeline: Pipeline;
}

export interface ParseError {
  message: string;
  exitCode: number;
}

export type TokenizeResult = { ok: true; tokens: Token[] } | { ok: false; error: ParseError };
export type ParseResult = { ok: true; items: ListItem[] } | { ok: false; error: ParseError };

/** Mensaje del simulador (no de bash) para algo que bash sí soporta. Exit 2. */
export function unsupported(what: string): ParseError {
  return { message: `simulador: ${what}`, exitCode: 2 };
}

function syntaxError(token: string): ParseError {
  return { message: `bash: syntax error near unexpected token \`${token}'`, exitCode: 2 };
}

const MSG = {
  redirect: 'las redirecciones (>, >>, <) todavía no están disponibles',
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
/** Caracteres que terminan una palabra sin comillas. */
const META = /[ \t\n|&;<>()]/;
const TILDE_USER = /^[A-Za-z0-9._-]*$/;

class Unsupported extends Error {
  constructor(public readonly parseError: ParseError) {
    super(parseError.message);
  }
}

/** Divide una línea en palabras y operadores. */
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

  /** Lee `$...` a partir de line[i] === '$'. Devuelve el nuevo índice. */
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
      if (inner.length === 1 && SPECIAL_PARAMS.includes(inner)) {
        fail(unsupported(MSG.special('$' + inner)));
      }
      fail(unsupported(MSG.paramOp(inner)));
    }
    if (next === '(') fail(unsupported(MSG.subshell));
    if (SPECIAL_PARAMS.includes(next)) fail(unsupported(MSG.special('$' + next)));
    if (!quoted && next === "'") fail(unsupported(MSG.ansiC));
    if (!quoted && next === '"') {
      // $"..." es traducción según el locale; sin catálogos, equivale a "...".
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

  /** `!` dispara la expansión del historial salvo antes de un blanco, `=`, `(` o el final. */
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

    if (c === '#' && segments === null) break; // comentario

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

/**
 * Detecta globs y llaves en la parte sin comillas de una palabra. Los caracteres entre comillas
 * se reemplazan por un marcador, así `'*'` o `a','b` no cuentan.
 */
function checkPatterns(segments: Segment[], fail: (e: ParseError) => never): void {
  const unquoted = segments.map((s) => (s.kind === 'text' && !s.quoted ? s.text : '\0')).join('');
  if (/[*?]/.test(unquoted) || /\[[^\]]*\]/.test(unquoted)) fail(unsupported(MSG.glob));
  if (/\{[^{}]*(,|\.\.)[^{}]*\}/.test(unquoted)) fail(unsupported(MSG.brace));
}

/** Arma la lista de pipelines y valida la sintaxis antes de ejecutar nada (como bash). */
export function parse(line: string): ParseResult {
  const tokenized = tokenize(line);
  if (!tokenized.ok) return tokenized;

  const items: ListItem[] = [];
  let connector: ListItem['connector'] = null;
  let commands: SimpleCommand[] = [];
  let words: Word[] = [];
  let lastOp: Operator | null = null;

  for (const token of tokenized.tokens) {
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
    if (words.length === 0) return { ok: false, error: syntaxError(token.op) };
    commands.push({ words });
    words = [];
    lastOp = token.op;
    if (token.op !== '|') {
      items.push({ connector, pipeline: { commands } });
      commands = [];
      connector = token.op;
    }
  }

  if (words.length > 0) {
    commands.push({ words });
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
