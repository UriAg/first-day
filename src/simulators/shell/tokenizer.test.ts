import { describe, expect, it } from 'vitest';
import { expandWords } from './expand';
import { testShell } from './fixture';
import { parse, tokenize } from './tokenizer';

const state = testShell({ env: { NAME: 'Lumen', SPACED: '  a   b  ', EMPTY: '', STAR: 'a*' } });

/** Expands each command on the line to its final arguments. */
function argv(line: string): string[][] {
  const parsed = parse(line);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.items.flatMap((item) =>
    item.pipeline.commands.map((c) => {
      const result = expandWords(c.words, state);
      if (!result.ok) throw new Error(result.error.message);
      return result.fields;
    }),
  );
}

function parseError(line: string) {
  const parsed = parse(line);
  if (parsed.ok) throw new Error(`se esperaba un error para: ${line}`);
  return parsed.error;
}

describe('tokenizer: words and quotes', () => {
  it('splits on spaces and tabs, ignoring repeats', () => {
    expect(argv('ls   -la \t /srv')).toEqual([['ls', '-la', '/srv']]);
  });

  it('single quotes are literal: neither $ nor \\ is interpreted', () => {
    expect(argv("echo '$NAME \\n a  b'")).toEqual([['echo', '$NAME \\n a  b']]);
  });

  it('double quotes expand $VAR and keep spaces', () => {
    expect(argv('echo "hola  $NAME"')).toEqual([['echo', 'hola  Lumen']]);
  });

  it('inside double quotes, \\ only escapes $ ` " and \\', () => {
    expect(argv('echo "a\\$b \\"c\\" \\n"')).toEqual([['echo', 'a$b "c" \\n']]);
  });

  it('outside quotes, \\ makes the next character literal', () => {
    expect(argv('echo a\\ b \\$NAME')).toEqual([['echo', 'a b', '$NAME']]);
  });

  it('adjacent quoted and unquoted parts form a single word', () => {
    expect(argv(`echo "a"'b'c`)).toEqual([['echo', 'abc']]);
  });

  it('"" is an empty argument; an empty unquoted variable disappears', () => {
    expect(argv('echo "" $EMPTY x')).toEqual([['echo', '', 'x']]);
  });

  it('unquoted variables are split into words; quoted ones are not', () => {
    expect(argv('echo $SPACED "$SPACED"')).toEqual([['echo', 'a', 'b', '  a   b  ']]);
  });

  it('${VAR} delimits the name', () => {
    expect(argv('echo ${NAME}_api $NAME_api.')).toEqual([['echo', 'Lumen_api', '.']]);
  });

  it('a lone $ is literal', () => {
    expect(argv('echo $ "a$"')).toEqual([['echo', '$', 'a$']]);
  });

  it('# at the start of a word is a comment', () => {
    expect(argv('echo a#b # comentario')).toEqual([['echo', 'a#b']]);
  });
});

describe('tokenizer: ~', () => {
  it('expands ~ and ~/ to home', () => {
    expect(argv('echo ~ ~/x ~dev/y ~root')).toEqual([
      ['echo', '/home/dev', '/home/dev/x', '/home/dev/y', '/root'],
    ]);
  });

  it('does not expand ~ in quotes, mid-word or for unknown users', () => {
    expect(argv('echo "~" a~ ~nadie')).toEqual([['echo', '~', 'a~', '~nadie']]);
  });
});

describe('tokenizer: operators', () => {
  it('recognizes |, && and ; with or without spaces', () => {
    const tokens = tokenize('a|b&&c;d');
    if (!tokens.ok) throw new Error();
    expect(tokens.tokens.map((t) => (t.type === 'op' ? t.op : 'w'))).toEqual([
      'w',
      '|',
      'w',
      '&&',
      'w',
      ';',
      'w',
    ]);
  });

  it('builds pipelines inside a list with their connectors', () => {
    const parsed = parse('cat .env | grep -i key && ls; pwd');
    if (!parsed.ok) throw new Error();
    expect(parsed.items.map((i) => [i.connector, i.pipeline.commands.length])).toEqual([
      [null, 2],
      ['&&', 1],
      [';', 1],
    ]);
  });

  it('quoted operators are text', () => {
    expect(argv(`echo 'a|b' "c && d" e\\;f`)).toEqual([['echo', 'a|b', 'c && d', 'e;f']]);
  });

  it('a trailing ; is allowed', () => {
    expect(argv('ls;')).toEqual([['ls']]);
  });

  it('an empty or comment-only line has no commands', () => {
    expect(argv('   ')).toEqual([]);
    expect(argv('# nada')).toEqual([]);
  });
});

describe('tokenizer: bash syntax errors', () => {
  it.each([
    ['| grep x', '|'],
    ['ls | | grep', '|'],
    ['&& ls', '&&'],
    ['; ls', ';'],
    ['ls ;; pwd', ';;'],
  ])('%s → syntax error near unexpected token', (line, token) => {
    expect(parseError(line)).toEqual({
      message: `bash: syntax error near unexpected token \`${token}'`,
      exitCode: 2,
    });
  });
});

describe('tokenizer: unsupported features answer with an honest simulator message', () => {
  it.each([
    ['echo hola > out.txt', 'redirecciones'],
    ['echo hola >> out.txt', 'redirecciones'],
    ['grep x < .env', 'redirecciones'],
    ['ls 2>/dev/null', 'redirecciones'],
    ['ls || pwd', '||'],
    ['sleep 1 &', 'segundo plano'],
    ['ls *.yaml', 'comodines'],
    ['ls compose.yam?', 'comodines'],
    ['ls [ab]', 'comodines'],
    ['echo {a,b}', 'llaves'],
    ['echo $(whoami)', 'subshells'],
    ['echo `whoami`', 'subshells'],
    ['(cd /tmp)', 'subshells'],
    ['echo $$', '$$'],
    ['echo ${NAME:-x}', '${NAME:-x}'],
    ["echo $'a'", "$'...'"],
    ['echo !!', 'historial'],
    ['FOO=bar ls', 'asignar variables'],
    ['! ls', 'negar'],
    ["echo 'sin cerrar", 'comillas'],
    ['echo "sin cerrar', 'comillas'],
    ['echo \\', 'una sola línea'],
    ['ls |', "después de '|'"],
    ['ls &&', "después de '&&'"],
  ])('%s', (line, fragment) => {
    const error = parseError(line);
    expect(error.message.startsWith('simulador: ')).toBe(true);
    expect(error.message).toContain(fragment);
    expect(error.exitCode).toBe(2);
  });

  it('quoted wildcards are text', () => {
    expect(argv(`grep '[0-9]*' "a?" \\*`)).toEqual([['grep', '[0-9]*', 'a?', '*']]);
  });

  it('{{...}} without a comma (docker format) is not brace expansion', () => {
    expect(argv('docker ps --format {{.Names}}')).toEqual([
      ['docker', 'ps', '--format', '{{.Names}}'],
    ]);
  });

  it('an unquoted variable whose value has wildcards is not silently expanded', () => {
    const parsed = parse('echo $STAR');
    if (!parsed.ok) throw new Error();
    const words = parsed.items[0]?.pipeline.commands[0]?.words ?? [];
    const result = expandWords(words, state);
    expect(result.ok).toBe(false);
    expect(argv('echo "$STAR"')).toEqual([['echo', 'a*']]);
  });

  it('! followed by a space or at the end is literal', () => {
    expect(argv('echo hola! a ! b')).toEqual([['echo', 'hola!', 'a', '!', 'b']]);
  });
});
