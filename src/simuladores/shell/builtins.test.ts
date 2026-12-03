import { describe, expect, it } from 'vitest';
import { formatColumns, humanSize } from './builtins/ls';
import { COMPOSE, ENV_FILE, run, testShell } from './fixture';
import { execute } from './shell';
import type { ShellState } from './types';

const base = testShell();

/** Ejecuta líneas desde un estado y devuelve stdout, stderr y exit code de la última. */
function sh(lines: string | string[], state: ShellState = base) {
  const r = run(state, Array.isArray(lines) ? lines : [lines]);
  return { out: r.stdout, err: r.stderr, code: r.exitCode, state: r.state };
}

const inLumen = sh('cd /srv/lumen').state;

describe('cd', () => {
  it('sin argumentos vuelve al home', () => {
    const r = sh(['cd /srv/lumen', 'cd']);
    expect(r.state.cwd).toBe('/home/dev');
    expect([r.out, r.err, r.code]).toEqual(['', '', 0]);
  });

  it('acepta rutas absolutas, relativas, .. y ~', () => {
    expect(sh('cd /srv/lumen/data').state.cwd).toBe('/srv/lumen/data');
    expect(sh('cd ../../srv/./lumen', base).state.cwd).toBe('/srv/lumen');
    expect(sh('cd ..', inLumen).state.cwd).toBe('/srv');
    expect(sh('cd ~', inLumen).state.cwd).toBe('/home/dev');
    expect(sh('cd //srv///lumen/').state.cwd).toBe('/srv/lumen');
    expect(sh('cd /..').state.cwd).toBe('/');
  });

  it('cd - vuelve al directorio anterior e imprime la ruta', () => {
    const r = sh(['cd /srv/lumen', 'cd /tmp', 'cd -']);
    expect(r.state.cwd).toBe('/srv/lumen');
    expect(r.out).toBe('/srv/lumen\n');
  });

  it('cd - sin directorio anterior falla como en bash', () => {
    expect(sh('cd -')).toMatchObject({ err: 'bash: cd: OLDPWD not set\n', code: 1 });
  });

  it('actualiza PWD y OLDPWD', () => {
    const r = sh('cd /srv/lumen');
    expect(r.state.env['PWD']).toBe('/srv/lumen');
    expect(r.state.env['OLDPWD']).toBe('/home/dev');
  });

  it('errores: no existe, no es un directorio, sin permiso, demasiados argumentos', () => {
    expect(sh('cd nope')).toMatchObject({
      err: 'bash: cd: nope: No such file or directory\n',
      code: 1,
    });
    expect(sh('cd compose.yaml', inLumen)).toMatchObject({
      err: 'bash: cd: compose.yaml: Not a directory\n',
      code: 1,
    });
    expect(sh('cd /root')).toMatchObject({ err: 'bash: cd: /root: Permission denied\n', code: 1 });
    expect(sh('cd /tmp /srv')).toMatchObject({ err: 'bash: cd: too many arguments\n', code: 1 });
    expect(sh('cd -x')).toMatchObject({
      err: 'bash: cd: -x: invalid option\ncd: usage: cd [-L|[-P [-e]] [-@]] [dir]\n',
      code: 2,
    });
  });

  it('un cd que falla no cambia el directorio', () => {
    expect(sh('cd nope', inLumen).state.cwd).toBe('/srv/lumen');
  });
});

describe('pwd', () => {
  it('imprime el directorio actual', () => {
    expect(sh('pwd', inLumen)).toMatchObject({ out: '/srv/lumen\n', err: '', code: 0 });
  });
});

describe('ls', () => {
  it('sin -a oculta los dotfiles', () => {
    expect(sh('ls', inLumen)).toMatchObject({ out: 'compose.yaml  data\n', code: 0 });
  });

  it('-a muestra los dotfiles, . y ..; -A no muestra . ni ..', () => {
    expect(sh('ls -a', inLumen).out).toBe('.  ..  .env  compose.yaml  data\n');
    expect(sh('ls -A', inLumen).out).toBe('.env  compose.yaml  data\n');
  });

  it('-1 lista uno por línea', () => {
    expect(sh('ls -1 /').out).toBe('home\nroot\nsrv\ntmp\n');
  });

  it('cuando la salida va a un pipe, lista uno por línea (como GNU ls)', () => {
    expect(sh('ls / | cat').out).toBe('home\nroot\nsrv\ntmp\n');
  });

  it('-la (y -al, -l -a) muestra el formato largo con total', () => {
    const expected =
      'total 20\n' +
      'drwxr-xr-x 3 root root 4096 Dec  3 10:15 .\n' +
      'drwxr-xr-x 3 root root 4096 Dec  3 10:15 ..\n' +
      `-rw-r--r-- 1 root root   ${ENV_FILE.length} Dec  3 10:15 .env\n` +
      `-rw-r--r-- 1 root root   ${COMPOSE.length} Dec  3 10:15 compose.yaml\n` +
      'drwxr-xr-x 2 root root 4096 Dec  3 10:15 data\n';
    expect(sh('ls -la', inLumen)).toMatchObject({ out: expected, err: '', code: 0 });
    expect(sh('ls -al', inLumen).out).toBe(expected);
    expect(sh('ls -l -a', inLumen).out).toBe(expected);
  });

  it('-l alinea dueño y grupo y muestra la fecha de cada archivo', () => {
    expect(sh('ls -l').out).toBe('total 4\n-rw-r--r-- 1 dev dev 13 Nov 28 09:05 notas.txt\n');
  });

  it('-l muestra permisos especiales (sticky en /tmp) y directorios sin permiso', () => {
    expect(sh('ls -l /').out).toBe(
      'total 16\n' +
        'drwxr-xr-x 3 root root 4096 Dec  3 10:15 home\n' +
        'drwx------ 2 root root 4096 Dec  3 10:15 root\n' +
        'drwxr-xr-x 3 root root 4096 Dec  3 10:15 srv\n' +
        'drwxrwxrwt 2 root root 4096 Dec  3 10:15 tmp\n',
    );
  });

  it('-lh muestra tamaños legibles', () => {
    expect(sh('ls -lh /srv/lumen').out).toBe(
      'total 8.0K\n' +
        `-rw-r--r-- 1 root root   ${COMPOSE.length} Dec  3 10:15 compose.yaml\n` +
        'drwxr-xr-x 2 root root 4.0K Dec  3 10:15 data\n',
    );
  });

  it('con un archivo como operando, lo lista tal como se escribió', () => {
    expect(sh('ls /srv/lumen/.env').out).toBe('/srv/lumen/.env\n');
  });

  it('con varias rutas: primero los archivos, después cada directorio con su encabezado', () => {
    expect(sh('ls /tmp /srv/lumen/compose.yaml /srv').out).toBe(
      '/srv/lumen/compose.yaml\n\n/srv:\nlumen\n\n/tmp:\n',
    );
  });

  it('error: la ruta no existe (exit 2), pero lista las demás', () => {
    expect(sh('ls nope /srv')).toMatchObject({
      err: "ls: cannot access 'nope': No such file or directory\n",
      out: '/srv:\nlumen\n',
      code: 2,
    });
  });

  it('error: directorio sin permiso de lectura', () => {
    expect(sh('ls /root')).toMatchObject({
      err: "ls: cannot open directory '/root': Permission denied\n",
      code: 2,
    });
  });

  it('opciones inválidas y opciones reales no simuladas', () => {
    expect(sh('ls -z')).toMatchObject({
      err: "ls: invalid option -- 'z'\nTry 'ls --help' for more information.\n",
      code: 2,
    });
    expect(sh('ls -R')).toMatchObject({
      err: 'simulador: ls -R todavía no está disponible\n',
      code: 2,
    });
    expect(sh('ls --all').err).toMatch(/^simulador: /);
  });

  it('las opciones pueden ir después de las rutas (getopt de GNU)', () => {
    expect(sh('ls /srv/lumen -a').out).toBe('.  ..  .env  compose.yaml  data\n');
  });

  it('-r invierte y -t ordena por fecha', () => {
    expect(sh('ls -r /').out).toBe('tmp  srv  root  home\n');
    const s = testShell();
    expect(sh('ls -at', s).out.split('  ')[0]).toBe('.');
  });
});

describe('ls: columnas', () => {
  it('reparte en columnas, llenando de arriba hacia abajo, según el ancho', () => {
    const names = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot'];
    expect(formatColumns(names, 80)).toBe('alpha  bravo  charlie  delta  echo  foxtrot\n');
    expect(formatColumns(names, 30)).toBe('alpha  charlie  echo\nbravo  delta    foxtrot\n');
    expect(formatColumns(names, 10)).toBe(names.join('\n') + '\n');
  });

  it('usa COLUMNS del entorno', () => {
    const narrow = testShell({ env: { COLUMNS: '20' } });
    expect(sh('ls -a /srv/lumen', narrow).out).toBe('.     compose.yaml\n..    data\n.env\n');
  });

  it('humanSize redondea hacia arriba como coreutils', () => {
    expect([0, 1023, 1024, 1025, 4096, 10 * 1024, 10239, 1048576].map(humanSize)).toEqual([
      '0',
      '1023',
      '1.0K',
      '1.1K',
      '4.0K',
      '10K',
      '10K',
      '1.0M',
    ]);
  });
});

describe('cat', () => {
  it('muestra un archivo tal cual', () => {
    expect(sh('cat .env', inLumen)).toMatchObject({ out: ENV_FILE, err: '', code: 0 });
  });

  it('concatena varios archivos', () => {
    expect(sh('cat .env compose.yaml', inLumen).out).toBe(ENV_FILE + COMPOSE);
  });

  it('lee stdin si no hay archivos (o con -)', () => {
    expect(sh('echo hola | cat').out).toBe('hola\n');
    expect(sh('echo hola | cat - ~/notas.txt').out).toBe('hola\nuno\ndos\ntres\n');
  });

  it('-n numera las líneas', () => {
    expect(sh('cat -n ~/notas.txt').out).toBe('     1\tuno\n     2\tdos\n     3\ttres\n');
  });

  it('errores: no existe, es un directorio, sin permiso; sigue con los demás', () => {
    expect(sh('cat nope .env data', inLumen)).toMatchObject({
      out: ENV_FILE,
      err: 'cat: nope: No such file or directory\ncat: data: Is a directory\n',
      code: 1,
    });
    expect(sh('cat /root/secreto.txt').err).toBe('cat: /root/secreto.txt: Permission denied\n');
    expect(sh('cat compose.yaml/x', inLumen).err).toBe('cat: compose.yaml/x: Not a directory\n');
  });

  it('pone comillas en el nombre solo si hace falta', () => {
    expect(sh("cat 'mi archivo'").err).toBe("cat: 'mi archivo': No such file or directory\n");
  });

  it('sin archivos ni pipe, avisa que leer del teclado no está simulado', () => {
    const r = sh('cat');
    expect(r.err).toMatch(/^simulador: cat sin archivos lee del teclado/);
    expect(r.code).toBe(2);
  });
});

describe('grep', () => {
  it('imprime las líneas que coinciden; exit 0', () => {
    expect(sh('grep DB .env', inLumen)).toMatchObject({ out: 'DB_HOST=db\n', code: 0 });
  });

  it('sin coincidencias: nada y exit 1', () => {
    expect(sh('grep NADA .env', inLumen)).toMatchObject({ out: '', err: '', code: 1 });
  });

  it('-i ignora mayúsculas', () => {
    expect(sh('grep -i key .env', inLumen).out).toBe('PAYMENT_API_KEY=pk_test_123\n');
    expect(sh('grep key .env', inLumen).code).toBe(1);
  });

  it('-v invierte, -n numera y -c cuenta', () => {
    expect(sh('grep -v DB .env', inLumen).out).toBe(
      'PAYMENT_API_KEY=pk_test_123\nSMTP_PASSWORD=hunter2\n',
    );
    expect(sh('grep -n SMTP .env', inLumen).out).toBe('3:SMTP_PASSWORD=hunter2\n');
    expect(sh('grep -c = .env', inLumen).out).toBe('3\n');
    expect(sh('grep -c NADA .env', inLumen)).toMatchObject({ out: '0\n', code: 1 });
    expect(sh('grep -vc DB .env', inLumen).out).toBe('2\n');
  });

  it('con varios archivos, antepone el nombre', () => {
    expect(sh('grep -n image .env compose.yaml', inLumen).out).toBe(
      'compose.yaml:3:    image: lumen-api:4f2a91c\ncompose.yaml:5:    image: mysql:8\n',
    );
    expect(sh('grep -c image .env compose.yaml', inLumen).out).toBe('.env:0\ncompose.yaml:2\n');
  });

  it('lee stdin de un pipe', () => {
    expect(sh('cat .env | grep -i key', inLumen).out).toBe('PAYMENT_API_KEY=pk_test_123\n');
  });

  it('el patrón es una regex básica: ^, $, ., *, [ ] y clases POSIX', () => {
    expect(sh("grep '^SMTP' .env", inLumen).out).toBe('SMTP_PASSWORD=hunter2\n');
    expect(sh("grep 'db$' .env", inLumen).out).toBe('DB_HOST=db\n');
    expect(sh("grep '[[:digit:]]\\{3\\}' .env", inLumen).out).toBe('PAYMENT_API_KEY=pk_test_123\n');
    expect(sh("grep 'pk_.*3' .env", inLumen).out).toBe('PAYMENT_API_KEY=pk_test_123\n');
  });

  it('en la regex básica, + ? | ( ) son literales; -E los vuelve operadores', () => {
    expect(sh("echo 'a+b' | grep 'a+b'").out).toBe('a+b\n');
    expect(sh("echo 'aab' | grep 'a+b'").code).toBe(1);
    expect(sh("echo 'aab' | grep -E 'a+b'").out).toBe('aab\n');
    expect(sh("grep -E 'DB|SMTP' .env", inLumen).out).toBe('DB_HOST=db\nSMTP_PASSWORD=hunter2\n');
    expect(sh("grep 'DB\\|SMTP' .env", inLumen).out).toBe('DB_HOST=db\nSMTP_PASSWORD=hunter2\n');
  });

  it('-F busca texto literal', () => {
    expect(sh("echo 'a.b' 'axb' | grep -F 'a.b'").out).toBe('a.b axb\n');
    expect(sh("echo 'axb' | grep -F 'a.b'").code).toBe(1);
  });

  it('errores: archivo inexistente o directorio (exit 2), aunque haya coincidencias', () => {
    expect(sh('grep DB nope .env', inLumen)).toMatchObject({
      out: '.env:DB_HOST=db\n',
      err: 'grep: nope: No such file or directory\n',
      code: 2,
    });
    expect(sh('grep x data', inLumen)).toMatchObject({
      err: 'grep: data: Is a directory\n',
      code: 2,
    });
  });

  it('sin patrón muestra el uso', () => {
    expect(sh('grep')).toMatchObject({
      err: "Usage: grep [OPTION]... PATTERNS [FILE]...\nTry 'grep --help' for more information.\n",
      code: 2,
    });
  });

  it('regex inválida: mensaje de grep', () => {
    expect(sh("grep '[abc' .env", inLumen)).toMatchObject({
      err: 'grep: Unmatched [, [^, [:, [., or [=\n',
      code: 2,
    });
  });

  it('opciones reales no simuladas responden con el simulador', () => {
    expect(sh('grep -r x /srv')).toMatchObject({
      err: 'simulador: grep -r todavía no está disponible\n',
      code: 2,
    });
  });
});

describe('head y tail', () => {
  const numbers = Array.from({ length: 15 }, (_, i) => `l${i + 1}`).join('\n') + '\n';
  const withNumbers = testShell();
  const numbered = {
    ...withNumbers,
    fs: (() => {
      const fs = structuredClone(withNumbers.fs);
      const tmp = fs.root.children['tmp'];
      if (tmp?.kind === 'dir') tmp.children['n.txt'] = { kind: 'file', content: numbers };
      return fs;
    })(),
  };
  const lines = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => `l${from + i}\n`).join('');

  it('por defecto muestran 10 líneas', () => {
    expect(sh('head /tmp/n.txt', numbered).out).toBe(lines(1, 10));
    expect(sh('tail /tmp/n.txt', numbered).out).toBe(lines(6, 15));
  });

  it('-n N y -N', () => {
    expect(sh('head -n 3 /tmp/n.txt', numbered).out).toBe(lines(1, 3));
    expect(sh('head -3 /tmp/n.txt', numbered).out).toBe(lines(1, 3));
    expect(sh('tail -n 2 /tmp/n.txt', numbered).out).toBe(lines(14, 15));
    expect(sh('tail -2 /tmp/n.txt', numbered).out).toBe(lines(14, 15));
    expect(sh('tail -n2 /tmp/n.txt', numbered).out).toBe(lines(14, 15));
  });

  it('head -n -K omite las últimas K; tail -n +K empieza en la línea K', () => {
    expect(sh('head -n -13 /tmp/n.txt', numbered).out).toBe(lines(1, 2));
    expect(sh('tail -n +14 /tmp/n.txt', numbered).out).toBe(lines(14, 15));
  });

  it('leen stdin de un pipe', () => {
    expect(sh('cat ~/notas.txt | head -n 1').out).toBe('uno\n');
    expect(sh('cat ~/notas.txt | tail -n 1').out).toBe('tres\n');
  });

  it('con varios archivos, muestran encabezados ==> nombre <==', () => {
    expect(sh('head -n 1 ~/notas.txt /srv/lumen/.env').out).toBe(
      '==> /home/dev/notas.txt <==\nuno\n\n==> /srv/lumen/.env <==\nDB_HOST=db\n',
    );
  });

  it('errores: archivo inexistente, directorio y número inválido', () => {
    expect(sh('head nope')).toMatchObject({
      err: "head: cannot open 'nope' for reading: No such file or directory\n",
      code: 1,
    });
    expect(sh('tail /tmp')).toMatchObject({
      err: "tail: error reading '/tmp': Is a directory\n",
      code: 1,
    });
    expect(sh('head -n abc ~/notas.txt')).toMatchObject({
      err: 'head: invalid number of lines: ‘abc’\n',
      code: 1,
    });
  });

  it('tail -f responde con el simulador', () => {
    expect(sh('tail -f ~/notas.txt')).toMatchObject({
      err: 'simulador: tail -f todavía no está disponible\n',
      code: 2,
    });
  });
});

describe('echo, whoami, hostname', () => {
  it('echo une los argumentos con un espacio', () => {
    expect(sh('echo hola   mundo')).toMatchObject({ out: 'hola mundo\n', code: 0 });
    expect(sh('echo')).toMatchObject({ out: '\n', code: 0 });
  });

  it('echo -n no agrega salto de línea; -e interpreta escapes', () => {
    expect(sh('echo -n hola').out).toBe('hola');
    expect(sh("echo -e 'a\\tb\\nc'").out).toBe('a\tb\nc\n');
    expect(sh("echo 'a\\tb'").out).toBe('a\\tb\n');
    expect(sh('echo -x').out).toBe('-x\n');
  });

  it('echo expande variables del entorno', () => {
    expect(sh('echo $USER $HOME').out).toBe('dev /home/dev\n');
  });

  it('whoami y hostname', () => {
    expect(sh('whoami')).toMatchObject({ out: 'dev\n', code: 0 });
    expect(sh('hostname')).toMatchObject({ out: 'prod-01\n', code: 0 });
  });

  it('errores de whoami y hostname', () => {
    expect(sh('whoami root')).toMatchObject({
      err: "whoami: extra operand ‘root’\nTry 'whoami --help' for more information.\n",
      code: 1,
    });
    expect(sh('hostname otro')).toMatchObject({
      err: 'hostname: you must be root to change the host name\n',
      code: 1,
    });
  });
});

describe('clear', () => {
  it('pide limpiar la pantalla', () => {
    const r = execute('clear', base);
    expect(r.clear).toBe(true);
    expect([r.stdout, r.stderr, r.exitCode]).toEqual(['', '', 0]);
  });

  it('lo que se imprimió antes de clear se descarta; lo de después queda', () => {
    const r = execute('echo antes; clear; echo despues', base);
    expect(r.clear).toBe(true);
    expect(r.stdout).toBe('despues\n');
  });

  it('sin clear, el resultado no trae la marca', () => {
    expect(execute('pwd', base).clear).toBeUndefined();
  });
});

describe('history', () => {
  it('numera las líneas con el formato de bash e incluye la actual', () => {
    expect(sh(['cd /srv/lumen', 'ls -la', 'history']).out).toBe(
      '    1  cd /srv/lumen\n    2  ls -la\n    3  history\n',
    );
  });

  it('guarda también las líneas que fallan, pero no las vacías', () => {
    expect(sh(['nope', '   ', 'ls >x', 'history']).out).toBe(
      '    1  nope\n    2  ls >x\n    3  history\n',
    );
  });

  it('history N muestra las últimas N; -c borra', () => {
    expect(sh(['pwd', 'ls', 'history 2']).out).toBe('    2  ls\n    3  history 2\n');
    expect(sh(['pwd', 'history -c', 'history']).out).toBe('    1  history\n');
  });

  it('errores de history', () => {
    expect(sh('history abc')).toMatchObject({
      err: 'bash: history: abc: numeric argument required\n',
      code: 1,
    });
  });
});

describe('help', () => {
  it('lista los comandos, en español, y aclara que es un entorno simulado', () => {
    const r = sh('help');
    expect(r.code).toBe(0);
    expect(r.out).toContain('terminal simulada');
    for (const cmd of ['cd', 'ls', 'cat', 'grep', 'head', 'tail', 'history', 'clear']) {
      expect(r.out).toMatch(new RegExp(`^  ${cmd}\\b`, 'm'));
    }
    expect(Math.max(...r.out.split('\n').map((l) => l.length))).toBeLessThanOrEqual(80);
  });

  it('menciona los comandos externos disponibles', () => {
    const r = execute('help', base, {
      docker: (_a, _s, state) => ({ state, stdout: '', stderr: '', exitCode: 0 }),
    });
    expect(r.stdout).toContain('También podés usar: docker.');
  });

  it('help <comando> muestra su línea; uno desconocido falla', () => {
    expect(sh('help grep').out).toContain('grep [-ivnc]');
    expect(sh('help vim').code).toBe(1);
  });
});
