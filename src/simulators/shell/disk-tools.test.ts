/**
 * Globs, `du`, `truncate`, `sudo` and `sh -c` (script section 11): the shell tools Act 8 uses to
 * find what fills a disk. GNU coreutils 9.4 and bash 5.2 on Ubuntu 24.04.
 */
import { describe, expect, it } from 'vitest';
import { run, testShell } from './fixture';
import { execute } from './shell';
import { putNode } from './fs';
import type { DirNode, ShellState } from './types';

/** A root-only folder like `/var/lib/docker/containers`, with two logs inside. */
function withRootOnly(state: ShellState): ShellState {
  const log = (size: number) => ({
    kind: 'file' as const,
    content: '',
    size,
    mode: '640',
    owner: 'root',
    group: 'root',
  });
  const folder: DirNode = {
    kind: 'dir',
    mode: '710',
    owner: 'root',
    group: 'root',
    children: {
      aaa: { kind: 'dir', mode: '710', children: { 'aaa-json.log': log(9_018_816_000) } },
      bbb: { kind: 'dir', mode: '710', children: { 'bbb-json.log': log(12_000) } },
    },
  };
  return { ...state, fs: putNode(state.fs, '/var/lib/logs', folder) };
}

const base = withRootOnly(testShell());
const sudoer = { ...base, sudoer: true };

function sh(lines: string | string[], state: ShellState = base) {
  const r = run(state, Array.isArray(lines) ? lines : [lines]);
  return { out: r.stdout, err: r.stderr, code: r.exitCode, state: r.state };
}

describe('globs', () => {
  it('a glob expands to the matching paths, sorted', () => {
    expect(sh('echo /home/dev/*').out).toBe('/home/dev/notas.txt\n');
    expect(sh('echo /srv/lumen/*.yaml /srv/lumen/?ompose.yaml').out).toBe(
      '/srv/lumen/compose.yaml /srv/lumen/compose.yaml\n',
    );
  });

  it('* does not match a leading dot unless the pattern starts with one', () => {
    expect(sh('echo /home/dev/.b*').out).toBe('/home/dev/.bashrc\n');
    expect(sh('echo /srv/lumen/*').out).toBe('/srv/lumen/compose.yaml /srv/lumen/data\n');
  });

  it('an unquoted variable is globbed too; a quoted one is not', () => {
    expect(sh(['x=/home/dev/*', 'echo $x']).out).toBe('/home/dev/notas.txt\n');
    expect(sh(['x=/home/dev/*', 'echo "$x"']).out).toBe('/home/dev/*\n');
  });

  it('a glob that matches nothing stays as typed', () => {
    expect(sh('echo /srv/*.nada').out).toBe('/srv/*.nada\n');
  });

  it('quoted glob characters match only themselves', () => {
    expect(sh("echo '/home/dev/*'").out).toBe('/home/dev/*\n');
    expect(sh('echo "/home/dev/"*').out).toBe('/home/dev/notas.txt\n');
  });

  it('a folder the user cannot read matches nothing: the asterisk reaches the command', () => {
    expect(sh('echo /var/lib/logs/*/*-json.log').out).toBe('/var/lib/logs/*/*-json.log\n');
  });
});

describe('du', () => {
  it('-sh adds up a folder in powers of 1024, rounded up, by 4 KiB blocks', () => {
    const r = sh('du -sh /var/lib/logs', { ...sudoer, user: 'root' });
    expect(r.out).toBe('8.4G\t/var/lib/logs\n');
    expect(r.code).toBe(0);
  });

  it('without -h it counts 1 KiB blocks', () => {
    const r = sh('du -s /srv/lumen/data');
    expect(r.out).toBe('4\t/srv/lumen/data\n');
  });

  it('-d 1 (and --max-depth=1) lists each folder below, then the total', () => {
    const root = { ...base, user: 'root' };
    const expected = '8.4G\t/var/lib/logs/aaa\n16K\t/var/lib/logs/bbb\n8.4G\t/var/lib/logs\n';
    expect(sh('du -h -d 1 /var/lib/logs', root).out).toBe(expected);
    expect(sh('du -h --max-depth=1 /var/lib/logs', root).out).toBe(expected);
  });

  it('a folder it cannot read: the error, the folder itself counted, exit 1', () => {
    const r = sh('du -sh /var/lib/logs');
    expect(r.err).toBe("du: cannot read directory '/var/lib/logs': Permission denied\n");
    expect(r.out).toBe('4.0K\t/var/lib/logs\n');
    expect(r.code).toBe(1);
  });

  it('a path that does not exist', () => {
    const r = sh('du -sh /nada');
    expect(r.err).toBe("du: cannot access '/nada': No such file or directory\n");
    expect(r.code).toBe(1);
  });

  it('-s with a depth other than 0 is a usage error', () => {
    const r = sh('du -s -d 1 /tmp');
    expect(r.err).toBe(
      "du: warning: summarizing conflicts with --max-depth=1\nTry 'du --help' for more information.\n",
    );
    expect(r.code).toBe(1);
  });

  it('-x skips another filesystem mounted below (the mount point included)', () => {
    const mounted: DirNode = { kind: 'dir', children: {}, mount: 'overlay', hiddenBytes: 1 << 30 };
    const state = { ...base, fs: putNode(base.fs, '/srv/lumen/data/merged', mounted) };
    expect(sh('du -sh /srv/lumen/data', state).out).toBe('1.1G\t/srv/lumen/data\n');
    expect(sh('du -shx /srv/lumen/data', state).out).toBe('4.0K\t/srv/lumen/data\n');
  });
});

describe('truncate', () => {
  it('-s 0 empties a file and keeps it', () => {
    const r = sh(['truncate -s 0 /home/dev/notas.txt', 'ls -l /home/dev/notas.txt']);
    expect(r.out).toMatch(/^-rw-r--r-- 1 dev dev 0 /);
    expect(r.code).toBe(0);
  });

  it('creates the file unless -c', () => {
    expect(sh(['truncate -s 10K /tmp/a', 'wc -c /tmp/a']).out).toBe('10240 /tmp/a\n');
    expect(sh(['truncate -c -s 0 /tmp/b', 'ls /tmp/b']).err).toBe(
      "ls: cannot access '/tmp/b': No such file or directory\n",
    );
  });

  it('without a size it is a usage error', () => {
    const r = sh('truncate /tmp/a');
    expect(r.err).toBe(
      "truncate: you must specify either '--size' or '--reference'\nTry 'truncate --help' for more information.\n",
    );
    expect(r.code).toBe(1);
  });

  it('a file the user cannot write', () => {
    const r = sh('truncate -s 0 /srv/lumen/compose.yaml');
    expect(r.err).toBe(
      "truncate: cannot open '/srv/lumen/compose.yaml' for writing: Permission denied\n",
    );
    expect(r.code).toBe(1);
  });
});

describe('what du and ls -l measured', () => {
  const root = { ...sudoer, user: 'root', cwd: '/var/lib' };
  const measured = (line: string, state: ShellState = root) =>
    (execute(line, state).measured ?? []).map((m) => [m.path, m.line]);

  it('every du line names the absolute path it measured, however the operand was written', () => {
    expect(measured('du -s logs/aaa/')).toEqual([['/var/lib/logs/aaa', '8807444\tlogs/aaa']]);
    expect(measured('du -h -d 1 ./logs')).toEqual([
      ['/var/lib/logs/aaa', '8.4G\t./logs/aaa'],
      ['/var/lib/logs/bbb', '16K\t./logs/bbb'],
      ['/var/lib/logs', '8.4G\t./logs'],
    ]);
    expect(measured('du -sh .', { ...root, cwd: '/var/lib/logs/aaa' })).toEqual([
      ['/var/lib/logs/aaa', '8.4G\t.'],
    ]);
  });

  it('du -a lists the files too, each with its path', () => {
    expect(measured('du -ah logs/bbb')).toEqual([
      ['/var/lib/logs/bbb/bbb-json.log', '12K\tlogs/bbb/bbb-json.log'],
      ['/var/lib/logs/bbb', '16K\tlogs/bbb'],
    ]);
  });

  it('ls -l names each file it lists; a folder’s line is its own block, not a measure', () => {
    expect(measured('ls -l logs/bbb').map(([path]) => path)).toEqual([
      '/var/lib/logs/bbb/bbb-json.log',
    ]);
    expect(measured('ls -l logs')).toEqual([]);
    expect(measured('ls logs/bbb')).toEqual([]);
  });

  it('through sudo and sh -c the lines are still noted', () => {
    const user = { ...sudoer, cwd: '/var/lib' };
    expect(measured("sudo sh -c 'du -s logs/bbb'", user)).toEqual([
      ['/var/lib/logs/bbb', '16\tlogs/bbb'],
    ]);
  });
});

describe('sudo', () => {
  it('runs the command as root', () => {
    expect(sh('sudo whoami', sudoer)).toMatchObject({ out: 'root\n', code: 0 });
    expect(sh('sudo du -sh /var/lib/logs', sudoer).out).toBe('8.4G\t/var/lib/logs\n');
  });

  it('the session stays the user’s', () => {
    expect(sh(['sudo whoami', 'whoami'], sudoer).out).toBe('dev\n');
  });

  it('the user’s shell expands the glob before sudo runs: the folder is unreadable, so du gets it literally', () => {
    const r = sh('sudo du -sh /var/lib/logs/*/*-json.log', sudoer);
    expect(r.err).toBe(
      "du: cannot access '/var/lib/logs/*/*-json.log': No such file or directory\n",
    );
    expect(r.code).toBe(1);
  });

  it('sudo sh -c expands the glob as root', () => {
    const r = sh("sudo sh -c 'du -sh /var/lib/logs/*/*-json.log'", sudoer);
    expect(r.out).toBe(
      '8.4G\t/var/lib/logs/aaa/aaa-json.log\n12K\t/var/lib/logs/bbb/bbb-json.log\n',
    );
    expect(r.code).toBe(0);
  });

  it('what root writes stays written', () => {
    const r = sh(["sudo sh -c 'echo hola > /root/nota'", 'sudo cat /root/nota'], sudoer);
    expect(r.out).toBe('hola\n');
  });

  it('a user not in the sudoers file gets sudo’s refusal', () => {
    // TODO(reference): sudo's exact lines on Ubuntu 24.04 without a password prompt (C8-05).
    const r = sh('sudo whoami', { ...base, sudoer: false });
    expect(r.err).toBe('dev is not in the sudoers file.  This incident will be reported.\n');
    expect(r.code).toBe(1);
  });

  it('a shell builtin is not a command sudo can find', () => {
    expect(sh('sudo cd /root', sudoer)).toMatchObject({
      err: 'sudo: cd: command not found\n',
      code: 1,
    });
  });

  it('a root shell is not simulated, and says so', () => {
    for (const line of ['sudo -i', 'sudo su', 'sudo bash']) {
      const r = sh(line, sudoer);
      expect(r.err).toMatch(/^simulador: la shell de root todavía no está disponible/);
      expect(r.code).toBe(1);
    }
  });
});
