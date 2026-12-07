/**
 * Redirections (script D136, section 7 "Added for Act 6"): bash opens the files before the
 * command runs, applies them left to right, and the command's output goes where they say.
 */
import { describe, expect, it } from 'vitest';
import { lookup } from './fs';
import { testShell } from './fixture';
import { execute } from './shell';
import type { ExternalCommand, FsNode, ShellState } from './types';

const home = (): ShellState => ({
  ...testShell(),
  umask: '002',
  now: Date.UTC(2025, 11, 12, 9, 41),
});

const node = (state: ShellState, path: string): FsNode | undefined => {
  const found = lookup(state.fs, '/', path, 'root');
  return found.ok ? found.node : undefined;
};
const content = (state: ShellState, path: string) => {
  const n = node(state, path);
  return n?.kind === 'file' ? n.content : undefined;
};

/** Writes one line to each stream. */
const both: ExternalCommand = (_args, _stdin, state, context) => ({
  state,
  stdout: `out tty=${context.stdoutIsTTY}\n`,
  stderr: 'err line\n',
  exitCode: 0,
});

/** Fails without writing anything to stdout. */
const failing: ExternalCommand = (_args, _stdin, state) => ({
  state,
  stdout: '',
  stderr: 'boom\n',
  exitCode: 2,
});

describe('> and >>', () => {
  it('> writes stdout to a new file, owned by the user, with the umask and the time', () => {
    const r = execute('echo hola > out.txt', home());
    expect(r.stdout).toBe('');
    expect(r.exitCode).toBe(0);
    const n = node(r.state, '/home/dev/out.txt');
    expect(n).toMatchObject({
      kind: 'file',
      content: 'hola\n',
      owner: 'dev',
      group: 'dev',
      mode: '664',
      mtime: Date.UTC(2025, 11, 12, 9, 41),
    });
  });

  it('> truncates an existing file; >> appends to it', () => {
    let s = execute('echo uno > f', home()).state;
    s = execute('echo dos >> f', s).state;
    expect(content(s, '/home/dev/f')).toBe('uno\ndos\n');
    s = execute('echo tres > f', s).state;
    expect(content(s, '/home/dev/f')).toBe('tres\n');
  });

  it('the file is created before the command runs: a failed command leaves it empty', () => {
    const r = execute('failing > dump.sql', home(), { failing });
    expect(r.exitCode).toBe(2);
    expect(r.stderr).toBe('boom\n');
    expect(content(r.state, '/home/dev/dump.sql')).toBe('');
  });

  it('the command sees its stdout is not a terminal', () => {
    const r = execute('both > f', home(), { both });
    expect(content(r.state, '/home/dev/f')).toBe('out tty=false\n');
    expect(r.stderr).toBe('err line\n');
  });

  it('a redirection can go before the command', () => {
    const r = execute('> f echo hola', home());
    expect(content(r.state, '/home/dev/f')).toBe('hola\n');
  });

  it('onto a directory: Is a directory, exit 1, nothing runs', () => {
    let ran = false;
    const spy: ExternalCommand = (_a, _s, state) => {
      ran = true;
      return { state, stdout: '', stderr: '', exitCode: 0 };
    };
    const r = execute('spy > /tmp', home(), { spy });
    expect(r.stderr).toBe('bash: /tmp: Is a directory\n');
    expect(r.exitCode).toBe(1);
    expect(ran).toBe(false);
  });

  it('into a folder the user cannot write: Permission denied', () => {
    const r = execute('echo x > /srv/lumen/x.txt', home());
    expect(r.stderr).toBe('bash: /srv/lumen/x.txt: Permission denied\n');
    expect(r.exitCode).toBe(1);
  });

  it('into a missing folder: No such file or directory', () => {
    const r = execute('echo x > /srv/nada/x.txt', home());
    expect(r.stderr).toBe('bash: /srv/nada/x.txt: No such file or directory\n');
  });

  it('onto a read-only mount: Read-only file system', () => {
    const s = { ...home(), user: 'root', readOnly: ['/srv/lumen'], name: 'sh' };
    const r = execute('echo x > /srv/lumen/.env', s);
    expect(r.stderr).toBe('sh: /srv/lumen/.env: Read-only file system\n');
  });
});

describe('2>, 2>/dev/null, &> and 2>&1', () => {
  it('2> sends stderr to the file; stdout stays on the terminal', () => {
    const r = execute('both 2> err.txt', home(), { both });
    expect(r.stdout).toBe('out tty=true\n');
    expect(r.stderr).toBe('');
    expect(content(r.state, '/home/dev/err.txt')).toBe('err line\n');
  });

  it('2>/dev/null discards stderr', () => {
    const r = execute('both 2>/dev/null', home(), { both });
    expect(r.stderr).toBe('');
    expect(r.stdout).toBe('out tty=true\n');
  });

  it('&> sends both to the file', () => {
    const r = execute('both &> all.txt', home(), { both });
    expect(r.stdout + r.stderr).toBe('');
    expect(content(r.state, '/home/dev/all.txt')).toBe('out tty=false\nerr line\n');
  });

  it('> f 2>&1 sends both to f; 2>&1 > f sends stderr where stdout was (the terminal)', () => {
    const a = execute('both > f 2>&1', home(), { both });
    expect(content(a.state, '/home/dev/f')).toBe('out tty=false\nerr line\n');
    const b = execute('both 2>&1 > f', home(), { both });
    expect(content(b.state, '/home/dev/f')).toBe('out tty=false\n');
    expect(b.stdout).toBe('err line\n');
  });

  it('>&2 sends stdout to stderr', () => {
    const r = execute('echo hola >&2', home());
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('hola\n');
  });

  it('redirections combine with pipes and &&', () => {
    const r = execute('cat notas.txt | grep o > o.txt && wc -l o.txt', home());
    expect(r.stdout).toBe('2 o.txt\n');
    expect(content(r.state, '/home/dev/o.txt')).toBe('uno\ndos\n');
  });

  it('< feeds a file to stdin', () => {
    expect(execute('wc -l < notas.txt', home()).stdout).toBe('3\n');
  });
});

describe('a stand-in file keeps its real size', () => {
  const dump: ExternalCommand = (_a, _s, state) => ({
    state,
    stdout: '',
    stderr: '',
    exitCode: 0,
    output: [{ stream: 'stdout', text: '-- MySQL dump\n', bytes: 48_200_000 }],
  });

  it('ls -lh shows the size the chunk stood for; cat > copy keeps it', () => {
    let s = execute('dump > d.sql', home(), { dump }).state;
    expect(execute('ls -lh d.sql', s).stdout).toBe('-rw-rw-r-- 1 dev dev 46M Dec 12 09:41 d.sql\n');
    s = execute('cat d.sql > copy.sql', s).state;
    expect(execute('wc -c copy.sql', s).stdout).toBe('48200000 copy.sql\n');
  });
});

describe('rm, wc, date, exec', () => {
  it('rm removes the user own files; missing ones and folders fail', () => {
    let s = execute('echo x > f', home()).state;
    const r = execute('rm f', s);
    expect(r.exitCode).toBe(0);
    s = r.state;
    expect(node(s, '/home/dev/f')).toBeUndefined();
    expect(execute('rm f', s).stderr).toBe("rm: cannot remove 'f': No such file or directory\n");
    expect(execute('rm -f f', s).exitCode).toBe(0);
    expect(execute('rm /tmp', s).stderr).toBe("rm: cannot remove '/tmp': Is a directory\n");
    expect(execute('rm /srv/lumen/.env', s).stderr).toBe(
      "rm: cannot remove '/srv/lumen/.env': Permission denied\n",
    );
  });

  it('wc: one count of one input as is; several counts in columns as wide as the size', () => {
    const s = home();
    expect(execute('wc -l notas.txt', s).stdout).toBe('3 notas.txt\n');
    expect(execute('wc notas.txt', s).stdout).toBe(' 3  3 13 notas.txt\n');
    expect(execute('cat notas.txt | wc', s).stdout).toBe('      3       3      13\n');
    expect(execute('wc -l notas.txt .bashrc', s).stdout).toBe(
      ' 3 notas.txt\n 1 .bashrc\n 4 total\n',
    );
  });

  it('date and date +%F in UTC', () => {
    const s = home();
    expect(execute('date', s).stdout).toBe('Fri Dec 12 09:41:00 UTC 2025\n');
    expect(execute('date +%F', s).stdout).toBe('2025-12-12\n');
    expect(execute('echo lumen-$(date +%F).sql', s).stdout).toBe('lumen-2025-12-12.sql\n');
    expect(execute('date +%q', s).stderr).toMatch(/^simulador: /);
  });

  it('exec runs the command in place of the shell', () => {
    const r = execute('exec echo hola', home());
    expect(r.stdout).toBe('hola\n');
  });
});

describe('a line can stop on a question and resume with the answer', () => {
  /** Asks on the terminal; with an answer (or a pipe) it reads it. */
  const prune: ExternalCommand = (_args, stdin, state, context) => {
    const question = context.answer === undefined ? 'Sure? [y/N] ' : '';
    const answer = context.answer ?? (context.stdinIsTTY ? undefined : stdin.split('\n')[0]);
    if (answer === undefined) {
      return { state, stdout: question, stderr: '', exitCode: 0, asked: { argv: ['prune'] } };
    }
    return { state, stdout: question + (answer === 'y' ? 'done\n' : ''), stderr: '', exitCode: 0 };
  };

  it('stops at the question, then runs the rest of the line', () => {
    const first = execute('prune && echo after', home(), { prune });
    expect(first.stdout).toBe('Sure? [y/N] ');
    expect(first.pending).toEqual({ item: 0, ask: { argv: ['prune'] } });
    const second = execute(
      'prune && echo after',
      first.state,
      { prune },
      {
        resume: { item: 0, answer: 'y' },
      },
    );
    expect(second.stdout).toBe('done\nafter\n');
    expect(second.state.history).toEqual(['prune && echo after']);
  });

  it('a piped answer needs no question on the terminal', () => {
    const r = execute('echo N | prune', home(), { prune });
    expect(r.pending).toBeUndefined();
    expect(r.stdout).toBe('Sure? [y/N] ');
  });
});
