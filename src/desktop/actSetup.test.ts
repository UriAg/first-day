import { describe, expect, it } from 'vitest';
import { workstation } from '../chapters/docker/tests/harness';
import { notebookFilesWithStaging } from '../chapters/docker/world/notebook';
import {
  closeEditor,
  editing,
  run as runWorkstation,
  saveEditor,
  type Workstation,
} from '../simulators/ssh';
import { withActSetup } from './useShellSession';

const run = (ws: Workstation, line: string) => runWorkstation(ws, line);
const text = (r: ReturnType<typeof run>) => r.output.map((c) => c.text).join('');

describe('a terminal left open across an act change (playtest 2026-12-19)', () => {
  it('gets the new act’s ssh alias and sudo rights in place, and keeps its connection', () => {
    const connected = run(workstation(), 'ssh prod-01').workstation;
    expect(text(run(connected, 'sudo ls /'))).toMatch(/no está disponible/);

    const next = withActSetup(
      connected,
      { host: 'notebook', files: notebookFilesWithStaging, sudoer: false },
      { sudoer: true },
    );
    expect(next.connected).toBe(true);
    expect(text(run(next, 'sudo ls /'))).not.toMatch(/no está disponible|sudoers/);

    const notebook = run(next, 'exit').workstation;
    expect(text(run(notebook, 'cat ~/.ssh/config'))).toContain('Host staging-01');
  });
});

describe('the terminal editor (nano)', () => {
  it('opens a file, saves it with the user rights, and refuses where the user cannot write', () => {
    let ws = run(workstation(), 'ssh prod-01').workstation;
    ws = run(ws, 'cd /srv/lumen').workstation;
    const opened = run(ws, 'nano notas.txt').workstation;
    const open = editing(opened);
    expect(open).toMatchObject({ path: '/srv/lumen/notas.txt', existed: false });
    const saved = saveEditor(opened, 'hola\n');
    expect(saved.error).toBeUndefined();
    expect(saved.events[0]).toMatchObject({ type: 'file.saved', path: '/srv/lumen/notas.txt' });
    const back = closeEditor(saved.workstation);
    expect(editing(back)).toBeUndefined();
    expect(text(run(back, 'cat notas.txt'))).toBe('hola\n');

    const etc = run(back, 'nano /etc/hostname').workstation;
    expect(editing(etc)?.writable).toBe(false);
    expect(saveEditor(etc, 'x').error).toBe('Permission denied');
  });

  it('a container shell has no editor', () => {
    const ws = run(workstation(), 'ssh prod-01').workstation;
    const inside = run(ws, 'docker exec -it lumen-api sh').workstation;
    const r = run(inside, 'nano /app/package.json');
    expect(text(r)).toMatch(/nano: not found/);
    expect(editing(r.workstation)).toBeUndefined();
  });
});
