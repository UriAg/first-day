/**
 * The disk (script section 11, reference/outputs/act8-*): one byte count that `df`, `du`, `ls`
 * and `docker system df` render each their own way, the `json-file` logs that fill it, and what
 * frees it (truncate, prunes) or does not (rm of a live log).
 */
import { describe, expect, it } from 'vitest';
import { nodeAt, writeFile } from '../shell';
import { calibrateDisk, diskStatus, freeBytes } from './disk';
import { API_LOG_RATE, DISK_FREE, DISK_SIZE, diskBehaviors, diskMachine } from './fixture-disk';
import { buildMachine } from './fixture-build';
import { behaviors as stagingBehaviors, ROOT_PASSWORD, stagingMachine } from './fixture-mysql';
import { logFilesOf, logPath } from './logs';
import { advance, run, type Machine } from './machine';
import { diskWaitStarted, mysqlClient, mysqlStoreKey, MYSQL_WRITE_BYTES } from './mysql';
import type { Behaviors, DockerWorld, SimEvent } from './types';

type Result = ReturnType<typeof run>;
const text = (r: Result, stream?: 'stdout' | 'stderr') =>
  r.output
    .filter((c) => stream === undefined || c.stream === stream)
    .map((c) => c.text)
    .join('');
const sh = (m: Machine, line: string) => run(m, line, {}, { tty: true });
function lines(m: Machine, ...input: string[]): Result {
  let r = sh(m, input[0] ?? '');
  for (const line of input.slice(1)) r = sh(r.machine, line);
  return r;
}
const later = (m: Machine, ms: number): Machine => advance(m, ms).machine;
const byName = (m: Machine, name: string) => {
  const c = m.world.containers.find((x) => x.name === name);
  if (!c) throw new Error(name);
  return c;
};
const apiLog = (m: Machine) => logPath(byName(m, 'lumen-api').id);
const otherEvents = (r: Result): SimEvent[] =>
  r.events.filter((e) => !e.type.startsWith('command') && e.type !== 'entity.discovered');

const DF_HEADER = 'Filesystem      Size  Used Avail Use% Mounted on\n';

describe('df', () => {
  it('df -h: the root filesystem as the story calibrated it, in powers of 1024 (C8-01)', () => {
    const r = sh(diskMachine(), 'df -h');
    const out = text(r);
    expect(out.startsWith(DF_HEADER)).toBe(true);
    expect(out).toContain('\n/dev/vda1        20G   20G  312M  99% /\n');
    expect(out).toContain('\ntmpfs           5.0M     0  5.0M   0% /run/lock\n');
    // Each running container adds its overlay (same numbers as /) and its 64M shm.
    expect(
      out.match(/^overlay {10}20G {3}20G {2}312M {2}99% \/var\/lib\/docker\/rootfs\//gm),
    ).toHaveLength(5);
    expect(out.match(/^shm +64M +0 +64M +0% \/var\/lib\/docker\/containers\//gm)).toHaveLength(5);
    expect(r.exitCode).toBe(0);
    expect(otherEvents(r)).toEqual([
      {
        type: 'disk.df',
        size: DISK_SIZE - (DISK_SIZE % 4096),
        used: expect.any(Number),
        free: DISK_FREE,
      },
    ]);
  });

  it('df without -h counts 1K blocks, with GNU widths', () => {
    const out = text(sh(diskMachine(), 'df'));
    expect(out.split('\n')[0]).toBe('Filesystem     1K-blocks     Used Available Use% Mounted on');
    expect(out).toContain('\n/dev/vda1       20404984 20085496    319488  99% /\n');
  });

  it('df with a path shows the filesystem it is on', () => {
    expect(text(sh(diskMachine(), 'df -h /tmp'))).toBe(
      `${DF_HEADER}/dev/vda1        20G   20G  312M  99% /\n`,
    );
    const r = sh(diskMachine(), 'df -h /nada');
    expect(text(r, 'stderr')).toBe('df: /nada: No such file or directory\n');
    expect(r.exitCode).toBe(1);
  });

  it('showing Docker’s folders does not change the host’s share: df twice gives the same', () => {
    const first = sh(diskMachine(), 'df');
    const second = sh(first.machine, 'df');
    expect(text(second)).toBe(text(first));
  });

  it('calibrateDisk gives exactly the free space asked for', () => {
    const m = diskMachine(1_000_000);
    expect(freeBytes(m.world)).toBe(1_000_000);
    expect(diskStatus(m.world)?.disk.size).toBe(DISK_SIZE);
  });

  it('a host file written moves df', () => {
    const m = diskMachine();
    const big = { ...m.host, fs: writeFile(m.host.fs, '/tmp/dump.sql', '', {}, {}, 100_000_000) };
    const r = sh({ ...m, host: big }, 'df -h /');
    expect(text(r)).toContain('/dev/vda1        20G   20G  217M  99% /\n');
  });
});

describe('Docker’s folders are root’s', () => {
  it('without sudo du cannot read /var/lib/docker', () => {
    const r = sh(diskMachine(), 'du -sh /var/lib/docker');
    expect(text(r, 'stderr')).toBe(
      "du: cannot read directory '/var/lib/docker': Permission denied\n",
    );
    expect(text(r, 'stdout')).toBe('4.0K\t/var/lib/docker\n');
    expect(r.exitCode).toBe(1);
  });

  it('with sudo, du -d 1 shows which folder is big', () => {
    const r = sh(diskMachine(), 'sudo du -h -d 1 /var/lib/docker');
    expect(text(r)).toMatch(
      /^4\.0K\t\/var\/lib\/docker\/buildkit\n\d+K\t\/var\/lib\/docker\/containers\n/,
    );
    expect(text(r)).toMatch(/\n\d+M\t\/var\/lib\/docker\n$/);
    expect(r.exitCode).toBe(0);
  });

  it('the glob is expanded by the user’s shell before sudo: the log glob reaches du literally', () => {
    const r = sh(diskMachine(), 'sudo du -sh /var/lib/docker/containers/*/*-json.log');
    expect(text(r, 'stderr')).toBe(
      "du: cannot access '/var/lib/docker/containers/*/*-json.log': No such file or directory\n",
    );
    expect(r.exitCode).toBe(1);
  });

  it('sudo sh -c expands it as root, and measuring a log is an event', () => {
    const m = later(diskMachine(), 3_600_000);
    const r = sh(m, "sudo sh -c 'du -sh /var/lib/docker/containers/*/*-json.log'");
    expect(text(r)).toContain(`3.5M\t${apiLog(m)}\n`);
    expect(otherEvents(r)).toContainEqual({
      type: 'disk.log-measured',
      id: byName(m, 'lumen-api').id,
      name: 'lumen-api',
      bytes: 3_600_000 + logFilesOf(byName(diskMachine(), 'lumen-api')).current.size,
    });
  });

  it('ls -l of a log needs sudo; it is root’s and 640 (act8-05)', () => {
    const m = diskMachine();
    const denied = sh(m, `ls -l ${apiLog(m)}`);
    expect(text(denied, 'stderr')).toBe(`ls: cannot access '${apiLog(m)}': Permission denied\n`);
    expect(denied.exitCode).toBe(2);
    expect(text(sh(later(m, 3_600_000), `sudo ls -lh ${apiLog(m)}`))).toMatch(
      /^-rw-r----- 1 root root 3\.5M Dec {2}9 10:20 /,
    );
  });

  it('what is not a log cannot be written or removed by hand: the simulator says so', () => {
    const m = diskMachine();
    for (const line of [
      'sudo rm /var/lib/docker/engine-id',
      "sudo sh -c 'echo x > /var/lib/docker/x'",
      'sudo truncate -s 0 /var/lib/docker/volumes/metadata.db',
    ]) {
      const r = sh(m, line);
      expect(text(r, 'stderr')).toMatch(/^simulador: lo que hay adentro de \/var\/lib\/docker/);
      expect(r.exitCode).toBe(1);
    }
    const denied = sh(m, `rm ${apiLog(m)}`);
    expect(text(denied, 'stderr')).toBe(`rm: cannot remove '${apiLog(m)}': Permission denied\n`);
  });
});

describe('json-file logs', () => {
  it('inspect: the log path and the default LogConfig, with no rotation (act8-04)', () => {
    const m = diskMachine();
    const r = sh(
      m,
      'docker inspect lumen-api --format "{{.LogPath}} {{json .HostConfig.LogConfig}}"',
    );
    expect(text(r)).toBe(`${apiLog(m)} {"Type":"json-file","Config":{}}\n`);
  });

  it('every line printed grows the file, and the disk with it', () => {
    const m = diskMachine();
    const before = logFilesOf(byName(m, 'lumen-api')).current.size;
    const next = later(m, 3_600_000);
    expect(logFilesOf(byName(next, 'lumen-api')).current.size).toBe(before + 3_600 * API_LOG_RATE);
    // In 4 KiB blocks: the file already had one.
    const blocks = (n: number) => Math.ceil(n / 4096) * 4096;
    expect(freeBytes(m.world) - freeBytes(next.world)).toBe(
      blocks(before + 3_600_000) - blocks(before),
    );
  });

  it('a full disk stops the writes: the log never takes more than there is', () => {
    const m = later(diskMachine(500_000), 3_600_000);
    expect(freeBytes(m.world)).toBeLessThan(4096);
    expect(logFilesOf(byName(m, 'lumen-api')).current.size).toBeLessThan(500_000 + 4096);
  });

  it('the logging options are fixed at creation: restart keeps them, up -d recreates (act8-06/07)', () => {
    const m = diskMachine();
    const yaml = nodeAt(m.host.fs, '/srv/lumen/compose.yaml');
    if (yaml?.kind !== 'file') throw new Error();
    const edited = yaml.content.replace(
      '    container_name: lumen-api\n',
      '    container_name: lumen-api\n    logging:\n      driver: json-file\n      options:\n        max-size: "10m"\n        max-file: "3"\n',
    );
    const host = { ...m.host, fs: writeFile(m.host.fs, '/srv/lumen/compose.yaml', edited) };
    const format = 'docker inspect lumen-api --format "{{json .HostConfig.LogConfig}}"';
    const restarted = lines({ ...m, host }, 'docker restart lumen-api', format);
    expect(text(restarted)).toBe('{"Type":"json-file","Config":{}}\n');
    const up = run(restarted.machine, 'docker compose up -d', {}, { tty: false });
    expect(text(up)).toContain(' Container lumen-api Recreate');
    expect(text(sh(up.machine, format))).toBe(
      '{"Type":"json-file","Config":{"max-file":"3","max-size":"10m"}}\n',
    );
    // With rotation the files are bounded: at most max-file of at most max-size.
    const fast: Behaviors = {
      ...diskBehaviors,
      api: { ...diskBehaviors.api, logRate: () => 50_000 },
    };
    const after = advance({ ...up.machine, behaviors: fast }, 3_600_000).machine;
    const files = logFilesOf(byName(after, 'lumen-api'));
    expect(files.rotated).toHaveLength(2);
    expect(files.current.size).toBeLessThan(10_000_000);
    expect(files.rotated?.every((f) => f.size === 10_000_000)).toBe(true);
    const listing = text(
      sh(after, `sudo ls ${logPath(byName(after, 'lumen-api').id).replace(/\/[^/]+$/, '')}`),
    );
    expect(listing).toMatch(/-json\.log\n.*-json\.log\.1\n.*-json\.log\.2\n/s);
  });

  it('truncate frees the bytes at once; docker logs --tail then prints nothing (act8-08)', () => {
    const m = later(diskMachine(), 3_600_000);
    const free = freeBytes(m.world);
    const r = sh(m, `sudo truncate -s 0 ${apiLog(m)}`);
    expect(r.exitCode).toBe(0);
    expect(otherEvents(r)).toEqual([
      { type: 'log.truncated', id: byName(m, 'lumen-api').id, name: 'lumen-api' },
    ]);
    expect(freeBytes(r.machine.world) - free).toBeGreaterThan(3_500_000);
    const logs = sh(later(r.machine, 5_000), 'docker logs --tail 2 lumen-api');
    expect([text(logs), logs.exitCode]).toEqual(['', 0]);
    expect(text(sh(later(r.machine, 5_000), `sudo ls -l ${apiLog(m)}`))).toMatch(
      /^-rw-r----- 1 root root 5000 /,
    );
  });

  it('rm of the live log frees nothing until the container stops (act8-09/10)', () => {
    const m = later(diskMachine(), 3_600_000);
    const id = byName(m, 'lumen-api').id;
    const free = freeBytes(m.world);
    const removed = sh(m, `sudo rm ${apiLog(m)}`);
    expect(otherEvents(removed)).toEqual([{ type: 'log.removed', id, name: 'lumen-api' }]);
    expect(freeBytes(removed.machine.world)).toBe(free);
    // The daemon goes on writing to the removed file.
    const running = later(removed.machine, 10_000);
    expect(freeBytes(running.world)).toBeLessThan(free);
    const logs = sh(running, 'docker logs --tail 2 lumen-api');
    expect(text(logs, 'stderr')).toBe(
      `error from daemon in stream: Error grabbing logs: open ${logPath(id)}: no such file or directory\n\n`,
    );
    expect(logs.exitCode).toBe(1);
    const stopped = sh(running, 'docker stop lumen-api');
    expect(freeBytes(stopped.machine.world) - free).toBeGreaterThan(3_500_000);
    const after = sh(stopped.machine, 'docker logs --tail 2 lumen-api');
    expect([text(after), after.exitCode]).toEqual(['', 0]);
  });
});

/** The build server with an image built twice (one tagged, one not) and a disk model. */
function builtMachine(free = DISK_FREE): Machine {
  const built = lines(
    buildMachine(),
    'docker build -q -t demo-api:a .',
    'docker build -q .',
  ).machine;
  return {
    ...built,
    world: calibrateDisk(built.world, built.host.fs, { size: DISK_SIZE, free }),
    host: { ...built.host, sudoer: true },
  };
}

describe('docker system df', () => {
  it('the summary, with the capture’s columns (act8-01)', () => {
    const r = sh(builtMachine(), 'docker system df');
    expect(text(r)).toBe(
      'TYPE            TOTAL     ACTIVE    SIZE      RECLAIMABLE\n' +
        'Images          2         0         150.3MB   150.3MB (100%)\n' +
        'Containers      0         0         0B        0B\n' +
        'Local Volumes   0         0         0B        0B\n' +
        'Build Cache     6         0         5.665MB   0B\n',
    );
    expect(otherEvents(r)).toEqual([{ type: 'disk.system-df', verbose: false }]);
  });

  it('running containers make their images active (nothing reclaimable)', () => {
    const out = text(sh(diskMachine(), 'docker system df'));
    expect(out).toContain('Images          4         4         400MB     0B (0%)\n');
    expect(out).toContain('Containers      6         5         0B        0B\n');
  });

  it('-v: images with shared and unique bytes, containers, volumes and cache records (act8-02)', () => {
    const out = text(sh(builtMachine(), 'docker system df -v'));
    expect(out).toContain(
      'Images space usage:\n\nREPOSITORY   TAG       IMAGE ID       CREATED                  SIZE      SHARED SIZE   UNIQUE SIZE   CONTAINERS\n',
    );
    expect(out).toMatch(
      /\ndemo-api {5}a {9}[0-9a-f]{12} {3}Less than a second ago {3}150MB {5}150\.3MB {7}0B {12}0\n/,
    );
    expect(out).toContain('\nBuild cache usage: 5.665MB\n\nCACHE ID       CACHE TYPE   SIZE ');
    expect(out).toMatch(/\n[0-9a-z]{12} {3}regular {6}5\.37MB {4}/);
  });
});

describe('prunes ask first: a piped N removes nothing and prints no newline', () => {
  const asked: [string, string][] = [
    [
      'echo N | docker image prune',
      'WARNING! This will remove all dangling images.\nAre you sure you want to continue? [y/N] ',
    ],
    [
      'echo N | docker image prune -a',
      'WARNING! This will remove all images without at least one container associated to them.\nAre you sure you want to continue? [y/N] ',
    ],
    [
      'echo N | docker system prune',
      'WARNING! This will remove:\n  - all stopped containers\n  - all networks not used by at least one container\n  - all dangling images\n  - unused build cache\n\nAre you sure you want to continue? [y/N] ',
    ],
    [
      'echo N | docker system prune -a',
      'WARNING! This will remove:\n  - all stopped containers\n  - all networks not used by at least one container\n  - all images without at least one container associated to them\n  - all build cache\n\nAre you sure you want to continue? [y/N] ',
    ],
    [
      'echo N | docker system prune -a --volumes',
      'WARNING! This will remove:\n  - all stopped containers\n  - all networks not used by at least one container\n  - all anonymous volumes not used by at least one container\n  - all images without at least one container associated to them\n  - all build cache\n\nAre you sure you want to continue? [y/N] ',
    ],
    [
      'echo N | docker builder prune',
      'WARNING! This will remove all dangling build cache. Are you sure you want to continue? [y/N] ',
    ],
    [
      'echo N | docker builder prune -a',
      'WARNING! This will remove all build cache. Are you sure you want to continue? [y/N] ',
    ],
  ];
  for (const [line, expected] of asked) {
    it(line, () => {
      const m = builtMachine();
      const r = sh(m, line);
      expect(text(r)).toBe(expected);
      expect(r.exitCode).toBe(0);
      expect(r.machine.world.images).toEqual(m.world.images);
      expect(r.machine.world.buildCache).toEqual(m.world.buildCache);
    });
  }
});

describe('prunes', () => {
  it('image prune -f with nothing dangling (act8-12)', () => {
    const r = sh(diskMachine(), 'docker image prune -f');
    expect([text(r), r.exitCode]).toEqual(['Total reclaimed space: 0B\n', 0]);
  });

  it('image prune removes the untagged image; its layers stay with the tagged one', () => {
    const m = builtMachine();
    const r = sh(m, 'docker image prune -f');
    // TODO(reference): act8-23 is hand-written for these lines.
    expect(text(r)).toMatch(
      /^Deleted Images:\nuntagged: sha256:[0-9a-f]{64}\ndeleted: sha256:[0-9a-f]{64}\ndeleted: sha256:[0-9a-f]{64}\n\nTotal reclaimed space: 0B\n$/,
    );
    expect(r.machine.world.images.map((i) => i.tags)).toEqual([['demo-api:a']]);
    expect(otherEvents(r)).toEqual([{ type: 'image.removed', id: expect.any(String), tags: [] }]);
  });

  it('builder prune without -a keeps the records an image shares', () => {
    const m = builtMachine();
    const r = sh(m, 'docker builder prune -f');
    expect(text(r)).toBe('Total:\t0B\n');
    expect(r.machine.world.buildCache?.layers).toHaveLength(6);
  });

  it('builder prune -a -f: BuildKit’s tab-padded table and the total (act8-19, act8-22)', () => {
    const r = sh(builtMachine(), 'docker builder prune -a -f');
    const out = text(r).split('\n');
    expect(out[0]).toBe('ID\t\t\t\t\t\tRECLAIMABLE\tSIZE\t\tLAST ACCESSED');
    expect(out[1]).toMatch(/^[0-9a-z]{25} {15}\ttrue \t\t5\.37MB {4}\tLess than a second ago$/);
    expect(out[2]).toMatch(/^[0-9a-z]{25} {15}\ttrue \t217kB {5}\tLess than a second ago$/);
    expect(out.at(-2)).toBe('Total:\t5.665MB');
    expect(otherEvents(r)).toEqual([
      { type: 'build-cache.pruned', all: true, records: 6, bytes: 5_664_824 },
    ]);
    expect(text(sh(r.machine, 'docker system df'))).toContain(
      'Build Cache     0         0         0B        0B\n',
    );
  });

  it('system prune -a -f removes unused images and all build cache, then one total', () => {
    const m = builtMachine();
    const r = sh(m, 'docker system prune -a -f');
    expect(text(r)).toMatch(/^Deleted Images:\nuntagged: /);
    expect(text(r)).toContain('\nDeleted build cache objects:\n');
    expect(text(r)).toMatch(/\nTotal reclaimed space: 15\d\.\dMB\n$/);
    expect(r.machine.world.images).toEqual([]);
    expect(r.machine.world.buildCache?.layers ?? []).toEqual([]);
    expect(freeBytes(r.machine.world) - freeBytes(m.world)).toBeGreaterThan(150_000_000);
  });

  it('container prune removes only stopped containers', () => {
    const m = diskMachine();
    const r = sh(m, 'docker container prune -f');
    expect(text(r)).toBe(
      `Deleted Containers:\n${byName(m, 'lumen-migrations').id}\n\nTotal reclaimed space: 0B\n`,
    );
    expect(r.machine.world.containers).toHaveLength(5);
  });

  it('rmi of an image a container uses is refused (act8-21)', () => {
    const m = diskMachine();
    const redis = byName(m, 'lumen-redis');
    const r = sh(m, 'docker rmi redis:7.2');
    expect(text(r, 'stderr')).toBe(
      `Error response from daemon: conflict: unable to delete redis:7.2 (must be forced) - container ${redis.id.slice(0, 12)} is using its referenced image ${redis.imageId.slice(0, 12)}\n`,
    );
    expect(r.exitCode).toBe(1);
  });
});

describe('a full disk', () => {
  it('a RUN step whose layer does not fit fails the build (C8-09)', () => {
    const fresh = buildMachine();
    const m = {
      ...fresh,
      world: calibrateDisk(fresh.world, fresh.host.fs, { size: DISK_SIZE, free: 1_000_000 }),
    };
    const r = sh(m, 'docker build --progress=plain -t demo-api:b .');
    // TODO(reference): BuildKit's exact error when the snapshot runs out of space (C8-09).
    expect(text(r)).toContain(
      '#6 ERROR: process "/bin/sh -c apk add --no-cache curl" did not complete successfully: exit code: 1\n',
    );
    expect(r.exitCode).toBe(1);
  });

  it('MySQL waits for space instead of failing the write, and resumes on its next retry (C8-10)', () => {
    const base = stagingMachine();
    const db = byName(base, 'lumen-db');
    const key = mysqlStoreKey(db);
    if (key === undefined) throw new Error('no data directory');
    let world: DockerWorld = calibrateDisk(base.world, base.host.fs, {
      size: DISK_SIZE,
      free: MYSQL_WRITE_BYTES - 1,
    });
    const client = mysqlClient(
      () => world,
      (w) => {
        world = w;
      },
      key,
    );
    const before = client.count('lumen', 'products');
    expect(client.insert('lumen', 'products', 2)).toBe(true);
    expect(client.stalled()).toBe(true);
    expect(client.count('lumen', 'products')).toBe(before);
    expect(diskWaitStarted(base.world, world)).toEqual([
      { type: 'mysql.disk-wait', container: 'lumen-db', state: 'started' },
    ]);
    let m: Machine = { ...base, world, behaviors: stagingBehaviors };
    // TODO(reference): the exact line on MySQL 8.0.46 (C8-10).
    expect(text(sh(m, 'docker logs --tail 1 lumen-db'), 'stderr')).toMatch(
      /\[ERROR\] \[MY-000035\] \[Server\] Disk is full writing '\.\/binlog\.000001' \(OS errno 28 - No space left on device\)\. Waiting for someone to free space\.\.\. Retry in 60 secs\. Message reprinted in 600 secs\n$/,
    );
    const waiting = advance(m, 30_000);
    expect(waiting.machine.world.mysql?.[key]?.diskWait).toBeDefined();
    // Someone frees space: the next retry (60 s after the wait began) completes the write.
    const hostModel = waiting.machine.world.host;
    const disk = hostModel?.disk;
    if (!hostModel || !disk) throw new Error();
    m = {
      ...waiting.machine,
      world: {
        ...waiting.machine.world,
        host: { ...hostModel, disk: { ...disk, system: disk.system - 1e9 } },
      },
    };
    const resumed = advance(m, 60_000);
    expect(resumed.events).toContainEqual({
      type: 'mysql.disk-wait',
      container: 'lumen-db',
      state: 'resumed',
    });
    expect(resumed.machine.world.mysql?.[key]?.diskWait).toBeUndefined();
    expect(resumed.machine.world.mysql?.[key]?.databases.lumen?.products?.rows).toBe(
      (before ?? 0) + 2,
    );
  });

  it('loading a dump that does not fit is not simulated as a success: the honest message', () => {
    const base = stagingMachine();
    const m: Machine = {
      ...base,
      world: calibrateDisk(base.world, base.host.fs, { size: DISK_SIZE, free: MYSQL_WRITE_BYTES }),
      host: {
        ...base.host,
        fs: writeFile(
          base.host.fs,
          '/srv/backups/more.sql',
          "INSERT INTO `products` VALUES (4,'Banco'),(5,'Estante');\n",
        ),
      },
    };
    const sql = `mysql -uroot -p${ROOT_PASSWORD} lumen`;
    const r = sh(m, `docker exec -i lumen-db ${sql} < /srv/backups/more.sql`);
    expect(text(r, 'stderr')).toMatch(
      /simulador: no hay espacio en el disco para lo que querés cargar/,
    );
    expect(r.exitCode).toBe(2);
    expect(r.machine.world.mysql).toEqual(m.world.mysql);
  });
});
