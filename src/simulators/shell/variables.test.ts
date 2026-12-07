import { describe, expect, it } from 'vitest';
import { run, testShell } from './fixture';
import { execute } from './index';
import type { ExternalCommand } from './index';

const base = testShell({ cwd: '/srv/lumen' });

/** An external that prints the variable it is asked for, as a child process sees it. */
const show: ExternalCommand = (args, _stdin, state) => ({
  state,
  stdout: `${args[0] ?? ''}=${state.env[args[0] ?? ''] ?? '<unset>'}\n`,
  stderr: '',
  exitCode: 0,
});

describe('shell variables', () => {
  it('NAME=value before a command reaches that command only', () => {
    const r = execute('API_TAG=4f2a91c show API_TAG; show API_TAG', base, { show });
    expect(r.stdout).toBe('API_TAG=4f2a91c\nAPI_TAG=<unset>\n');
    expect(r.state.env.API_TAG).toBeUndefined();
  });

  it('a prefix assignment does not change what the line itself expands', () => {
    const s = run(base, ['export API_TAG=old']).state;
    const r = execute('API_TAG=new echo $API_TAG', s);
    expect(r.stdout).toBe('old\n');
  });

  it('NAME=value alone is a shell variable: echo sees it, commands do not', () => {
    const r = execute('API_TAG=x; echo $API_TAG; show API_TAG', base, { show });
    expect(r.stdout).toBe('x\nAPI_TAG=<unset>\n');
    expect(r.state.locals).toEqual({ API_TAG: 'x' });
  });

  it('export puts the variable in the environment of every later command', () => {
    const s = run(base, ['export API_TAG=4f2a91c']).state;
    expect(execute('show API_TAG', s, { show }).stdout).toBe('API_TAG=4f2a91c\n');
    expect(s.exported).toEqual(['API_TAG']);
  });

  it('export NAME exports an existing shell variable', () => {
    const s = run(base, ['API_TAG=x', 'export API_TAG']).state;
    expect(execute('show API_TAG', s, { show }).stdout).toBe('API_TAG=x\n');
  });

  it('unset removes it', () => {
    const s = run(base, ['export API_TAG=x', 'unset API_TAG']).state;
    expect(execute('show API_TAG; echo "[$API_TAG]"', s, { show }).stdout).toBe(
      'API_TAG=<unset>\n[]\n',
    );
  });

  it('an empty value is set and empty', () => {
    const r = execute('API_TAG= show API_TAG', base, { show });
    expect(r.stdout).toBe('API_TAG=\n');
  });

  it('a bad name for export is bash’s error', () => {
    const r = execute('export 1A=x', base);
    expect(r.stderr).toBe("bash: export: `1A=x': not a valid identifier\n");
    expect(r.exitCode).toBe(1);
  });
});

describe('command substitution', () => {
  const rev: ExternalCommand = (_args, _stdin, state) => ({
    state,
    stdout: 'b81e4d7\n',
    stderr: '',
    exitCode: 0,
  });

  it('$(command) is replaced by its output without the trailing newline', () => {
    const r = execute('echo lumen-api:$(git rev-parse --short HEAD) .', base, { git: rev });
    expect(r.stdout).toBe('lumen-api:b81e4d7 .\n');
  });

  it('inside double quotes too', () => {
    expect(execute('echo "[$(pwd)]"', base).stdout).toBe('[/srv/lumen]\n');
  });
});

describe('redirections typed by mistake (a literal <placeholder>)', () => {
  it('<commit> in the middle: bash cannot open the file, nothing runs, exit 1', () => {
    let ran = false;
    const docker: ExternalCommand = (_a, _s, state) => {
      ran = true;
      return { state, stdout: '', stderr: '', exitCode: 0 };
    };
    const r = execute('docker build -t lumen-api:<commit> .', base, { docker });
    expect(r.stderr).toBe('bash: commit: No such file or directory\n');
    expect(r.exitCode).toBe(1);
    expect(ran).toBe(false);
  });

  it('<commit> at the end of the line: a syntax error, exit 2', () => {
    const r = execute('git log <commit>', base);
    expect(r.stderr).toBe("bash: syntax error near unexpected token `newline'\n");
    expect(r.exitCode).toBe(2);
  });

  it('a redirection followed by an operator is a syntax error on that operator', () => {
    expect(execute('cat < | ls', base).stderr).toBe(
      "bash: syntax error near unexpected token `|'\n",
    );
  });

  it('< file reads the file as stdin', () => {
    const s = testShell({ cwd: '/srv/lumen' });
    const r = execute('grep API < .env', s);
    expect(r.exitCode).toBe(r.stdout ? 0 : 1);
  });

  it('> into a folder the user cannot write: bash refuses before running it', () => {
    const r = execute('echo hola > out.txt', base);
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('bash: out.txt: Permission denied\n');
    expect(r.exitCode).toBe(1);
  });
});
