import { describe, expect, it } from 'vitest';
import { workstation } from '../chapters/docker/tests/harness';
import { notebookFilesWithStaging } from '../chapters/docker/world/notebook';
import { run as runWorkstation, type Workstation } from '../simulators/ssh';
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
