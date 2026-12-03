import { describe, expect, it } from 'vitest';
import { run, testShell } from './fixture';
import { createFS, createShell, execute, lookup, normalizePath, promptText } from './index';
import type { ExternalCommand } from './index';

const base = testShell();

describe('createShell y promptText', () => {
  it('arranca en el home, como un login SSH', () => {
    expect(base.cwd).toBe('/home/dev');
    expect(base.history).toEqual([]);
    expect(base.env).toMatchObject({ HOME: '/home/dev', USER: 'dev', PWD: '/home/dev' });
  });

  it('el prompt abrevia el home como ~', () => {
    expect(promptText(base)).toBe('dev@prod-01:~$ ');
    expect(promptText(run(base, ['cd /srv/lumen']).state)).toBe('dev@prod-01:/srv/lumen$ ');
    expect(promptText(run(base, ['cd /']).state)).toBe('dev@prod-01:/$ ');
  });

  it('el prompt abrevia subdirectorios del home, pero no rutas que solo empiezan igual', () => {
    const fs = createFS({}, ['/home/dev/proyectos', '/home/devops']);
    const s = createShell({ user: 'dev', host: 'prod-01', home: '/home/dev', fs });
    expect(promptText(run(s, ['cd proyectos']).state)).toBe('dev@prod-01:~/proyectos$ ');
    expect(promptText(run(s, ['cd /home/devops']).state)).toBe('dev@prod-01:/home/devops$ ');
  });

  it('root termina el prompt con #', () => {
    const s = createShell({
      user: 'root',
      host: 'prod-01',
      home: '/root',
      fs: createFS({}, ['/root']),
    });
    expect(promptText(s)).toBe('root@prod-01:~# ');
  });

  it('acepta un cwd inicial y variables extra', () => {
    const s = testShell({ cwd: '/srv/lumen', env: { LANG: 'C.UTF-8' } });
    expect(s.cwd).toBe('/srv/lumen');
    expect(s.env['LANG']).toBe('C.UTF-8');
    expect(s.env['PWD']).toBe('/srv/lumen');
  });
});

describe('pipes, && y ;', () => {
  it('cat .env | grep -i key: la salida de uno es la entrada del otro', () => {
    const r = execute('cat /srv/lumen/.env | grep -i key', base);
    expect([r.stdout, r.stderr, r.exitCode]).toEqual(['PAYMENT_API_KEY=pk_test_123\n', '', 0]);
  });

  it('se encadenan varios pipes', () => {
    expect(execute('cat /srv/lumen/.env | grep -v DB | head -n 1', base).stdout).toBe(
      'PAYMENT_API_KEY=pk_test_123\n',
    );
  });

  it('el exit code de un pipe es el del último comando', () => {
    expect(execute('cat nope | grep x', base).exitCode).toBe(1);
    expect(execute('grep NADA /srv/lumen/.env | cat', base).exitCode).toBe(0);
  });

  it('stderr no pasa por el pipe: sale directo a la terminal', () => {
    const r = execute('cat nope | grep x', base);
    expect(r.stderr).toBe('cat: nope: No such file or directory\n');
    expect(r.stdout).toBe('');
  });

  it('&& corta si el comando anterior falla', () => {
    const r = execute('cd /nope && ls', base);
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('bash: cd: /nope: No such file or directory\n');
    expect(r.exitCode).toBe(1);
  });

  it('&& sigue si el anterior anduvo, y el estado pasa de un comando al siguiente', () => {
    const r = execute('cd /srv/lumen && cat compose.yaml | head -n 1', base);
    expect(r.stdout).toBe('services:\n');
    expect(r.state.cwd).toBe('/srv/lumen');
  });

  it('; ejecuta el siguiente aunque el anterior falle', () => {
    const r = execute('cd /nope; pwd', base);
    expect(r.stdout).toBe('/home/dev\n');
    expect(r.exitCode).toBe(0);
  });

  it('un && cortado se saltea hasta el próximo ;', () => {
    expect(execute('false_cmd && echo a && echo b; echo c', base).stdout).toBe('c\n');
  });

  it('las variables se expanden cuando le toca a cada comando', () => {
    expect(execute('cd /srv && echo $PWD', base).stdout).toBe('/srv\n');
  });

  it('un cd dentro de un pipe no cambia el directorio (corre en una subshell)', () => {
    expect(execute('cd /srv | cat', base).state.cwd).toBe('/home/dev');
  });

  it('output conserva el orden real de stdout y stderr', () => {
    const r = execute('echo a; cat nope; echo b', base);
    expect(r.output).toEqual([
      { stream: 'stdout', text: 'a\n' },
      { stream: 'stderr', text: 'cat: nope: No such file or directory\n' },
      { stream: 'stdout', text: 'b\n' },
    ]);
    expect(r.stdout).toBe('a\nb\n');
  });

  it('un error de sintaxis no ejecuta nada de la línea', () => {
    const r = execute('cd /srv; ls > x', base);
    expect(r.state.cwd).toBe('/home/dev');
    expect(r.stdout).toBe('');
    expect(r.exitCode).toBe(2);
  });

  it('una línea vacía no hace nada y no entra al historial', () => {
    const r = execute('   ', base);
    expect(r).toMatchObject({ stdout: '', stderr: '', exitCode: 0 });
    expect(r.state.history).toEqual([]);
  });
});

describe('comandos inexistentes, no simulados y rutas', () => {
  it('un comando inexistente da command not found y exit 127', () => {
    expect(execute('lsx -la', base)).toMatchObject({
      stderr: 'lsx: command not found\n',
      exitCode: 127,
    });
  });

  it('un comando real que no está simulado lo dice, en vez de decir que no existe', () => {
    const r = execute('vim .env', base);
    expect(r.stderr).toMatch(/^simulador: vim existe en un servidor real/);
    expect(r.exitCode).toBe(127);
  });

  it('ejecutar una ruta: no existe, es un directorio o no tiene permiso de ejecución', () => {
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

describe('comandos externos', () => {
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

  it('se resuelven antes de dar command not found y reciben argv sin el nombre', () => {
    const r = execute('fake ps -a', base, { fake });
    expect(r).toMatchObject({ stdout: 'fake ps,-a stdin=""\n', exitCode: 0 });
  });

  it('reciben stdin de un pipe', () => {
    const r = execute('echo hola | fake x', base, { fake });
    expect(r.stdout).toBe('fake x stdin="hola\\n"\n');
  });

  it('su salida se puede filtrar con grep y su error corta un &&', () => {
    expect(execute('fake logs | grep -c logs', base, { fake }).stdout).toBe('1\n');
    const r = execute('fake fail && echo no', base, { fake });
    expect(r).toMatchObject({ stdout: '', stderr: 'fake: boom\n', exitCode: 3 });
  });

  it('los builtins tienen prioridad, y sin externals el nombre no existe', () => {
    expect(execute('fake', base).stderr).toBe('fake: command not found\n');
    expect(execute('constructor', base, { fake }).exitCode).toBe(127);
  });
});

describe('inmutabilidad y determinismo', () => {
  it('execute no muta el estado recibido', () => {
    const state = testShell();
    const snapshot = structuredClone(state);
    execute('cd /srv/lumen && ls -la && cat .env | grep KEY; history -c; history', state);
    execute('cd -', state);
    expect(state).toEqual(snapshot);
  });

  it('el mismo estado y la misma línea dan siempre el mismo resultado', () => {
    const a = execute('cd /srv/lumen && ls -la; grep -n = .env', base);
    const b = execute('cd /srv/lumen && ls -la; grep -n = .env', base);
    expect(a).toEqual(b);
  });
});

describe('filesystem virtual', () => {
  it('createFS crea los directorios intermedios y los vacíos', () => {
    const fs = createFS({ '/a/b/c.txt': 'x' }, ['/d/e']);
    expect(lookup(fs, '/', '/a/b', 'dev')).toMatchObject({ ok: true, node: { kind: 'dir' } });
    expect(lookup(fs, '/', '/a/b/c.txt', 'dev')).toMatchObject({
      ok: true,
      node: { kind: 'file', content: 'x' },
    });
    expect(lookup(fs, '/', '/d/e', 'dev')).toMatchObject({ ok: true, path: '/d/e' });
  });

  it('createFS rechaza rutas relativas y choques archivo/directorio', () => {
    expect(() => createFS({ 'a.txt': '' })).toThrow();
    expect(() => createFS({ '/a': '', '/a/b': '' })).toThrow();
  });

  it('normalizePath resuelve ., .., // y ~', () => {
    expect(normalizePath('/srv//lumen/./data/../')).toBe('/srv/lumen');
    expect(normalizePath('../x', '/srv/lumen')).toBe('/srv/x');
    expect(normalizePath('/../..')).toBe('/');
    expect(normalizePath('~/notas.txt', '/', '/home/dev')).toBe('/home/dev/notas.txt');
    expect(normalizePath('~', '/srv', '/home/dev')).toBe('/home/dev');
  });

  it('lookup recorre como el kernel: un archivo en medio de la ruta da Not a directory', () => {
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
