import { describe, expect, it } from 'vitest';
import { testMachine } from './fixture';
import { run } from './machine';

const err = (line: string) => {
  const result = run(testMachine(), line);
  return { text: result.output.map((c) => c.text).join(''), exit: result.exitCode };
};

// Texts from the reference stack (Engine 29, Compose v5): reference/outputs.
describe('wrong number of arguments, as the CLI words it', () => {
  it('exact and "no arguments" end in "Run"', () => {
    expect(err('docker logs')).toEqual({
      text: "docker: 'docker logs' requires 1 argument\n\nUsage:  docker logs [OPTIONS] CONTAINER\n\nRun 'docker logs --help' for more information\n",
      exit: 1,
    });
    expect(err('docker ps x').text).toBe(
      "docker: 'docker ps' accepts no arguments\n\nUsage:  docker ps [OPTIONS]\n\nRun 'docker ps --help' for more information\n",
    );
  });

  it('"at least" ends in "See"', () => {
    expect(err('docker inspect').text).toBe(
      "docker: 'docker inspect' requires at least 1 argument\n\nUsage:  docker inspect [OPTIONS] NAME|ID [NAME|ID...]\n\nSee 'docker inspect --help' for more information\n",
    );
  });

  it('Compose uses its own Cobra messages', () => {
    expect(err('docker compose ls x').text).toBe('unknown command "x" for "docker compose ls"\n');
    expect(err('cd /srv/demo && docker compose exec app')).toEqual({
      text: 'requires at least 2 arg(s), only received 1\n',
      exit: 1,
    });
  });
});
