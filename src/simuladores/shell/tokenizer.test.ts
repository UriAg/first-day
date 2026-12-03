import { describe, expect, it } from 'vitest';
import { expandWords } from './expand';
import { testShell } from './fixture';
import { parse, tokenize } from './tokenizer';

const state = testShell({ env: { NAME: 'Lumen', SPACED: '  a   b  ', EMPTY: '', STAR: 'a*' } });

/** Expande cada comando de la línea a sus argumentos finales. */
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

describe('tokenizer: palabras y comillas', () => {
  it('separa por espacios y tabs, ignorando los repetidos', () => {
    expect(argv('ls   -la \t /srv')).toEqual([['ls', '-la', '/srv']]);
  });

  it('las comillas simples son literales: ni $ ni \\ se interpretan', () => {
    expect(argv("echo '$NAME \\n a  b'")).toEqual([['echo', '$NAME \\n a  b']]);
  });

  it('las comillas dobles expanden $VAR y conservan los espacios', () => {
    expect(argv('echo "hola  $NAME"')).toEqual([['echo', 'hola  Lumen']]);
  });

  it('dentro de comillas dobles, \\ solo escapa $ ` " y \\', () => {
    expect(argv('echo "a\\$b \\"c\\" \\n"')).toEqual([['echo', 'a$b "c" \\n']]);
  });

  it('fuera de comillas, \\ hace literal al siguiente carácter', () => {
    expect(argv('echo a\\ b \\$NAME')).toEqual([['echo', 'a b', '$NAME']]);
  });

  it('las partes con y sin comillas pegadas forman una sola palabra', () => {
    expect(argv(`echo "a"'b'c`)).toEqual([['echo', 'abc']]);
  });

  it('"" es un argumento vacío; una variable vacía sin comillas desaparece', () => {
    expect(argv('echo "" $EMPTY x')).toEqual([['echo', '', 'x']]);
  });

  it('las variables sin comillas se dividen en palabras; con comillas, no', () => {
    expect(argv('echo $SPACED "$SPACED"')).toEqual([['echo', 'a', 'b', '  a   b  ']]);
  });

  it('${VAR} delimita el nombre', () => {
    expect(argv('echo ${NAME}_api $NAME_api.')).toEqual([['echo', 'Lumen_api', '.']]);
  });

  it('un $ suelto es literal', () => {
    expect(argv('echo $ "a$"')).toEqual([['echo', '$', 'a$']]);
  });

  it('# al principio de una palabra es un comentario', () => {
    expect(argv('echo a#b # comentario')).toEqual([['echo', 'a#b']]);
  });
});

describe('tokenizer: ~', () => {
  it('expande ~ y ~/ al home', () => {
    expect(argv('echo ~ ~/x ~dev/y ~root')).toEqual([
      ['echo', '/home/dev', '/home/dev/x', '/home/dev/y', '/root'],
    ]);
  });

  it('no expande ~ entre comillas, en medio de una palabra ni para usuarios desconocidos', () => {
    expect(argv('echo "~" a~ ~nadie')).toEqual([['echo', '~', 'a~', '~nadie']]);
  });
});

describe('tokenizer: operadores', () => {
  it('reconoce |, && y ; con o sin espacios', () => {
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

  it('arma pipelines dentro de una lista con sus conectores', () => {
    const parsed = parse('cat .env | grep -i key && ls; pwd');
    if (!parsed.ok) throw new Error();
    expect(parsed.items.map((i) => [i.connector, i.pipeline.commands.length])).toEqual([
      [null, 2],
      ['&&', 1],
      [';', 1],
    ]);
  });

  it('los operadores entre comillas son texto', () => {
    expect(argv(`echo 'a|b' "c && d" e\\;f`)).toEqual([['echo', 'a|b', 'c && d', 'e;f']]);
  });

  it('un ; al final está permitido', () => {
    expect(argv('ls;')).toEqual([['ls']]);
  });

  it('una línea vacía o solo con comentario no tiene comandos', () => {
    expect(argv('   ')).toEqual([]);
    expect(argv('# nada')).toEqual([]);
  });
});

describe('tokenizer: errores de sintaxis de bash', () => {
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

describe('tokenizer: lo no soportado responde con un mensaje honesto del simulador', () => {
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
    ['echo $?', '$?'],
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

  it('los comodines entre comillas son texto', () => {
    expect(argv(`grep '[0-9]*' "a?" \\*`)).toEqual([['grep', '[0-9]*', 'a?', '*']]);
  });

  it('{{...}} sin coma (formato de docker) no es expansión de llaves', () => {
    expect(argv('docker ps --format {{.Names}}')).toEqual([
      ['docker', 'ps', '--format', '{{.Names}}'],
    ]);
  });

  it('una variable sin comillas cuyo valor tiene comodines no se expande en silencio', () => {
    const parsed = parse('echo $STAR');
    if (!parsed.ok) throw new Error();
    const words = parsed.items[0]?.pipeline.commands[0]?.words ?? [];
    const result = expandWords(words, state);
    expect(result.ok).toBe(false);
    expect(argv('echo "$STAR"')).toEqual([['echo', 'a*']]);
  });

  it('! seguido de espacio o al final es literal', () => {
    expect(argv('echo hola! a ! b')).toEqual([['echo', 'hola!', 'a', '!', 'b']]);
  });
});
