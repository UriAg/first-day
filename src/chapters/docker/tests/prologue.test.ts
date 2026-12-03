/**
 * Prologue, "Connecting to the server" (script D20–D21): the Terminal opens on the notebook and
 * `ssh prod-01` reaches the server with the config and the key IT left in ~/.ssh.
 */
import { describe, expect, it } from 'vitest';
import { createMachine } from '../../../simulators/docker';
import { createFS, createShell } from '../../../simulators/shell';
import { createWorkstation, prompt, run, type Workstation } from '../../../simulators/ssh';
import { lumenBehaviors } from '../apps/lumen';
import { ACT1_START, act1World } from '../world/act1';
import { baseDirs, baseFiles, baseMeta } from '../world/files';
import {
  LAST_LOGIN,
  NOTEBOOK_ADDRESS,
  NOTEBOOK_HOST,
  PROD_01,
  notebookDirs,
  notebookFiles,
  notebookMeta,
} from '../world/notebook';

function start(): Workstation {
  const shell = (host: string, files: Record<string, string>, dirs: string[], meta = {}) =>
    createShell({ user: 'dev', host, home: '/home/dev', fs: createFS(files, dirs, meta) });
  return createWorkstation(
    shell(NOTEBOOK_HOST, notebookFiles, notebookDirs, notebookMeta),
    createMachine(shell('prod-01', baseFiles, baseDirs, baseMeta), act1World(), lumenBehaviors),
    PROD_01,
    LAST_LOGIN,
    NOTEBOOK_ADDRESS,
  );
}

const out = (r: ReturnType<typeof run>) => r.output.map((c) => c.text).join('');

describe('Prologue — connecting to prod-01', () => {
  it('the Terminal opens on the notebook, which has no Docker', () => {
    expect(prompt(start())).toBe('dev@lumen-nb:~$ ');
    expect(run(start(), 'docker ps').exitCode).toBe(127);
  });

  it('~/.ssh has the config, the keys and the right permissions', () => {
    const r = run(start(), 'ls -la .ssh');
    expect(out(r)).toMatch(/^drwx------ .* \.$/m);
    expect(out(r)).toMatch(/^-rw------- .* id_ed25519$/m);
    expect(out(run(start(), 'cat .ssh/config'))).toMatch(/HostName prod-01\.lumen\.example/);
  });

  it('ssh prod-01: Friday deploy as the last login, then the server with Docker', () => {
    const r = run(start(), 'ssh prod-01');
    expect(out(r)).toBe(
      'Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-49-generic x86_64)\n\n' +
        'Last login: Fri Dec  5 18:19:40 2025 from 10.8.0.14\n',
    );
    expect(prompt(r.workstation)).toBe('dev@prod-01:~$ ');
    const ps = run(r.workstation, 'docker ps');
    expect(out(ps)).toContain('lumen-api');
  });

  it('the next login shows this session', () => {
    let ws = run(start(), 'ssh prod-01').workstation;
    ws = run(ws, 'exit').workstation;
    const again = run(ws, 'ssh prod-01');
    expect(out(again)).toContain('Last login: Mon Dec  8 09:40:00 2025 from 10.8.0.23');
    expect(ACT1_START).toBe(Date.UTC(2025, 11, 8, 9, 40));
  });
});
