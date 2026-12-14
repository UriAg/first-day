import { describe, expect, it } from 'vitest';
import { nodeAt } from '../shell';
import { advanceWorld } from './clock';
import {
  behaviors,
  ROOT_PASSWORD,
  stagingHost,
  stagingMachine,
  stagingWorld,
} from './fixture-mysql';
import {
  cancelQuestion,
  createMachine,
  interrupt,
  pendingQuestion,
  prompt,
  run,
  type Machine,
} from './machine';
import { dumpInfo } from './mysql';
import { volumeFiles, volumeFilesOf } from './container-fs';
import { ANONYMOUS_LABEL } from './volumes';

type Result = ReturnType<typeof run>;
const text = (r: Result, stream?: 'stdout' | 'stderr') =>
  r.output
    .filter((c) => stream === undefined || c.stream === stream)
    .map((c) => c.text)
    .join('');
const sh = (m: Machine, line: string, tty = true) => run(m, line, {}, { tty });
function lines(m: Machine, ...input: string[]): Result {
  let r = sh(m, input[0] ?? '');
  for (const line of input.slice(1)) r = sh(r.machine, line);
  return r;
}
const file = (m: Machine, path: string) => {
  const node = nodeAt(m.host.fs, path);
  return node?.kind === 'file' ? node : undefined;
};
const later = (m: Machine, ms: number): Machine => ({
  ...m,
  world: advanceWorld(m.world, behaviors, ms),
});
const container = (m: Machine, name: string) => m.world.containers.find((c) => c.name === name);
const anonymousOf = (m: Machine, name: string) =>
  container(m, name)?.config.mounts.find(
    (x) => x.type === 'volume' && /^[0-9a-f]{64}$/.test(x.name),
  )?.name ?? '';

const DUMP = `docker exec lumen-db sh -c 'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen'`;
const MYSQL = `mysql -uroot -p${ROOT_PASSWORD}`;
const WARNING = (p: string) =>
  `${p}: [Warning] Using a password on the command line interface can be insecure.\n`;

describe('volumes: where data lives (act6-03…07)', () => {
  it('Compose creates its named volume with its four labels (act6-04)', () => {
    const m = stagingMachine();
    const volume = m.world.volumes.find((v) => v.name === 'lumen_dbdata');
    expect(Object.keys(volume?.labels ?? {})).toEqual([
      'com.docker.compose.config-hash',
      'com.docker.compose.project',
      'com.docker.compose.version',
      'com.docker.compose.volume',
    ]);
    expect(volume?.labels['com.docker.compose.config-hash']).toMatch(/^[0-9a-f]{64}$/);
  });

  it('a path the image declares with VOLUME gets a new anonymous volume when nothing mounts there (act6-05)', () => {
    const m = stagingMachine();
    const name = anonymousOf(m, 'lumen-redis');
    expect(name).toMatch(/^[0-9a-f]{64}$/);
    const r = sh(m, `docker volume inspect ${name}`);
    expect(text(r)).toContain(`"Labels": {\n            "${ANONYMOUS_LABEL}": ""\n        },`);
  });

  it('volume ls lists every volume sorted by name (act6-03)', () => {
    const m = stagingMachine();
    expect(text(sh(m, 'docker volume ls'))).toBe(
      `DRIVER    VOLUME NAME\nlocal     ${anonymousOf(m, 'lumen-redis')}\nlocal     lumen_dbdata\n`,
    );
    expect(text(sh(m, 'docker volume ls -q'))).toBe(
      `${anonymousOf(m, 'lumen-redis')}\nlumen_dbdata\n`,
    );
  });

  it(".Mounts lists the bind and the volume by destination, with Compose's Mode (act6-06)", () => {
    const r = sh(stagingMachine(), "docker inspect -f '{{json .Mounts}}' lumen-db");
    expect(text(r)).toBe(
      '[{"Type":"bind","Source":"/srv/lumen/seed","Destination":"/docker-entrypoint-initdb.d","Mode":"ro","RW":false,"Propagation":"rprivate"},{"Type":"volume","Name":"lumen_dbdata","Source":"/var/lib/docker/volumes/lumen_dbdata/_data","Destination":"/var/lib/mysql","Driver":"local","Mode":"rw","RW":true,"Propagation":""}]\n',
    );
  });

  it("an image's anonymous volume has an empty Mode (act6-07)", () => {
    const m = stagingMachine();
    const name = anonymousOf(m, 'lumen-redis');
    expect(text(sh(m, "docker inspect -f '{{json .Mounts}}' lumen-redis"))).toBe(
      `[{"Type":"volume","Name":"${name}","Source":"/var/lib/docker/volumes/${name}/_data","Destination":"/data","Driver":"local","Mode":"","RW":true,"Propagation":""}]\n`,
    );
  });

  it('a volume in use by a container cannot be removed; the error names the full ID (act6-16)', () => {
    const m = stagingMachine();
    const r = sh(m, 'docker volume rm lumen_dbdata');
    expect(r.exitCode).toBe(1);
    expect(text(r, 'stderr')).toBe(
      `Error response from daemon: remove lumen_dbdata: volume is in use - [${container(m, 'lumen-db')?.id ?? ''}]\n`,
    );
    expect(r.machine.world.volumes.some((v) => v.name === 'lumen_dbdata')).toBe(true);
  });

  it('a volume outlives its container: docker rm keeps it, rm -v removes only the anonymous ones', () => {
    const m = stagingMachine();
    const anon = anonymousOf(m, 'lumen-redis');
    const kept = lines(m, 'docker rm -f lumen-redis').machine;
    expect(kept.world.volumes.some((v) => v.name === anon)).toBe(true);
    const gone = lines(m, 'docker rm -f -v lumen-redis', 'docker rm -f -v lumen-db').machine;
    expect(gone.world.volumes.map((v) => v.name)).toEqual(['lumen_dbdata']);
  });

  it('recreating a Compose container keeps its anonymous volume', () => {
    const m = stagingMachine();
    const before = anonymousOf(m, 'lumen-redis');
    const r = sh(m, 'docker compose up -d --force-recreate redis', false);
    expect(anonymousOf(r.machine, 'lumen-redis')).toBe(before);
    expect(r.machine.world.volumes).toHaveLength(2);
  });

  it("down -v removes the named volumes and, silently, the containers' anonymous ones (act6-28/29)", () => {
    const r = sh(stagingMachine(), 'docker compose down -v', false);
    expect(text(r)).toMatch(
      / Volume lumen_dbdata Removing \n Network lumen_default Removing \n Volume lumen_dbdata Removed \n Network lumen_default Removed \n$/,
    );
    expect(text(r)).not.toMatch(/Volume [0-9a-f]{64}/);
    expect(text(sh(r.machine, 'docker volume ls'))).toBe('DRIVER    VOLUME NAME\n');
    expect(r.machine.world.mysql?.lumen_dbdata).toBeUndefined();
  });

  it('docker run -v name:/path creates the named volume (Mode z) and -v /path an anonymous one', () => {
    const r = sh(
      stagingMachine(),
      `docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=x -v restore-data:/var/lib/mysql -v /backup mysql:8.0`,
    );
    expect(r.exitCode).toBe(0);
    const mounts = container(r.machine, 'restore-test')?.config.mounts ?? [];
    expect(mounts.find((x) => x.destination === '/var/lib/mysql')).toMatchObject({
      name: 'restore-data',
      mode: 'z',
    });
    expect(mounts.find((x) => x.destination === '/backup')?.name).toMatch(/^[0-9a-f]{64}$/);
    const created = r.machine.world.volumes.find((v) => v.name === 'restore-data');
    expect(created?.labels).toEqual({});
  });

  it('--rm takes the anonymous volumes with the container', () => {
    const m = stagingMachine();
    const r = sh(m, 'docker run --rm --name tmp -e MYSQL_ROOT_PASSWORD=x mysql:8.0', false);
    const done = later(r.machine, 30_000);
    expect(done.world.volumes).toHaveLength(m.world.volumes.length + 1);
    const stopped = sh(done, 'docker stop tmp').machine;
    expect(stopped.world.volumes).toHaveLength(m.world.volumes.length);
  });
});

describe('volume prune and the [y/N] question (act6-17…19)', () => {
  it('a piped N answers the question: nothing is removed, exit 0, no newline after it', () => {
    const m = lines(stagingMachine(), 'docker rm -f lumen-redis').machine;
    const r = sh(m, 'echo N | docker volume prune');
    expect(text(r)).toBe(
      'WARNING! This will remove anonymous local volumes not used by at least one container.\nAre you sure you want to continue? [y/N] ',
    );
    expect(r.exitCode).toBe(0);
    expect(r.machine.world.volumes).toHaveLength(2);
  });

  it('-a asks about all local volumes', () => {
    const r = sh(stagingMachine(), 'echo N | docker volume prune -a');
    expect(text(r)).toContain(
      'WARNING! This will remove all local volumes not used by at least one container.',
    );
  });

  it('prune -f removes only unused anonymous volumes and reports the space (act6-18)', () => {
    const m = lines(stagingMachine(), 'docker rm -f lumen-redis').machine;
    const anon = m.world.volumes.find((v) => v.name !== 'lumen_dbdata')?.name ?? '';
    const r = sh(m, 'docker volume prune -f');
    expect(text(r)).toBe(`Deleted Volumes:\n${anon}\n\nTotal reclaimed space: 0B\n`);
    expect(r.machine.world.volumes.map((v) => v.name)).toEqual(['lumen_dbdata']);
  });

  it('on a terminal the command stops at the question and the next line typed answers it', () => {
    const m = lines(stagingMachine(), 'docker rm -f lumen-redis').machine;
    const asked = sh(m, 'docker volume prune');
    expect(text(asked)).toMatch(/\[y\/N\] $/);
    expect(pendingQuestion(asked.machine)?.argv).toEqual(['docker', 'volume', 'prune']);
    expect(prompt(asked.machine)).toBe('');
    const answered = sh(asked.machine, 'y');
    expect(text(answered)).toMatch(
      /^Deleted Volumes:\n[0-9a-f]{64}\n\nTotal reclaimed space: 0B\n$/,
    );
    expect(answered.events).toContainEqual({
      type: 'prompt.answered',
      argv: ['docker', 'volume', 'prune'],
      answer: 'y',
      confirmed: true,
    });
    expect(pendingQuestion(answered.machine)).toBeUndefined();
    expect(answered.machine.host.history.at(-1)).toBe('docker volume prune');
  });

  it('only y or Y confirms: an empty answer leaves everything (exit 0)', () => {
    const m = lines(stagingMachine(), 'docker rm -f lumen-redis').machine;
    const r = lines(m, 'docker volume prune', '');
    expect(text(r)).toBe('');
    expect(r.exitCode).toBe(0);
    expect(r.machine.world.volumes).toHaveLength(2);
  });

  it('Ctrl+C at the question cancels it', () => {
    const asked = sh(stagingMachine(), 'docker volume prune').machine;
    expect(pendingQuestion(interrupt(asked))).toBeUndefined();
    expect(pendingQuestion(cancelQuestion(asked))).toBeUndefined();
  });

  it('without a terminal (ssh host cmd) answering is not simulated and says so', () => {
    const r = sh(stagingMachine(), 'docker volume prune', false);
    expect(text(r, 'stderr')).toMatch(/^simulador: contestar una pregunta \[y\/N\] por ssh/);
    expect(pendingQuestion(r.machine)).toBeUndefined();
  });
});

describe("MySQL's image: init, readiness and the data in the volume (D137)", () => {
  it('before the server is ready, clients get ERROR 2002 (act6-01)', () => {
    const m = createMachine(stagingHost(), stagingWorld(), behaviors);
    const up = sh(m, 'docker compose up -d', false).machine;
    const r = sh(up, `docker exec lumen-db ${MYSQL} -e "SELECT 1"`);
    expect(text(r, 'stderr')).toBe(
      WARNING('mysql') +
        "ERROR 2002 (HY000): Can't connect to local MySQL server through socket '/var/run/mysqld/mysqld.sock' (2)\n",
    );
    expect(r.exitCode).toBe(1);
  });

  it('an empty data directory is initialized and the seed runs (act6-02)', () => {
    const m = stagingMachine();
    const logs = text(sh(m, 'docker logs lumen-db 2>&1'));
    expect(logs).toContain('[Note] [Entrypoint]: Initializing database files\n');
    expect(logs).toContain('[Note] [Entrypoint]: Creating database lumen\n');
    expect(logs).toContain('running /docker-entrypoint-initdb.d/01-catalogo.sql\n');
    expect(
      text(
        sh(m, `docker exec lumen-db ${MYSQL} lumen -e "SELECT COUNT(*) FROM products"`),
        'stdout',
      ),
    ).toBe('COUNT(*)\n3\n');
  });

  it('with data already there the init does not run again: the seed is not loaded twice (act6-27)', () => {
    const m = stagingMachine();
    const r = sh(m, 'docker compose up -d --force-recreate db', false);
    const ready = later(r.machine, 5_000);
    const logs = text(sh(ready, 'docker logs lumen-db 2>&1'));
    expect(logs).not.toContain('Initializing database files');
    expect(logs).toContain("'/var/lib/mysql/mysql.sock' -> '/var/run/mysqld/mysqld.sock'\n");
    expect(
      text(
        sh(ready, `docker exec lumen-db ${MYSQL} -e "SELECT COUNT(*) FROM lumen.products"`),
        'stdout',
      ),
    ).toBe('COUNT(*)\n3\n');
  });

  it('down -v loses the data: the next up starts from the seed again', () => {
    const m = stagingMachine();
    const ordered = { ...m, world: { ...m.world, mysql: { ...m.world.mysql } } };
    const data = ordered.world.mysql.lumen_dbdata;
    if (!data) throw new Error('no data');
    const orders = data.databases.lumen?.orders;
    if (!orders) throw new Error('no orders table');
    ordered.world.mysql.lumen_dbdata = {
      ...data,
      databases: {
        ...data.databases,
        lumen: { ...data.databases.lumen, orders: { ...orders, rows: 12 } },
      },
    };
    const wiped = lines(ordered, 'docker compose down -v', 'docker compose up -d').machine;
    const ready = later(wiped, 20_000);
    expect(
      text(
        sh(ready, `docker exec lumen-db ${MYSQL} -e "SELECT COUNT(*) FROM lumen.orders"`),
        'stdout',
      ),
    ).toBe('COUNT(*)\n0\n');
  });

  it('without a root password option the entrypoint prints its error and exits 1 (act6-26)', () => {
    const r = sh(stagingMachine(), 'docker run -d --name t2 mysql:8.0');
    const done = later(r.machine, 5_000);
    expect(container(done, 't2')?.state).toMatchObject({ status: 'exited', exitCode: 1 });
    expect(text(sh(done, 'docker logs t2'), 'stderr')).toMatch(
      /\[ERROR\] \[Entrypoint\]: Database is uninitialized and password option is not specified\n {4}You need to specify one of the following as an environment variable:\n {4}- MYSQL_ROOT_PASSWORD\n {4}- MYSQL_ALLOW_EMPTY_PASSWORD\n {4}- MYSQL_RANDOM_ROOT_PASSWORD\n$/,
    );
  });

  it("MySQL's files in /var/lib/mysql are listed but cannot be written by hand", () => {
    const m = stagingMachine();
    expect(text(sh(m, 'docker exec lumen-db ls /var/lib/mysql'))).toContain('ibdata1\n');
    const r = sh(m, 'docker exec lumen-db rm /var/lib/mysql/ibdata1');
    expect(text(r, 'stderr')).toMatch(/^simulador: /);
    expect(r.exitCode).toBe(1);
  });
});

describe('mysqldump and mysql through docker exec (act6-08…15, 20…23)', () => {
  it('a dump with sh -c is valid: the warning goes to the terminal, the dump to the file (act6-08)', () => {
    const r = sh(stagingMachine(), `${DUMP} > /srv/backups/good.sql`);
    expect(text(r)).toBe(WARNING('mysqldump'));
    const dump = file(r.machine, '/srv/backups/good.sql');
    expect(dump?.content.split('\n').slice(0, 5)).toEqual([
      '-- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)',
      '--',
      '-- Host: localhost    Database: lumen',
      '-- ------------------------------------------------------',
      '-- Server version\t8.0.46',
    ]);
    expect(dump?.content).toMatch(/\n-- Dump completed on 2025-12-12 {2}9:00:2\d\n$/);
    expect(dumpInfo(dump?.content ?? '')).toMatchObject({
      validity: 'valid',
      databases: ['lumen'],
      crlf: false,
    });
  });

  it("$VAR outside sh -c is the host's (empty): -p asks, reads nothing and the file stays empty (act6-10)", () => {
    const r = sh(
      stagingMachine(),
      `docker exec lumen-db mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen > /srv/backups/x.sql; echo "exit $?"`,
    );
    expect(text(r, 'stderr')).toBe(
      "Enter password: mysqldump: Got error: 1045: Access denied for user 'root'@'localhost' (using password: NO) when trying to connect\n",
    );
    expect(text(r, 'stdout')).toBe('exit 2\n');
    expect(file(r.machine, '/srv/backups/x.sql')?.content).toBe('');
  });

  it('a user without PROCESS gets the tablespaces error and the dump still completes (act6-09)', () => {
    const r = sh(
      stagingMachine(),
      `docker exec lumen-db sh -c 'exec mysqldump --single-transaction -ulumen -p"$MYSQL_PASSWORD" --databases lumen' > /srv/backups/n.sql`,
    );
    expect(text(r, 'stderr')).toBe(
      WARNING('mysqldump') +
        "mysqldump: Error: 'Access denied; you need (at least one of) the PROCESS privilege(s) for this operation' when trying to dump tablespaces\n",
    );
    expect(dumpInfo(file(r.machine, '/srv/backups/n.sql')?.content ?? '').validity).toBe('valid');
  });

  it('exec -t merges stderr into the dump with CRLF line endings: a tainted dump (act6-11)', () => {
    const r = sh(
      stagingMachine(),
      `${DUMP.replace('docker exec', 'docker exec -t')} > /srv/backups/t.sql`,
    );
    expect(text(r)).toBe('');
    const content = file(r.machine, '/srv/backups/t.sql')?.content ?? '';
    expect(content.startsWith(`${WARNING('mysqldump').trimEnd()}\r\n-- MySQL dump 10.13`)).toBe(
      true,
    );
    expect(dumpInfo(content)).toMatchObject({ validity: 'tainted', crlf: true });
  });

  it('compose exec with stdout redirected allocates no TTY: the dump is clean (act6-12, D161)', () => {
    const r = sh(
      stagingMachine(),
      `docker compose exec db sh -c 'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen' > /srv/backups/ce.sql`,
    );
    expect(text(r, 'stderr')).toBe(WARNING('mysqldump'));
    expect(dumpInfo(file(r.machine, '/srv/backups/ce.sql')?.content ?? '').validity).toBe('valid');
  });

  it('compose exec with stdin from a file on a terminal refuses the TTY and ends with 0 (act6-13)', () => {
    const m = sh(stagingMachine(), `${DUMP} > /srv/backups/good.sql`).machine;
    const r = sh(m, `docker compose exec db ${MYSQL} < /srv/backups/good.sql`);
    expect(text(r)).toBe(
      'cannot attach stdin to a TTY-enabled container because stdin is not a terminal\n',
    );
    expect(r.exitCode).toBe(0);
  });

  it('mysql -e prints batch output without a TTY and a boxed table with one (act6-14/15)', () => {
    const m = stagingMachine();
    const batch = sh(m, `docker exec lumen-db ${MYSQL} lumen -e "SELECT COUNT(*) FROM orders"`);
    expect(text(batch, 'stdout')).toBe('COUNT(*)\n0\n');
    const boxed = sh(m, `docker exec -it lumen-db ${MYSQL} lumen -e "SELECT COUNT(*) FROM orders"`);
    expect(text(boxed)).toBe(
      WARNING('mysql') + '+----------+\n| COUNT(*) |\n+----------+\n|        0 |\n+----------+\n',
    );
  });

  it('exec without -i reads nothing: the restore does not happen (act6-20)', () => {
    const m = lines(
      stagingMachine(),
      `${DUMP} > /srv/backups/good.sql`,
      'docker compose down -v',
    ).machine;
    const fresh = later(
      sh(
        m,
        `docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=${ROOT_PASSWORD} -v restore-data:/var/lib/mysql mysql:8.0`,
      ).machine,
      20_000,
    );
    const r = sh(
      fresh,
      `docker exec restore-test ${MYSQL} < /srv/backups/good.sql; docker exec restore-test ${MYSQL} -e "SELECT COUNT(*) FROM lumen.orders"`,
    );
    expect(text(r, 'stderr')).toBe(
      WARNING('mysql') +
        WARNING('mysql') +
        "ERROR 1049 (42000) at line 1: Unknown database 'lumen'\n",
    );
    expect(r.exitCode).toBe(1);
  });

  it('exec -it with a redirected stdin refuses before running (act6-21)', () => {
    const m = sh(stagingMachine(), `${DUMP} > /srv/backups/good.sql`).machine;
    const r = sh(m, `docker exec -it lumen-db ${MYSQL} < /srv/backups/good.sql`);
    expect(text(r)).toBe(
      'cannot attach stdin to a TTY-enabled container because stdin is not a terminal\n',
    );
    expect(r.exitCode).toBe(1);
  });

  it('exec -i passes the file: a valid dump restores its tables (act6-22)', () => {
    const m = lines(
      stagingMachine(),
      `${DUMP} > /srv/backups/good.sql`,
      'docker compose down -v',
    ).machine;
    const fresh = later(
      sh(
        m,
        `docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=${ROOT_PASSWORD} -v restore-data:/var/lib/mysql mysql:8.0`,
      ).machine,
      20_000,
    );
    const r = sh(
      fresh,
      `docker exec -i restore-test ${MYSQL} < /srv/backups/good.sql; docker exec restore-test ${MYSQL} -e "SELECT COUNT(*) FROM lumen.products"`,
    );
    expect(text(r, 'stdout')).toBe('COUNT(*)\n3\n');
    expect(r.events).toContainEqual(
      expect.objectContaining({ type: 'mysql.restored', container: 'restore-test', ok: true }),
    );
    expect(r.machine.world.now).toBeGreaterThan(fresh.world.now);
  });

  it('a tainted dump fails at line 3 quoting 80 characters of its first line (act6-23)', () => {
    const m = sh(
      stagingMachine(),
      `${DUMP.replace('docker exec', 'docker exec -t')} > /srv/backups/t.sql`,
    ).machine;
    const r = sh(m, `docker exec -i lumen-db ${MYSQL} < /srv/backups/t.sql`);
    expect(text(r, 'stderr')).toBe(
      WARNING('mysql') +
        "ERROR 1064 (42000) at line 3: You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near 'mysqldump: [Warning] Using a password on the command line interface can be insec' at line 1\n",
    );
    expect(r.exitCode).toBe(1);
  });

  it('an unknown database answers 1049 (C6-10), any other query the honest message', () => {
    const m = stagingMachine();
    expect(
      text(sh(m, `docker exec lumen-db ${MYSQL} -e "SELECT COUNT(*) FROM nope.orders"`), 'stderr'),
    ).toBe(WARNING('mysql') + "ERROR 1049 (42000) at line 1: Unknown database 'nope'\n");
    const other = sh(m, `docker exec lumen-db ${MYSQL} -e "DELETE FROM lumen.orders"`);
    expect(text(other, 'stderr')).toContain(
      'simulador: esa consulta todavía no está disponible: probá con SELECT COUNT(*) …\n',
    );
    expect(other.exitCode).toBe(1);
  });

  it('interactive mysql is not simulated and says so', () => {
    const r = sh(stagingMachine(), `docker exec -it lumen-db ${MYSQL}`);
    expect(text(r)).toBe(
      'simulador: el cliente interactivo de mysql todavía no está disponible: probá con -e "SELECT …"\n',
    );
    expect(r.exitCode).toBe(1);
  });
});

describe("a container's own files: the writable layer and docker cp (act6-24)", () => {
  it('a file written inside outside any mount stays in the container, not on the host', () => {
    const r = sh(
      stagingMachine(),
      `docker exec lumen-db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" lumen > /tmp/inside.sql'; docker exec lumen-db ls /tmp`,
    );
    expect(text(r, 'stdout')).toBe('inside.sql\n');
    expect(file(r.machine, '/tmp/inside.sql')).toBeUndefined();
    expect(container(r.machine, 'lumen-db')?.layer?.files['/tmp/inside.sql']).toBeDefined();
  });

  it('the writable layer goes with the container; the volume stays', () => {
    const m = sh(
      stagingMachine(),
      `docker exec lumen-db sh -c 'echo capa > /root/capa.txt; echo vol > /var/lib/mysql/nota.txt'`,
    ).machine;
    const r = sh(
      sh(m, 'docker compose up -d --force-recreate db', false).machine,
      'docker exec lumen-db cat /root/capa.txt /var/lib/mysql/nota.txt',
    );
    expect(text(r, 'stdout')).toBe('vol\n');
    expect(text(r, 'stderr')).toBe('cat: /root/capa.txt: No such file or directory\n');
  });

  it('docker cp copies out to the host as the user who runs it; without a TTY it prints nothing', () => {
    const m = sh(
      stagingMachine(),
      `docker exec lumen-db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" lumen > /tmp/inside.sql'`,
    ).machine;
    const quiet = sh(m, 'docker cp lumen-db:/tmp/inside.sql /srv/backups/', false);
    expect(text(quiet)).toBe('');
    expect(quiet.exitCode).toBe(0);
    const copied = file(quiet.machine, '/srv/backups/inside.sql');
    expect(copied).toMatchObject({ owner: 'dev', group: 'dev', mode: '644' });
    expect(dumpInfo(copied?.content ?? '').validity).toBe('valid');
    expect(text(sh(m, 'docker cp lumen-db:/tmp/inside.sql /srv/backups/'), 'stderr')).toMatch(
      /^Successfully copied [\d.]+kB to \/srv\/backups\/\n$/,
    );
  });

  it('docker cp into a container is not simulated and says so', () => {
    const r = sh(stagingMachine(), 'docker cp /srv/lumen/.env lumen-db:/tmp/');
    expect(text(r, 'stderr')).toMatch(/^simulador: /);
    expect(r.exitCode).toBe(1);
  });
});

describe('docker run with a misspelled official image (act6-25)', () => {
  it('a near miss of a known name without a namespace is pull access denied, exit 125', () => {
    const r = sh(stagingMachine(), 'docker run -d --name t1 myslq:8.0');
    expect(text(r, 'stderr')).toBe(
      "Unable to find image 'myslq:8.0' locally\ndocker: Error response from daemon: pull access denied for myslq, repository does not exist or may require 'docker login'\n\nRun 'docker run --help' for more information\n",
    );
    expect(r.exitCode).toBe(125);
  });
});

describe("docker exec's stdin and TTY", () => {
  it('exec -i reads a pipe too: cat dump | docker exec -i … restores it', () => {
    const m = sh(stagingMachine(), `${DUMP} > /srv/backups/good.sql`).machine;
    const r = sh(m, `cat /srv/backups/good.sql | docker exec -i lumen-db ${MYSQL}`);
    expect(r.exitCode).toBe(0);
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'mysql.restored', ok: true }));
  });

  it('exec -i sh runs the script it reads from stdin', () => {
    const m = sh(stagingMachine(), "echo 'echo desde-stdin' > /srv/backups/s.sh").machine;
    expect(text(sh(m, 'docker exec -i lumen-db sh < /srv/backups/s.sh'))).toBe('desde-stdin\n');
    expect(text(sh(m, 'docker exec lumen-db sh < /srv/backups/s.sh'))).toBe('');
  });

  it('without -t, 2>/dev/null hides the warning; with -t it comes merged on stdout', () => {
    const m = stagingMachine();
    const q = `-e "SELECT COUNT(*) FROM lumen.orders"`;
    expect(text(sh(m, `docker exec lumen-db ${MYSQL} ${q} 2>/dev/null`))).toBe('COUNT(*)\n0\n');
    expect(text(sh(m, `docker exec -t lumen-db ${MYSQL} ${q} 2>/dev/null`))).toContain('[Warning]');
  });

  it('-t alone with a redirected stdin is not refused, and the file does not reach the process', () => {
    const m = sh(stagingMachine(), `${DUMP} > /srv/backups/good.sql`).machine;
    const r = sh(m, `docker exec -t lumen-db ${MYSQL} < /srv/backups/good.sql`);
    expect(text(r)).not.toContain('cannot attach stdin');
    expect(r.events.some((e) => e.type === 'mysql.restored')).toBe(false);
  });
});

describe("a redirection inside sh -c runs in the container's shell (C6-18, D206)", () => {
  const INSIDE = `mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen`;

  it("to a folder the container lacks, mysql:8.0's sh (bash 5.1) names line 1, exits 1 and runs nothing", () => {
    const m = stagingMachine();
    const r = sh(m, `docker exec lumen-db sh -c '${INSIDE} > /srv/backups/x.sql'`);
    expect(r.output).toEqual([
      { stream: 'stderr', text: 'sh: line 1: /srv/backups/x.sql: No such file or directory\n' },
    ]);
    expect(r.exitCode).toBe(1);
    expect(file(r.machine, '/srv/backups/x.sql')).toBeUndefined();
    expect(container(r.machine, 'lumen-db')?.layer?.files ?? {}).toEqual(
      container(m, 'lumen-db')?.layer?.files ?? {},
    );
    expect(r.machine.world.now).toBe(m.world.now);
  });

  it('the same with exec and through compose exec -T', () => {
    const m = stagingMachine();
    const want = 'sh: line 1: /srv/backups/x.sql: No such file or directory\n';
    const viaExec = sh(m, `docker exec lumen-db sh -c 'exec ${INSIDE} > /srv/backups/x.sql'`);
    expect(text(viaExec)).toBe(want);
    expect(viaExec.exitCode).toBe(1);
    const viaCompose = sh(m, `docker compose exec -T db sh -c '${INSIDE} > /srv/backups/x.sql'`);
    expect(text(viaCompose)).toBe(want);
    expect(viaCompose.exitCode).toBe(1);
  });

  it("an interactive sh-5.1 prompt names no line; a dash image's sh keeps its current wording", () => {
    const open = sh(stagingMachine(), 'docker exec -it lumen-db sh').machine;
    const r = sh(open, `${INSIDE} > /srv/backups/x.sql`);
    expect(text(r)).toBe('sh: /srv/backups/x.sql: No such file or directory\n');
    // TODO(reference): dash's own form is probably `sh: 1: cannot create …: Directory nonexistent`.
    const dash = sh(stagingMachine(), `docker exec lumen-redis sh -c 'echo hi > /nope/x'`);
    expect(text(dash)).toBe('sh: /nope/x: No such file or directory\n');
    expect(dash.exitCode).toBe(1);
  });

  it('bash -c names line 1 in its own errors (bash 5.1+), on the host too', () => {
    const r = sh(stagingMachine(), `bash -c 'echo hi > /nope/x'`);
    expect(text(r)).toBe('bash: line 1: /nope/x: No such file or directory\n');
    expect(r.exitCode).toBe(1);
  });

  it('into /var/lib/mysql the dump lands in the lumen_dbdata volume, not in the writable layer', () => {
    const m = stagingMachine();
    const r = sh(m, `docker exec lumen-db sh -c '${INSIDE} > /var/lib/mysql/backup.sql'`);
    expect(text(r, 'stderr')).toBe(WARNING('mysqldump'));
    expect(text(r, 'stdout')).toBe('');
    expect(r.exitCode).toBe(0);
    const files = volumeFiles(r.machine.world, 'lumen_dbdata');
    expect(files.map((f) => f.path)).toEqual(['backup.sql']);
    expect(files[0]?.file).toMatchObject({ owner: 'root', group: 'root', mode: '644' });
    expect(dumpInfo(files[0]?.file.content ?? '').validity).toBe('valid');
    expect(
      container(r.machine, 'lumen-db')?.layer?.files['/var/lib/mysql/backup.sql'],
    ).toBeUndefined();
    const db = container(r.machine, 'lumen-db');
    if (!db) throw new Error('no lumen-db');
    expect(volumeFilesOf(r.machine.world, db).map((f) => [f.path, f.volume])).toEqual([
      ['/var/lib/mysql/backup.sql', 'lumen_dbdata'],
    ]);
  });

  it('ls, cat and rm inside see the file in the volume; rm removes it from the volume', () => {
    const m = sh(
      stagingMachine(),
      `docker exec lumen-db sh -c '${INSIDE} > /var/lib/mysql/backup.sql'`,
    ).machine;
    expect(text(sh(m, 'docker exec lumen-db ls -lh /var/lib/mysql/backup.sql'))).toMatch(
      /^-rw-r--r-- 1 root root \S+ Dec 12 09:00 \/var\/lib\/mysql\/backup\.sql\n$/,
    );
    expect(text(sh(m, 'docker exec lumen-db ls /var/lib/mysql'))).toContain('\nbackup.sql\n');
    expect(text(sh(m, 'docker exec lumen-db head -1 /var/lib/mysql/backup.sql'))).toMatch(
      /^-- MySQL dump 10\.13 /,
    );
    const gone = sh(m, 'docker exec lumen-db rm /var/lib/mysql/backup.sql');
    expect(gone.exitCode).toBe(0);
    expect(volumeFiles(gone.machine.world, 'lumen_dbdata')).toEqual([]);
  });

  it('a file in the volume survives a recreation and goes with down -v', () => {
    const m = sh(
      stagingMachine(),
      `docker exec lumen-db sh -c '${INSIDE} > /var/lib/mysql/backup.sql'`,
    ).machine;
    const recreated = sh(m, 'docker compose up -d --force-recreate db', false).machine;
    expect(text(sh(recreated, 'docker exec lumen-db ls /var/lib/mysql/backup.sql'))).toBe(
      '/var/lib/mysql/backup.sql\n',
    );
    const wiped = sh(recreated, 'docker compose down -v', false).machine;
    expect(volumeFiles(wiped.world, 'lumen_dbdata')).toEqual([]);
    const again = later(sh(wiped, 'docker compose up -d', false).machine, 20_000);
    const r = sh(again, 'docker exec lumen-db ls /var/lib/mysql/backup.sql');
    expect(text(r, 'stderr')).toBe(
      "ls: cannot access '/var/lib/mysql/backup.sql': No such file or directory\n",
    );
    expect(r.exitCode).toBe(2);
  });
});
