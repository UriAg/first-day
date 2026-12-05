import { describe, expect, it } from 'vitest';
import { formatColumns, humanSize } from './builtins/ls';
import { COMPOSE, ENV_FILE, run, testShell } from './fixture';
import { execute } from './shell';
import type { ShellState } from './types';

const base = testShell();

/** Runs lines from a state and returns the stdout, stderr and exit code of the last one. */
function sh(lines: string | string[], state: ShellState = base) {
  const r = run(state, Array.isArray(lines) ? lines : [lines]);
  return { out: r.stdout, err: r.stderr, code: r.exitCode, state: r.state };
}

const inLumen = sh('cd /srv/lumen').state;

describe('cd', () => {
  it('with no arguments goes to home', () => {
    const r = sh(['cd /srv/lumen', 'cd']);
    expect(r.state.cwd).toBe('/home/dev');
    expect([r.out, r.err, r.code]).toEqual(['', '', 0]);
  });

  it('accepts absolute and relative paths, .. and ~', () => {
    expect(sh('cd /srv/lumen/data').state.cwd).toBe('/srv/lumen/data');
    expect(sh('cd ../../srv/./lumen', base).state.cwd).toBe('/srv/lumen');
    expect(sh('cd ..', inLumen).state.cwd).toBe('/srv');
    expect(sh('cd ~', inLumen).state.cwd).toBe('/home/dev');
    expect(sh('cd //srv///lumen/').state.cwd).toBe('/srv/lumen');
    expect(sh('cd /..').state.cwd).toBe('/');
  });

  it('cd - goes back to the previous directory and prints the path', () => {
    const r = sh(['cd /srv/lumen', 'cd /tmp', 'cd -']);
    expect(r.state.cwd).toBe('/srv/lumen');
    expect(r.out).toBe('/srv/lumen\n');
  });

  it('cd - with no previous directory fails like bash', () => {
    expect(sh('cd -')).toMatchObject({ err: 'bash: cd: OLDPWD not set\n', code: 1 });
  });

  it('updates PWD and OLDPWD', () => {
    const r = sh('cd /srv/lumen');
    expect(r.state.env['PWD']).toBe('/srv/lumen');
    expect(r.state.env['OLDPWD']).toBe('/home/dev');
  });

  it('errors: does not exist, not a directory, no permission, too many arguments', () => {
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

  it('a failing cd does not change the directory', () => {
    expect(sh('cd nope', inLumen).state.cwd).toBe('/srv/lumen');
  });
});

describe('pwd', () => {
  it('prints the current directory', () => {
    expect(sh('pwd', inLumen)).toMatchObject({ out: '/srv/lumen\n', err: '', code: 0 });
  });
});

describe('ls', () => {
  it('without -a hides dotfiles', () => {
    expect(sh('ls', inLumen)).toMatchObject({ out: 'compose.yaml  data\n', code: 0 });
  });

  it('-a shows dotfiles, . and ..; -A shows neither . nor ..', () => {
    expect(sh('ls -a', inLumen).out).toBe('.  ..  .env  compose.yaml  data\n');
    expect(sh('ls -A', inLumen).out).toBe('.env  compose.yaml  data\n');
  });

  it('-1 lists one per line', () => {
    expect(sh('ls -1 /').out).toBe('home\nroot\nsrv\ntmp\n');
  });

  it('when output goes to a pipe, lists one per line (like GNU ls)', () => {
    expect(sh('ls / | cat').out).toBe('home\nroot\nsrv\ntmp\n');
  });

  it('-la (and -al, -l -a) shows the long format with total', () => {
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

  it('-l aligns owner and group and shows each file date', () => {
    expect(sh('ls -l').out).toBe('total 4\n-rw-r--r-- 1 dev dev 13 Nov 28 09:05 notas.txt\n');
  });

  it('-l shows special permissions (sticky on /tmp) and unreadable directories', () => {
    expect(sh('ls -l /').out).toBe(
      'total 16\n' +
        'drwxr-xr-x 3 root root 4096 Dec  3 10:15 home\n' +
        'drwx------ 2 root root 4096 Dec  3 10:15 root\n' +
        'drwxr-xr-x 3 root root 4096 Dec  3 10:15 srv\n' +
        'drwxrwxrwt 2 root root 4096 Dec  3 10:15 tmp\n',
    );
  });

  it('-lh shows human-readable sizes', () => {
    expect(sh('ls -lh /srv/lumen').out).toBe(
      'total 8.0K\n' +
        `-rw-r--r-- 1 root root   ${COMPOSE.length} Dec  3 10:15 compose.yaml\n` +
        'drwxr-xr-x 2 root root 4.0K Dec  3 10:15 data\n',
    );
  });

  it('with a file operand, lists it as written', () => {
    expect(sh('ls /srv/lumen/.env').out).toBe('/srv/lumen/.env\n');
  });

  it('with several paths: files first, then each directory with its header', () => {
    expect(sh('ls /tmp /srv/lumen/compose.yaml /srv').out).toBe(
      '/srv/lumen/compose.yaml\n\n/srv:\nlumen\n\n/tmp:\n',
    );
  });

  it('error: the path does not exist (exit 2), but lists the others', () => {
    expect(sh('ls nope /srv')).toMatchObject({
      err: "ls: cannot access 'nope': No such file or directory\n",
      out: '/srv:\nlumen\n',
      code: 2,
    });
  });

  it('error: directory without read permission', () => {
    expect(sh('ls /root')).toMatchObject({
      err: "ls: cannot open directory '/root': Permission denied\n",
      code: 2,
    });
  });

  it('invalid options and real options not simulated', () => {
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

  it('options can come after paths (GNU getopt)', () => {
    expect(sh('ls /srv/lumen -a').out).toBe('.  ..  .env  compose.yaml  data\n');
  });

  it('-r reverses and -t sorts by time', () => {
    expect(sh('ls -r /').out).toBe('tmp  srv  root  home\n');
    const s = testShell();
    expect(sh('ls -at', s).out.split('  ')[0]).toBe('.');
  });
});

describe('ls: columns', () => {
  it('splits into columns, filling top to bottom, by width', () => {
    const names = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot'];
    expect(formatColumns(names, 80)).toBe('alpha  bravo  charlie  delta  echo  foxtrot\n');
    expect(formatColumns(names, 30)).toBe('alpha  charlie  echo\nbravo  delta    foxtrot\n');
    expect(formatColumns(names, 10)).toBe(names.join('\n') + '\n');
  });

  it('uses COLUMNS from the environment', () => {
    const narrow = testShell({ env: { COLUMNS: '20' } });
    expect(sh('ls -a /srv/lumen', narrow).out).toBe('.     compose.yaml\n..    data\n.env\n');
  });

  it('humanSize rounds up like coreutils', () => {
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
  it('prints a file as is', () => {
    expect(sh('cat .env', inLumen)).toMatchObject({ out: ENV_FILE, err: '', code: 0 });
  });

  it('concatenates several files', () => {
    expect(sh('cat .env compose.yaml', inLumen).out).toBe(ENV_FILE + COMPOSE);
  });

  it('reads stdin with no files (or with -)', () => {
    expect(sh('echo hola | cat').out).toBe('hola\n');
    expect(sh('echo hola | cat - ~/notas.txt').out).toBe('hola\nuno\ndos\ntres\n');
  });

  it('-n numbers the lines', () => {
    expect(sh('cat -n ~/notas.txt').out).toBe('     1\tuno\n     2\tdos\n     3\ttres\n');
  });

  it('errors: does not exist, is a directory, no permission; continues with the rest', () => {
    expect(sh('cat nope .env data', inLumen)).toMatchObject({
      out: ENV_FILE,
      err: 'cat: nope: No such file or directory\ncat: data: Is a directory\n',
      code: 1,
    });
    expect(sh('cat /root/secreto.txt').err).toBe('cat: /root/secreto.txt: Permission denied\n');
    expect(sh('cat compose.yaml/x', inLumen).err).toBe('cat: compose.yaml/x: Not a directory\n');
  });

  it('quotes the name only when needed', () => {
    expect(sh("cat 'mi archivo'").err).toBe("cat: 'mi archivo': No such file or directory\n");
  });

  it('with no files and no pipe, says reading from the keyboard is not simulated', () => {
    const r = sh('cat');
    expect(r.err).toMatch(/^simulador: cat sin archivos lee del teclado/);
    expect(r.code).toBe(2);
  });
});

describe('grep', () => {
  it('prints matching lines; exit 0', () => {
    expect(sh('grep DB .env', inLumen)).toMatchObject({ out: 'DB_HOST=db\n', code: 0 });
  });

  it('no matches: nothing and exit 1', () => {
    expect(sh('grep NADA .env', inLumen)).toMatchObject({ out: '', err: '', code: 1 });
  });

  it('-i ignores case', () => {
    expect(sh('grep -i key .env', inLumen).out).toBe('PAYMENT_API_KEY=pk_test_123\n');
    expect(sh('grep key .env', inLumen).code).toBe(1);
  });

  it('-v inverts, -n numbers and -c counts', () => {
    expect(sh('grep -v DB .env', inLumen).out).toBe(
      'PAYMENT_API_KEY=pk_test_123\nSMTP_PASSWORD=hunter2\n',
    );
    expect(sh('grep -n SMTP .env', inLumen).out).toBe('3:SMTP_PASSWORD=hunter2\n');
    expect(sh('grep -c = .env', inLumen).out).toBe('3\n');
    expect(sh('grep -c NADA .env', inLumen)).toMatchObject({ out: '0\n', code: 1 });
    expect(sh('grep -vc DB .env', inLumen).out).toBe('2\n');
  });

  it('with several files, prefixes the name', () => {
    expect(sh('grep -n image .env compose.yaml', inLumen).out).toBe(
      'compose.yaml:3:    image: lumen-api:4f2a91c\ncompose.yaml:5:    image: mysql:8\n',
    );
    expect(sh('grep -c image .env compose.yaml', inLumen).out).toBe('.env:0\ncompose.yaml:2\n');
  });

  it('reads stdin from a pipe', () => {
    expect(sh('cat .env | grep -i key', inLumen).out).toBe('PAYMENT_API_KEY=pk_test_123\n');
  });

  it('the pattern is a basic regex: ^, $, ., *, [ ] and POSIX classes', () => {
    expect(sh("grep '^SMTP' .env", inLumen).out).toBe('SMTP_PASSWORD=hunter2\n');
    expect(sh("grep 'db$' .env", inLumen).out).toBe('DB_HOST=db\n');
    expect(sh("grep '[[:digit:]]\\{3\\}' .env", inLumen).out).toBe('PAYMENT_API_KEY=pk_test_123\n');
    expect(sh("grep 'pk_.*3' .env", inLumen).out).toBe('PAYMENT_API_KEY=pk_test_123\n');
  });

  it('in a basic regex, + ? | ( ) are literals; -E makes them operators', () => {
    expect(sh("echo 'a+b' | grep 'a+b'").out).toBe('a+b\n');
    expect(sh("echo 'aab' | grep 'a+b'").code).toBe(1);
    expect(sh("echo 'aab' | grep -E 'a+b'").out).toBe('aab\n');
    expect(sh("grep -E 'DB|SMTP' .env", inLumen).out).toBe('DB_HOST=db\nSMTP_PASSWORD=hunter2\n');
    expect(sh("grep 'DB\\|SMTP' .env", inLumen).out).toBe('DB_HOST=db\nSMTP_PASSWORD=hunter2\n');
  });

  it('-F searches literal text', () => {
    expect(sh("echo 'a.b' 'axb' | grep -F 'a.b'").out).toBe('a.b axb\n');
    expect(sh("echo 'axb' | grep -F 'a.b'").code).toBe(1);
  });

  it('errors: missing file or directory (exit 2), even with matches', () => {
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

  it('without a pattern shows usage', () => {
    expect(sh('grep')).toMatchObject({
      err: "Usage: grep [OPTION]... PATTERNS [FILE]...\nTry 'grep --help' for more information.\n",
      code: 2,
    });
  });

  it('invalid regex: grep message', () => {
    expect(sh("grep '[abc' .env", inLumen)).toMatchObject({
      err: 'grep: Unmatched [, [^, [:, [., or [=\n',
      code: 2,
    });
  });

  describe('context (-A, -B, -C), as GNU grep', () => {
    const text = ['a', 'x1', 'b', 'c', 'd', 'e', 'x2', 'f'].join('\n') + '\n';
    const base = testShell();
    const withFile = {
      ...base,
      fs: (() => {
        const fs = structuredClone(base.fs);
        const tmp = fs.root.children['tmp'];
        if (tmp?.kind === 'dir') tmp.children['t.txt'] = { kind: 'file', content: text };
        return fs;
      })(),
    };

    it('-A prints lines after; separate groups get --', () => {
      expect(sh('grep -A1 x /tmp/t.txt', withFile).out).toBe('x1\nb\n--\nx2\nf\n');
    });

    it('-B with -n marks context lines with -', () => {
      expect(sh('grep -n -B 2 x2 /tmp/t.txt', withFile).out).toBe('5-d\n6-e\n7:x2\n');
    });

    it('-C joins groups that touch, and -A wins over -C', () => {
      expect(sh('grep -C3 x /tmp/t.txt', withFile).out).toBe(text);
      expect(sh('grep -A0 -C1 x2 /tmp/t.txt', withFile).out).toBe('e\nx2\n');
    });

    it('an invalid number is an error, exit 2', () => {
      expect(sh('grep -A x y /tmp/t.txt', withFile)).toMatchObject({
        err: 'grep: x: invalid context length argument\n',
        code: 2,
      });
    });
  });

  it('real options not simulated answer with the simulator', () => {
    expect(sh('grep -r x /srv')).toMatchObject({
      err: 'simulador: grep -r todavía no está disponible\n',
      code: 2,
    });
  });
});

describe('head and tail', () => {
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

  it('show 10 lines by default', () => {
    expect(sh('head /tmp/n.txt', numbered).out).toBe(lines(1, 10));
    expect(sh('tail /tmp/n.txt', numbered).out).toBe(lines(6, 15));
  });

  it('-n N and -N', () => {
    expect(sh('head -n 3 /tmp/n.txt', numbered).out).toBe(lines(1, 3));
    expect(sh('head -3 /tmp/n.txt', numbered).out).toBe(lines(1, 3));
    expect(sh('tail -n 2 /tmp/n.txt', numbered).out).toBe(lines(14, 15));
    expect(sh('tail -2 /tmp/n.txt', numbered).out).toBe(lines(14, 15));
    expect(sh('tail -n2 /tmp/n.txt', numbered).out).toBe(lines(14, 15));
  });

  it('head -n -K skips the last K; tail -n +K starts at line K', () => {
    expect(sh('head -n -13 /tmp/n.txt', numbered).out).toBe(lines(1, 2));
    expect(sh('tail -n +14 /tmp/n.txt', numbered).out).toBe(lines(14, 15));
  });

  it('read stdin from a pipe', () => {
    expect(sh('cat ~/notas.txt | head -n 1').out).toBe('uno\n');
    expect(sh('cat ~/notas.txt | tail -n 1').out).toBe('tres\n');
  });

  it('with several files, show ==> name <== headers', () => {
    expect(sh('head -n 1 ~/notas.txt /srv/lumen/.env').out).toBe(
      '==> /home/dev/notas.txt <==\nuno\n\n==> /srv/lumen/.env <==\nDB_HOST=db\n',
    );
  });

  it('errors: missing file, directory and invalid number', () => {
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

  it('tail -f answers with the simulator', () => {
    expect(sh('tail -f ~/notas.txt')).toMatchObject({
      err: 'simulador: tail -f todavía no está disponible\n',
      code: 2,
    });
  });
});

describe('echo, whoami, hostname', () => {
  it('echo joins the arguments with a space', () => {
    expect(sh('echo hola   mundo')).toMatchObject({ out: 'hola mundo\n', code: 0 });
    expect(sh('echo')).toMatchObject({ out: '\n', code: 0 });
  });

  it('echo -n adds no newline; -e interprets escapes', () => {
    expect(sh('echo -n hola').out).toBe('hola');
    expect(sh("echo -e 'a\\tb\\nc'").out).toBe('a\tb\nc\n');
    expect(sh("echo 'a\\tb'").out).toBe('a\\tb\n');
    expect(sh('echo -x').out).toBe('-x\n');
  });

  it('echo expands environment variables', () => {
    expect(sh('echo $USER $HOME').out).toBe('dev /home/dev\n');
  });

  it('whoami and hostname', () => {
    expect(sh('whoami')).toMatchObject({ out: 'dev\n', code: 0 });
    expect(sh('hostname')).toMatchObject({ out: 'prod-01\n', code: 0 });
  });

  it('whoami and hostname errors', () => {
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
  it('asks to clear the screen', () => {
    const r = execute('clear', base);
    expect(r.clear).toBe(true);
    expect([r.stdout, r.stderr, r.exitCode]).toEqual(['', '', 0]);
  });

  it('output before clear is discarded; output after it stays', () => {
    const r = execute('echo antes; clear; echo despues', base);
    expect(r.clear).toBe(true);
    expect(r.stdout).toBe('despues\n');
  });

  it('without clear, the result has no marker', () => {
    expect(execute('pwd', base).clear).toBeUndefined();
  });
});

describe('history', () => {
  it('numbers lines in bash format and includes the current one', () => {
    expect(sh(['cd /srv/lumen', 'ls -la', 'history']).out).toBe(
      '    1  cd /srv/lumen\n    2  ls -la\n    3  history\n',
    );
  });

  it('also stores failing lines, but not empty ones', () => {
    expect(sh(['nope', '   ', 'ls >x', 'history']).out).toBe(
      '    1  nope\n    2  ls >x\n    3  history\n',
    );
  });

  it('history N shows the last N; -c clears', () => {
    expect(sh(['pwd', 'ls', 'history 2']).out).toBe('    2  ls\n    3  history 2\n');
    expect(sh(['pwd', 'history -c', 'history']).out).toBe('    1  history\n');
  });

  it('history errors', () => {
    expect(sh('history abc')).toMatchObject({
      err: 'bash: history: abc: numeric argument required\n',
      code: 1,
    });
  });
});

describe('help', () => {
  it('lists the commands, in Spanish, and says it is a simulated environment', () => {
    const r = sh('help');
    expect(r.code).toBe(0);
    expect(r.out).toContain('terminal simulada');
    for (const cmd of ['cd', 'ls', 'cat', 'grep', 'head', 'tail', 'history', 'clear']) {
      expect(r.out).toMatch(new RegExp(`^  ${cmd}\\b`, 'm'));
    }
    expect(Math.max(...r.out.split('\n').map((l) => l.length))).toBeLessThanOrEqual(80);
  });

  it('mentions the available external commands', () => {
    const r = execute('help', base, {
      docker: (_a, _s, state) => ({ state, stdout: '', stderr: '', exitCode: 0 }),
    });
    expect(r.stdout).toContain('También podés usar: docker.');
  });

  it('help <command> shows its line; an unknown one fails', () => {
    expect(sh('help grep').out).toContain('grep [-ivncABC]');
    expect(sh('help vim').code).toBe(1);
  });
});
