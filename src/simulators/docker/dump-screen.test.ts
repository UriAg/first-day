/**
 * M6.2's dumps (D241): a dump printed without `>` and `mysqldump` with no password option.
 */
import { describe, expect, it } from 'vitest';
import { ROOT_PASSWORD, stagingMachine } from './fixture-mysql';
import { run } from './machine';

const DUMP = `docker exec lumen-db sh -c 'mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen'`;

describe('a dump on the screen', () => {
  it('shows the warning, its first 12 lines, the simulator note and its last 3 lines; exit 0', () => {
    const r = run(stagingMachine(), DUMP);
    expect(r.exitCode).toBe(0);
    const err = r.output
      .filter((c) => c.stream === 'stderr')
      .map((c) => c.text)
      .join('');
    expect(err).toBe(
      'mysqldump: [Warning] Using a password on the command line interface can be insecure.\n',
    );
    const lines = r.output
      .filter((c) => c.stream === 'stdout')
      .map((c) => c.text)
      .join('')
      .split('\n');
    expect(lines).toHaveLength(12 + 1 + 3 + 1);
    expect(lines[0]).toBe('-- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)');
    expect(lines[6]).toMatch(/^\/\*!40101 SET /);
    expect(lines[12]).toMatch(
      /^simulador: \(…\d+ MB de SQL en pantalla: se muestran el principio y el final…\)$/,
    );
    expect(lines[15]).toMatch(/^-- Dump completed on /);
  });

  it('redirected to a file, the whole dump is written, and nothing is cut', () => {
    const r = run(stagingMachine(), `${DUMP} > /srv/backups/x.sql; head -1 /srv/backups/x.sql`);
    const out = r.output
      .filter((c) => c.stream === 'stdout')
      .map((c) => c.text)
      .join('');
    expect(out).toBe('-- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)\n');
    const tail = run(r.machine, 'tail -1 /srv/backups/x.sql');
    expect(tail.output.map((c) => c.text).join('')).toMatch(/^-- Dump completed on /);
    expect(run(r.machine, 'grep -c simulador /srv/backups/x.sql').output[0]?.text).toBe('0\n');
  });
});

describe('mysqldump with no password option', () => {
  it('does not prompt or warn: only the access-denied line (using password: NO), exit 2', () => {
    for (const line of [
      'docker exec lumen-db mysqldump -uroot --databases lumen > /srv/backups/x.sql',
      "docker exec lumen-db sh -c 'mysqldump -uroot --databases lumen' > /srv/backups/x.sql",
    ]) {
      const r = run(stagingMachine(), line);
      expect(r.exitCode, line).toBe(2);
      expect(r.output.map((c) => c.text).join('')).toBe(
        "mysqldump: Got error: 1045: Access denied for user 'root'@'localhost' (using password: NO) when trying to connect\n",
      );
      const ls = run(r.machine, 'ls -l /srv/backups/x.sql')
        .output.map((c) => c.text)
        .join('');
      expect(ls).toMatch(/ 0 [A-Z][a-z]{2} /);
    }
    expect(ROOT_PASSWORD).toBe('demo-root-staging');
  });
});
