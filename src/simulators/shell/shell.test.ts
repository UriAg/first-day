import { describe, expect, it } from 'vitest';
import { run, testShell } from './fixture';
import { createFS, createShell, execute, lookup, normalizePath, promptText } from './index';
import type { ExternalCommand } from './index';

const base = testShell();

describe('createShell and promptText', () => {
  it('starts in home, like an SSH login', () => {
    expect(base.cwd).toBe('/home/dev');
    expect(base.history).toEqual([]);
    expect(base.env).toMatchObject({ HOME: '/home/dev', USER: 'dev', PWD: '/home/dev' });
  });

  it('the prompt abbreviates home as ~', () => {
    expect(promptText(base)).toBe('dev@prod-01:~$ ');
    expect(promptText(run(base, ['cd /srv/lumen']).state)).toBe('dev@prod-01:/srv/lumen$ ');
    expect(promptText(run(base, ['cd /']).state)).toBe('dev@prod-01:/$ ');
  });

  it('the prompt abbreviates home subdirectories, but not paths that merely share the prefix', () => {
    const fs = createFS({}, ['/home/dev/proyectos', '/home/devops']);
    const s = createShell({ user: 'dev', host: 'prod-01', home: '/home/dev', fs });
    expect(promptText(run(s, ['cd proyectos']).state)).toBe('dev@prod-01:~/proyectos$ ');
    expect(promptText(run(s, ['cd /home/devops']).state)).toBe('dev@prod-01:/home/devops$ ');
  });

  it('root ends the prompt with #', () => {
    const s = createShell({
      user: 'root',
      host: 'prod-01',
      home: '/root',
      fs: createFS({}, ['/root']),
    });
    expect(promptText(s)).toBe('root@prod-01:~# ');
  });

  it('accepts an initial cwd and extra variables', () => {
    const s = testShell({ cwd: '/srv/lumen', env: { LANG: 'C.UTF-8' } });
    expect(s.cwd).toBe('/srv/lumen');
    expect(s.env['LANG']).toBe('C.UTF-8');
    expect(s.env['PWD']).toBe('/srv/lumen');
  });
});

describe('pipes, && and ;', () => {
  it('cat .env | grep -i key: the output of one is the input of the other', () => {
    const r = execute('cat /srv/lumen/.env | grep -i key', base);
    expect([r.stdout, r.stderr, r.exitCode]).toEqual(['PAYMENT_API_KEY=pk_test_123\n', '', 0]);
  });

  it('chains several pipes', () => {
    expect(execute('cat /srv/lumen/.env | grep -v DB | head -n 1', base).stdout).toBe(
      'PAYMENT_API_KEY=pk_test_123\n',
    );
  });

  it("the exit code of a pipe is the last command's", () => {
    expect(execute('cat nope | grep x', base).exitCode).toBe(1);
    expect(execute('grep NADA /srv/lumen/.env | cat', base).exitCode).toBe(0);
  });

  it('stderr does not go through the pipe: it goes straight to the terminal', () => {
    const r = execute('cat nope | grep x', base);
    expect(r.stderr).toBe('cat: nope: No such file or directory\n');
    expect(r.stdout).toBe('');
  });

  it('&& stops if the previous command fails', () => {
    const r = execute('cd /nope && ls', base);
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('bash: cd: /nope: No such file or directory\n');
    expect(r.exitCode).toBe(1);
  });

  it('&& continues if the previous one worked, and the state flows to the next command', () => {
    const r = execute('cd /srv/lumen && cat compose.yaml | head -n 1', base);
    expect(r.stdout).toBe('services:\n');
    expect(r.state.cwd).toBe('/srv/lumen');
  });

  it('; runs the next one even if the previous fails', () => {
    const r = execute('cd /nope; pwd', base);
    expect(r.stdout).toBe('/home/dev\n');
    expect(r.exitCode).toBe(0);
  });

  it('a stopped && skips until the next ;', () => {
    expect(execute('false_cmd && echo a && echo b; echo c', base).stdout).toBe('c\n');
  });

  it('variables expand when each command runs', () => {
    expect(execute('cd /srv && echo $PWD', base).stdout).toBe('/srv\n');
  });

  it('a cd inside a pipe does not change the directory (it runs in a subshell)', () => {
    expect(execute('cd /srv | cat', base).state.cwd).toBe('/home/dev');
  });

  it('output keeps the real order of stdout and stderr', () => {
    const r = execute('echo a; cat nope; echo b', base);
    expect(r.output).toEqual([
      { stream: 'stdout', text: 'a\n' },
      { stream: 'stderr', text: 'cat: nope: No such file or directory\n' },
      { stream: 'stdout', text: 'b\n' },
    ]);
    expect(r.stdout).toBe('a\nb\n');
  });

  it('a syntax error runs nothing on the line', () => {
    const r = execute('cd /srv; ls >', base);
    expect(r.state.cwd).toBe('/home/dev');
    expect(r.stdout).toBe('');
    expect(r.exitCode).toBe(2);
  });

  it('an empty line does nothing and is not stored in history', () => {
    const r = execute('   ', base);
    expect(r).toMatchObject({ stdout: '', stderr: '', exitCode: 0 });
    expect(r.state.history).toEqual([]);
  });
});

describe('missing commands, non-simulated commands and paths', () => {
  it('a missing command gives command not found and exit 127', () => {
    expect(execute('lsx -la', base)).toMatchObject({
      stderr: 'lsx: command not found\n',
      exitCode: 127,
    });
  });

  it('a real command that is not simulated says so, instead of claiming it does not exist', () => {
    const r = execute('curl localhost', base);
    expect(r.stderr).toMatch(/^simulador: curl existe en un servidor real/);
    expect(r.exitCode).toBe(127);
  });

  it("sudo nano opens the editor as root, and the session stays the user's", () => {
    const r = execute('sudo nano compose.yaml', { ...base, sudoer: true });
    expect(r.state.editing).toMatchObject({ user: 'root', writable: true });
    expect(r.state.user).toBe(base.user);
  });

  it('an editor opens the file for the terminal; piped, it needs a terminal', () => {
    for (const editor of ['nano', 'vi', 'vim']) {
      const r = execute(`${editor} compose.yaml`, base);
      expect(r.exitCode).toBe(0);
      // No such file in the home: a new one, created on save.
      expect(r.state.editing).toMatchObject({ path: '/home/dev/compose.yaml', existed: false });
    }
    const piped = execute('echo x | nano compose.yaml', base);
    expect(piped.stderr).toMatch(/necesita una terminal/);
  });

  it('running a path: missing, a directory or without execute permission', () => {
    expect(execute('./deploy.sh', base)).toMatchObject({
      stderr: 'bash: ./deploy.sh: No such file or directory\n',
      exitCode: 127,
    });
    expect(execute('/srv', base)).toMatchObject({
      stderr: 'bash: /srv: Is a directory\n',
      exitCode: 126,
    });
    expect(execute('./notas.txt', base)).toMatchObject({
      stderr: 'bash: ./notas.txt: Permission denied\n',
      exitCode: 126,
    });
  });
});

describe('external commands', () => {
  const calls: { args: string[]; stdin: string }[] = [];
  const fake: ExternalCommand = (args, stdin, state) => {
    calls.push({ args, stdin });
    if (args[0] === 'fail') return { state, stdout: '', stderr: 'fake: boom\n', exitCode: 3 };
    return {
      state,
      stdout: `fake ${args.join(',')} stdin=${JSON.stringify(stdin)}\n`,
      stderr: '',
      exitCode: 0,
    };
  };

  it('resolve before command not found and receive argv without the name', () => {
    const r = execute('fake ps -a', base, { fake });
    expect(r).toMatchObject({ stdout: 'fake ps,-a stdin=""\n', exitCode: 0 });
  });

  it('receive stdin from a pipe', () => {
    const r = execute('echo hola | fake x', base, { fake });
    expect(r.stdout).toBe('fake x stdin="hola\\n"\n');
  });

  it('$? is the exit code of the last command, on the same line or the next one', () => {
    expect(execute('fake fail; echo $?', base, { fake }).stdout).toBe('3\n');
    expect(execute('echo "${?}"', base).stdout).toBe('0\n');
    const after = execute('fake fail', base, { fake }).state;
    expect(execute('echo $?', after).stdout).toBe('3\n');
    expect(execute('echo $? $?', execute('echo ok', after).state).stdout).toBe('0 0\n');
  });

  it('their output can be filtered with grep and their error stops an &&', () => {
    expect(execute('fake logs | grep -c logs', base, { fake }).stdout).toBe('1\n');
    const r = execute('fake fail && echo no', base, { fake });
    expect(r).toMatchObject({ stdout: '', stderr: 'fake: boom\n', exitCode: 3 });
  });

  it('builtins take priority, and without externals the name does not exist', () => {
    expect(execute('fake', base).stderr).toBe('fake: command not found\n');
    expect(execute('constructor', base, { fake }).exitCode).toBe(127);
  });
});

describe('immutability and determinism', () => {
  it('execute does not mutate the given state', () => {
    const state = testShell();
    const snapshot = structuredClone(state);
    execute('cd /srv/lumen && ls -la && cat .env | grep KEY; history -c; history', state);
    execute('cd -', state);
    expect(state).toEqual(snapshot);
  });

  it('the same state and line always give the same result', () => {
    const a = execute('cd /srv/lumen && ls -la; grep -n = .env', base);
    const b = execute('cd /srv/lumen && ls -la; grep -n = .env', base);
    expect(a).toEqual(b);
  });
});

describe('virtual filesystem', () => {
  it('createFS creates intermediate and empty directories', () => {
    const fs = createFS({ '/a/b/c.txt': 'x' }, ['/d/e']);
    expect(lookup(fs, '/', '/a/b', 'dev')).toMatchObject({ ok: true, node: { kind: 'dir' } });
    expect(lookup(fs, '/', '/a/b/c.txt', 'dev')).toMatchObject({
      ok: true,
      node: { kind: 'file', content: 'x' },
    });
    expect(lookup(fs, '/', '/d/e', 'dev')).toMatchObject({ ok: true, path: '/d/e' });
  });

  it('createFS rejects relative paths and file/directory clashes', () => {
    expect(() => createFS({ 'a.txt': '' })).toThrow();
    expect(() => createFS({ '/a': '', '/a/b': '' })).toThrow();
  });

  it('normalizePath resolves ., .., // and ~', () => {
    expect(normalizePath('/srv//lumen/./data/../')).toBe('/srv/lumen');
    expect(normalizePath('../x', '/srv/lumen')).toBe('/srv/x');
    expect(normalizePath('/../..')).toBe('/');
    expect(normalizePath('~/notas.txt', '/', '/home/dev')).toBe('/home/dev/notas.txt');
    expect(normalizePath('~', '/srv', '/home/dev')).toBe('/home/dev');
  });

  it('lookup walks like the kernel: a file in the middle of the path gives Not a directory', () => {
    expect(lookup(base.fs, '/', '/srv/lumen/.env/..', 'dev')).toEqual({
      ok: false,
      error: 'ENOTDIR',
    });
    expect(lookup(base.fs, '/', '/srv/lumen/.env/', 'dev')).toEqual({
      ok: false,
      error: 'ENOTDIR',
    });
    expect(lookup(base.fs, '/', '/root/secreto.txt', 'dev')).toEqual({
      ok: false,
      error: 'EACCES',
    });
    expect(lookup(base.fs, '/', '/root/secreto.txt', 'root')).toMatchObject({ ok: true });
  });
});

describe('2>&1', () => {
  /** A program that writes one line to each stream. */
  const both: ExternalCommand = (_args, _stdin, state, context) => ({
    state,
    stdout: `out tty=${context.stderrIsTTY}\n`,
    stderr: 'err line\n',
    exitCode: 0,
  });

  it('without it, stderr skips the pipe and goes to the terminal', () => {
    const r = execute('both | grep line', base, { both });
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('err line\n');
  });

  it('with it before the pipe, stderr goes through the pipe too', () => {
    const r = execute('both 2>&1 | grep line', base, { both });
    expect(r.stdout).toBe('err line\n');
    expect(r.stderr).toBe('');
  });

  it('the command knows its stderr is a pipe', () => {
    expect(execute('both 2>&1 | grep tty', base, { both }).stdout).toBe('out tty=false\n');
    expect(execute('both | grep tty', base, { both }).stdout).toBe('out tty=true\n');
  });

  it('without a pipe it changes nothing visible', () => {
    const r = execute('both 2>&1', base, { both });
    expect(r.stdout).toBe('out tty=true\nerr line\n');
  });

  it('it can go anywhere among the words, but needs a command', () => {
    expect(execute('both 2>&1 x | grep err', base, { both }).stdout).toBe('err line\n');
    expect(execute('2>&1', base, { both }).stderr).toMatch(
      /^simulador: una redirección sin comando/,
    );
  });

  it('a quoted "2>&1" is a word', () => {
    expect(execute("echo '2>&1'", base).stdout).toBe('2>&1\n');
  });

  it('descriptor copies other than 2>&1 and >&2 keep the honest message', () => {
    expect(execute('ls 2>&2', base).stderr).toMatch(/^simulador: esa redirección/);
    expect(execute('ls 3>x', base).stderr).toMatch(/^simulador: esa redirección/);
  });
});

describe('grep sees the raw text, color codes included', () => {
  const colored: ExternalCommand = (_args, _stdin, state) => ({
    state,
    stdout:
      '\x1b[31m[Nest] 1  - \x1b[39m12/09/2025, 9:24:31 AM   \x1b[31m  ERROR\x1b[39m \x1b[33m[CheckoutService] \x1b[39m\x1b[31mPAYMENT_API_KEY is not set\x1b[39m\n',
    stderr: '',
    exitCode: 0,
  });

  it('a pattern across a color code does not match; one inside a span does', () => {
    expect(
      execute("colored | grep 'ERROR \\[CheckoutService\\]'", base, { colored }).exitCode,
    ).toBe(1);
    expect(execute('colored | grep -c CheckoutService', base, { colored }).stdout).toBe('1\n');
    expect(execute('colored | grep -ci error', base, { colored }).stdout).toBe('1\n');
  });
});
