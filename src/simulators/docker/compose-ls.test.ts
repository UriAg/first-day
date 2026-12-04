import { describe, expect, it } from 'vitest';
import { run } from './machine';
import { testMachine } from './fixture';

const out = (line: string) =>
  run(testMachine(), line)
    .output.map((c) => c.text)
    .join('');

describe('docker compose ls', () => {
  it('lists projects from the labels, with Compose tabwriter widths', () => {
    expect(out('docker compose ls')).toMatchSnapshot();
    expect(out('docker compose ls -a')).toMatchSnapshot();
    expect(out('docker compose ls -q')).toMatchSnapshot();
  });

  it('takes no arguments', () => {
    expect(run(testMachine(), 'docker compose ls demo').exitCode).toBe(1);
  });
});
