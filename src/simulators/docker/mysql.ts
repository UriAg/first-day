/**
 * MySQL 8.0 as the chapters need it (script D137, section 9; reference/outputs/act6-01…27): the
 * official image's entrypoint (initialize an empty data directory, or start on an existing one),
 * the data directory's content (users, databases, row counts) and the two clients used from
 * outside, `mysql` and `mysqldump`.
 *
 * A server is a container whose app declares `datastore: 'mysql'`. Its data lives in the world
 * by the volume mounted at `/var/lib/mysql` (`DockerWorld.mysql`), so it survives the container
 * and goes with the volume. The entrypoint's rules come from the image's documentation:
 * - an empty data directory is initialized, which needs a root password option;
 * - `MYSQL_ROOT_PASSWORD`, `MYSQL_DATABASE`, `MYSQL_USER`/`MYSQL_PASSWORD` and the files of
 *   `/docker-entrypoint-initdb.d` act **only** then; on an existing directory they are ignored.
 *
 * What a dump looks like is mysqldump's own format; its rows are stand-ins (`(1,…)`), with the
 * real size kept apart (docs/architecture/simplifications.md).
 */
import { simulatorMessage, type DirNode, type FsNode } from '../shell';
import type {
  Container,
  DockerWorld,
  Image,
  LogLine,
  MysqlClient,
  MysqlData,
  MysqlTable,
  SimEvent,
} from './types';
import { hexId } from './format';
import { freeBytes } from './disk';
import { appendLogs } from './exec';

export const MYSQL_DATADIR = '/var/lib/mysql';
export const MYSQL_PORT = 3306;
export const MYSQL_INITDB = '/docker-entrypoint-initdb.d';
const INITDB = MYSQL_INITDB;
const SOCKET = '/var/run/mysqld/mysqld.sock';

/** Bytes of a freshly initialized data directory (system tables, undo and redo logs). */
export const MYSQL_EMPTY_BYTES = 163_400_000;
/** mysqldump's `--net-buffer-length` default: the longest `INSERT` line it writes. */
export const NET_BUFFER = 1_046_528;
/** Row size assumed when a restored dump does not say (one partial `INSERT` line). */
const DEFAULT_ROW_BYTES = 256;

/** Where a MySQL container keeps its data in `world.mysql` (the volume at /var/lib/mysql). */
export function mysqlStoreKey(container: Container): string | undefined {
  const m = container.config.mounts.find((x) => x.destination === MYSQL_DATADIR);
  return m?.type === 'volume' ? m.name : undefined;
}

/** `8.0.46` from the image's `MYSQL_VERSION=8.0.46-1.el9`. */
export function serverVersion(image: Image | undefined): { server: string; package: string } {
  const pair = image?.config.env.find((e) => e.startsWith('MYSQL_VERSION='));
  const pkg = pair ? pair.slice('MYSQL_VERSION='.length) : '8.0.46-1.el9';
  return { server: pkg.split('-')[0] ?? pkg, package: pkg };
}

export function mysqlDataBytes(data: MysqlData): number {
  let bytes = MYSQL_EMPTY_BYTES;
  for (const tables of Object.values(data.databases)) {
    for (const t of Object.values(tables)) bytes += t.rows * t.rowBytes;
  }
  return bytes;
}

/** The files MySQL keeps in its data directory (for `ls` inside the container). */
export function mysqlDatadirListing(data: MysqlData): Record<string, FsNode> {
  const meta = { owner: 'mysql', group: 'mysql', mtime: data.initializedAt };
  const file = (size: number, mode = '640'): FsNode => ({
    kind: 'file',
    content: '',
    size,
    mode,
    ...meta,
  });
  const dir = (children: Record<string, FsNode> = {}): DirNode => ({
    kind: 'dir',
    children,
    mode: '750',
    ...meta,
  });
  const listing: Record<string, FsNode> = {
    'auto.cnf': file(56),
    'binlog.000001': file(157),
    'binlog.index': file(16),
    ib_buffer_pool: file(3_024),
    ibdata1: file(12_582_912),
    ibtmp1: file(12_582_912),
    'mysql.ibd': file(25_165_824),
    'mysql.sock': { kind: 'file', content: '', mode: '777', ...meta },
    mysql: dir(),
    performance_schema: dir(),
    sys: dir(),
    undo_001: file(16_777_216, '600'),
    undo_002: file(16_777_216, '600'),
  };
  for (const [db, tables] of Object.entries(data.databases)) {
    listing[db] = dir(
      Object.fromEntries(
        Object.entries(tables).map(([name, t]) => [
          `${name}.ibd`,
          file(Math.max(114_688, Math.ceil((t.rows * t.rowBytes) / 16_384) * 16_384)),
        ]),
      ),
    );
  }
  return listing;
}

/** Whether the server in `target` accepts connections now (running, initialized, ready). */
export function servesMysql(world: DockerWorld, target: Container, datastore: boolean): boolean {
  const ready = target.process?.readyAt === undefined || world.now >= target.process.readyAt;
  return (
    datastore && target.state.status === 'running' && ready && dataOf(world, target) !== undefined
  );
}

export function dataOf(world: DockerWorld, container: Container): MysqlData | undefined {
  const key = mysqlStoreKey(container);
  return key === undefined ? undefined : world.mysql?.[key];
}

function withData(
  world: DockerWorld,
  key: string,
  update: (data: MysqlData) => MysqlData,
): DockerWorld {
  const data = world.mysql?.[key];
  if (!data) return world;
  return { ...world, mysql: { ...(world.mysql ?? {}), [key]: update(data) } };
}

/** What a write needs free on the disk: one InnoDB page. */
export const MYSQL_WRITE_BYTES = 16_384;
/** MySQL checks again every minute whether there is space, and repeats its message every ten. */
export const DISK_RETRY = 60_000;
export const DISK_REPRINT = 600_000;

/** The running MySQL server on a data directory, if any. */
export function serverOf(world: DockerWorld, key: string): Container | undefined {
  return world.containers.find(
    (c) => c.state.status === 'running' && mysqlStoreKey(c) === key && c.behavior !== undefined,
  );
}

/**
 * MySQL's line when a write finds the disk full (D160; MySQL's documented behavior).
 * TODO(reference): the exact prefix, code and suffix on 8.0.46 (C8-10).
 */
export function diskFullLine(at: number, binlog: number): LogLine {
  const file = `./binlog.${String(binlog).padStart(6, '0')}`;
  return {
    time: at,
    stream: 'stderr',
    text: `${serverTime(at)} 14 [ERROR] [MY-000035] [Server] Disk is full writing '${file}' (OS errno 28 - No space left on device). Waiting for someone to free space... Retry in 60 secs. Message reprinted in 600 secs`,
  };
}

/**
 * A write on a full disk: the server starts waiting (and says so in its log, if the daemon can
 * still write it), and the write waits with it.
 */
function waitForDisk(
  world: DockerWorld,
  key: string,
  write: { database: string; table: string; rows: number },
): DockerWorld {
  const data = world.mysql?.[key];
  if (!data) return world;
  const waiting = data.diskWait;
  const next = withData(world, key, (d) => ({
    ...d,
    diskWait: {
      since: waiting?.since ?? world.now,
      pending: [...(waiting?.pending ?? []), write],
    },
  }));
  if (waiting) return next;
  const server = serverOf(world, key);
  return server
    ? appendLogs(next, [{ id: server.id, line: diskFullLine(world.now, data.binlog ?? 1) }])
    : next;
}

/** Adds rows to a table (the write itself). */
function addRows(world: DockerWorld, key: string, db: string, table: string, n: number) {
  return withData(world, key, (data) => {
    const current = data.databases[db]?.[table];
    if (!current) return data;
    return {
      ...data,
      databases: {
        ...data.databases,
        [db]: {
          ...data.databases[db],
          [table]: {
            ...current,
            rows: current.rows + n,
            lastId: (current.lastId ?? current.rows) + n,
          },
        },
      },
    };
  });
}

/**
 * The server's retry at `at` while it waits for disk: with space, the waiting writes complete;
 * without it, every ten minutes it repeats its message.
 */
export function retryDisk(
  world: DockerWorld,
  key: string,
  at: number,
): { world: DockerWorld; resumed: boolean } {
  const data = world.mysql?.[key];
  const wait = data?.diskWait;
  if (!data || !wait) return { world, resumed: false };
  if (freeBytes(world) >= MYSQL_WRITE_BYTES) {
    let next = withData(world, key, (d) => {
      const rest = { ...d };
      delete rest.diskWait;
      return rest;
    });
    for (const w of wait.pending) next = addRows(next, key, w.database, w.table, w.rows);
    return { world: next, resumed: true };
  }
  const server = serverOf(world, key);
  if (server && (at - wait.since) % DISK_REPRINT === 0) {
    return {
      world: appendLogs(world, [{ id: server.id, line: diskFullLine(at, data.binlog ?? 1) }]),
      resumed: false,
    };
  }
  return { world, resumed: false };
}

/** `mysql.disk-wait` started events for servers that began waiting between two worlds. */
export function diskWaitStarted(before: DockerWorld, after: DockerWorld): SimEvent[] {
  const events: SimEvent[] = [];
  for (const [key, data] of Object.entries(after.mysql ?? {})) {
    const server = serverOf(after, key);
    if (data.diskWait && !before.mysql?.[key]?.diskWait && server) {
      events.push({ type: 'mysql.disk-wait', container: server.name, state: 'started' });
    }
  }
  return events;
}

/** The next retry after `from` of a server waiting for disk. */
export function nextDiskRetry(data: MysqlData, from: number): number | undefined {
  const wait = data.diskWait;
  if (!wait) return undefined;
  return wait.since + (Math.floor((from - wait.since) / DISK_RETRY) + 1) * DISK_RETRY;
}

/** A client on one data directory, reading and writing through `get`/`set` (like Redis's). */
export function mysqlClient(
  get: () => DockerWorld,
  set: (world: DockerWorld) => void,
  key: string,
): MysqlClient {
  const stalled = () => {
    const world = get();
    return world.mysql?.[key]?.diskWait !== undefined;
  };
  return {
    count: (db, table) => get().mysql?.[key]?.databases[db]?.[table]?.rows,
    insert(db, table, n = 1) {
      const world = get();
      const current = world.mysql?.[key]?.databases[db]?.[table];
      if (!current) return false;
      // MySQL does not fail a write on a full disk: it waits (D160).
      if (stalled() || freeBytes(world) < MYSQL_WRITE_BYTES) {
        set(waitForDisk(world, key, { database: db, table, rows: n }));
        return true;
      }
      set(addRows(world, key, db, table, n));
      return true;
    },
    stalled,
  };
}

/** Writes a data directory into a volume (for building snapshots). */
export function seedMysql(world: DockerWorld, volume: string, data: MysqlData): DockerWorld {
  return { ...world, mysql: { ...(world.mysql ?? {}), [volume]: data } };
}

/**
 * Applies changes to the data of the MySQL container `name` (for snapshots and world effects:
 * Caro's orders). Returns the new world.
 */
export function withMysql(
  world: DockerWorld,
  name: string,
  apply: (client: MysqlClient) => void,
): DockerWorld {
  const target = world.containers.find((c) => c.name === name);
  const key = target ? mysqlStoreKey(target) : undefined;
  if (key === undefined) throw new Error(`no MySQL data for ${name}`);
  let current = world;
  apply(
    mysqlClient(
      () => current,
      (w) => {
        current = w;
      },
      key,
    ),
  );
  return current;
}

// --- The entrypoint (docker-entrypoint.sh of mysql:8.0) ---

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** `2025-12-12 08:51:03+00:00`, the entrypoint's notes. */
function noteTime(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+00:00`;
}

/** `2025-12-12T08:51:19.402113Z`, the server's lines: deterministic microseconds. */
function serverTime(ms: number): string {
  const iso = new Date(ms).toISOString().slice(0, 23);
  const micro = String(Number.parseInt(hexId(`mysql-us/${ms}`).slice(0, 4), 16) % 1000).padStart(
    3,
    '0',
  );
  return `${iso}${micro}Z`;
}

/** What the entrypoint decided on start. */
export interface MysqlStart {
  logs: LogLine[];
  /** It accepts connections from this time on. */
  readyAt?: number;
  /** It exits (an empty data directory without a password option). */
  exit?: { at: number; code: number };
  /** The data directory it leaves (initialized now), when it was empty. */
  initialized?: MysqlData;
}

const envOf = (container: Container): Record<string, string> =>
  Object.fromEntries(
    container.config.env.map((pair) => {
      const eq = pair.indexOf('=');
      return [pair.slice(0, eq), pair.slice(eq + 1)];
    }),
  );

/** The final server's start-up on an initialized directory (act6-27), from `t`. */
function serverStartLines(t: number, version: string, pid: number): LogLine[] {
  const err = (at: number, text: string): LogLine => ({
    time: at,
    stream: 'stderr',
    text: `${serverTime(at)} ${text}`,
  });
  return [
    err(
      t,
      "0 [Warning] [MY-011068] [Server] The syntax '--skip-host-cache' is deprecated and will be removed in a future release. Please use SET GLOBAL host_cache_size=0 instead.",
    ),
    err(
      t + 1,
      `0 [System] [MY-010116] [Server] /usr/sbin/mysqld (mysqld ${version}) starting as process ${pid}`,
    ),
    err(t + 8, '1 [System] [MY-013576] [InnoDB] InnoDB initialization has started.'),
    err(t + 294, '1 [System] [MY-013577] [InnoDB] InnoDB initialization has ended.'),
    err(t + 558, '0 [Warning] [MY-010068] [Server] CA certificate ca.pem is self signed.'),
    err(
      t + 558,
      '0 [System] [MY-013602] [Server] Channel mysql_main configured to support TLS. Encrypted connections are now supported for this channel.',
    ),
    err(
      t + 564,
      "0 [Warning] [MY-011810] [Server] Insecure configuration for --pid-file: Location '/var/run/mysqld' in the path is accessible to all OS users. Consider choosing a different directory.",
    ),
    err(
      t + 590,
      "0 [System] [MY-011323] [Server] X Plugin ready for connections. Bind-address: '::' port: 33060, socket: /var/run/mysqld/mysqlx.sock",
    ),
    err(
      t + 590,
      `0 [System] [MY-010931] [Server] /usr/sbin/mysqld: ready for connections. Version: '${version}'  socket: '${SOCKET}'  port: 3306  MySQL Community Server - GPL.`,
    ),
  ];
}

/** Time the final server is ready after its first line. */
const SERVER_READY_AFTER = 590;

/**
 * What `mysql:8.0`'s entrypoint does when the container starts at `t` (act6-02, act6-26,
 * act6-27). `readInitFile`: the files of `/docker-entrypoint-initdb.d` (through the container's
 * mounts), run only when the data directory is empty.
 */
export function mysqlEntrypoint(
  container: Container,
  image: Image | undefined,
  existing: MysqlData | undefined,
  t: number,
  initFiles: { name: string; content: string }[],
): MysqlStart {
  const { server: version, package: pkg } = serverVersion(image);
  const out = (at: number, text: string): LogLine => ({ time: at, stream: 'stdout', text });
  const err = (at: number, text: string): LogLine => ({ time: at, stream: 'stderr', text });
  const note = (at: number, text: string) =>
    out(at, `${noteTime(at)} [Note] [Entrypoint]: ${text}`);
  const started = `Entrypoint script for MySQL Server ${pkg} started.`;
  const logs: LogLine[] = [
    note(t, started),
    note(t + 400, "Switching to dedicated user 'mysql'"),
    note(t + 420, started),
  ];

  if (existing) {
    // An existing data directory: straight to the server (act6-27).
    const begin = t + 900;
    logs.push(out(t + 440, `'${MYSQL_DATADIR}/mysql.sock' -> '${SOCKET}'`));
    logs.push(...serverStartLines(begin, version, 1));
    return { logs, readyAt: begin + SERVER_READY_AFTER };
  }

  const env = envOf(container);
  const rootPassword = env.MYSQL_ROOT_PASSWORD;
  const allowEmpty =
    env.MYSQL_ALLOW_EMPTY_PASSWORD !== undefined && env.MYSQL_ALLOW_EMPTY_PASSWORD !== '';
  const random =
    env.MYSQL_RANDOM_ROOT_PASSWORD !== undefined && env.MYSQL_RANDOM_ROOT_PASSWORD !== '';
  if (!rootPassword && !allowEmpty && !random) {
    // act6-26: the error and the three options, then it exits 1.
    const at = t + 1000;
    logs.push(
      err(
        at,
        `${noteTime(at)} [ERROR] [Entrypoint]: Database is uninitialized and password option is not specified`,
      ),
      err(at, '    You need to specify one of the following as an environment variable:'),
      err(at, '    - MYSQL_ROOT_PASSWORD'),
      err(at, '    - MYSQL_ALLOW_EMPTY_PASSWORD'),
      err(at, '    - MYSQL_RANDOM_ROOT_PASSWORD'),
    );
    return { logs, exit: { at: at + 20, code: 1 } };
  }

  // An empty data directory: initialize it, run the init files with a temporary server, then
  // start the real one (act6-02's sequence and times).
  const s = (at: number, text: string) => err(at, `${serverTime(at)} ${text}`);
  const init = t + 1000;
  logs.push(
    note(init, 'Initializing database files'),
    s(
      init + 203,
      "0 [Warning] [MY-011068] [Server] The syntax '--skip-host-cache' is deprecated and will be removed in a future release. Please use SET GLOBAL host_cache_size=0 instead.",
    ),
    s(
      init + 204,
      `0 [System] [MY-013169] [Server] /usr/sbin/mysqld (mysqld ${version}) initializing of server in progress as process 80`,
    ),
    s(init + 216, '1 [System] [MY-013576] [InnoDB] InnoDB initialization has started.'),
    s(init + 1079, '1 [System] [MY-013577] [InnoDB] InnoDB initialization has ended.'),
    s(
      init + 2780,
      '6 [Warning] [MY-010453] [Server] root@localhost is created with an empty password ! Please consider switching off the --initialize-insecure option.',
    ),
  );
  const temp = t + 9000;
  logs.push(
    note(temp, 'Database files initialized'),
    note(temp, 'Starting temporary server'),
    s(
      temp + 380,
      "0 [Warning] [MY-011068] [Server] The syntax '--skip-host-cache' is deprecated and will be removed in a future release. Please use SET GLOBAL host_cache_size=0 instead.",
    ),
    s(
      temp + 381,
      `0 [System] [MY-010116] [Server] /usr/sbin/mysqld (mysqld ${version}) starting as process 130`,
    ),
    s(temp + 396, '1 [System] [MY-013576] [InnoDB] InnoDB initialization has started.'),
    s(temp + 701, '1 [System] [MY-013577] [InnoDB] InnoDB initialization has ended.'),
    s(temp + 1066, '0 [Warning] [MY-010068] [Server] CA certificate ca.pem is self signed.'),
    s(
      temp + 1066,
      '0 [System] [MY-013602] [Server] Channel mysql_main configured to support TLS. Encrypted connections are now supported for this channel.',
    ),
    s(
      temp + 1071,
      "0 [Warning] [MY-011810] [Server] Insecure configuration for --pid-file: Location '/var/run/mysqld' in the path is accessible to all OS users. Consider choosing a different directory.",
    ),
    s(
      temp + 1098,
      '0 [System] [MY-011323] [Server] X Plugin ready for connections. Socket: /var/run/mysqld/mysqlx.sock',
    ),
    s(
      temp + 1098,
      `0 [System] [MY-010931] [Server] /usr/sbin/mysqld: ready for connections. Version: '${version}'  socket: '${SOCKET}'  port: 0  MySQL Community Server - GPL.`,
    ),
    note(temp + 1100, 'Temporary server started.'),
    out(temp + 1110, `'${MYSQL_DATADIR}/mysql.sock' -> '${SOCKET}'`),
  );
  for (const zone of [
    'iso3166.tab',
    'leap-seconds.list',
    'leapseconds',
    'tzdata.zi',
    'zone.tab',
    'zone1970.tab',
  ]) {
    logs.push(
      err(
        temp + 1500,
        `Warning: Unable to load '/usr/share/zoneinfo/${zone}' as time zone. Skipping it.`,
      ),
    );
  }
  const setup = t + 12000;
  let data: MysqlData = {
    initializedAt: t,
    version,
    users: {
      root: {
        password: random ? hexId(`random-root/${container.id}`).slice(0, 32) : (rootPassword ?? ''),
        databases: '*',
      },
    },
    databases: {},
  };
  const database = env.MYSQL_DATABASE;
  const user = env.MYSQL_USER;
  if (database) {
    logs.push(note(setup, `Creating database ${database}`));
    data = { ...data, databases: { ...data.databases, [database]: {} } };
  }
  if (user && env.MYSQL_PASSWORD) {
    logs.push(note(setup, `Creating user ${user}`));
    data = {
      ...data,
      users: {
        ...data.users,
        [user]: { password: env.MYSQL_PASSWORD, databases: database ? [database] : [] },
      },
    };
    if (database) logs.push(note(setup, `Giving user ${user} access to schema ${database}`));
  }
  logs.push(out(setup, ''));
  for (const file of [...initFiles].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    logs.push(note(setup, `/usr/local/bin/docker-entrypoint.sh: running ${INITDB}/${file.name}`));
    if (file.name.endsWith('.sql')) {
      const applied = runSql(data, file.content, database);
      if (applied.ok) data = applied.data;
    }
    logs.push(out(setup, ''));
  }
  // TODO(reference): the blank lines when `/docker-entrypoint-initdb.d` is empty.
  logs.push(out(setup, ''));
  logs.push(
    note(setup, 'Stopping temporary server'),
    s(
      setup + 689,
      `14 [System] [MY-013172] [Server] Received SHUTDOWN from user root. Shutting down mysqld (Version: ${version}).`,
    ),
    s(
      setup + 2339,
      `0 [System] [MY-010910] [Server] /usr/sbin/mysqld: Shutdown complete (mysqld ${version})  MySQL Community Server - GPL.`,
    ),
  );
  const stopped = t + 14000;
  logs.push(
    note(stopped, 'Temporary server stopped'),
    out(stopped, ''),
    note(stopped, 'MySQL init process done. Ready for start up.'),
    out(stopped, ''),
  );
  const final = t + 15800;
  logs.push(...serverStartLines(final, version, 1));
  return { logs, readyAt: final + SERVER_READY_AFTER, initialized: data };
}

// --- SQL: the statements a dump or a seed has ---

/** Rows of an `INSERT … VALUES …;` statement: its tuples, or `(a,…),…,(b,…)` ranges. */
function insertRows(values: string): { rows: number; lastId: number | undefined } {
  const range = /^\((\d+),…\),…,\((\d+),…\)$/.exec(values);
  if (range) {
    const first = Number(range[1]);
    const last = Number(range[2]);
    return { rows: last - first + 1, lastId: last };
  }
  let depth = 0;
  let quote: string | null = null;
  let rows = 0;
  let lastId: number | undefined;
  for (let i = 0; i < values.length; i++) {
    const ch = values[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '(') {
      if (depth === 0) {
        rows++;
        const id = /^\((\d+)[,)]/.exec(values.slice(i));
        if (id) lastId = Number(id[1]);
      }
      depth++;
    } else if (ch === ')') depth--;
  }
  return { rows, lastId };
}

type SqlResult =
  | { ok: true; data: MysqlData; tables: Record<string, number> }
  | { ok: false; error: string; simulator?: boolean };

const ident = (text: string) => text.replace(/^`|`$/g, '');

/**
 * Runs the SQL of a dump or an init file on `data`: `CREATE DATABASE`, `USE`, `DROP TABLE`,
 * `CREATE TABLE`, `INSERT`, and the statements that change nothing here (`SET`, `LOCK`…). A
 * dump with the client's warning in its first line (a dump made with `-t`) fails like the real
 * client (act6-23); other text the simulator does not read gets its own message.
 */
export function runSql(data: MysqlData, sql: string, defaultDb?: string): SqlResult {
  const lines = sql.split('\n').map((l) => l.replace(/\r$/, ''));
  const first = lines.find((l) => l.trim() !== '');
  if (first !== undefined && /^(mysqldump|mysql): \[Warning\]/.test(first)) {
    // The client counts the statement from line 3 and quotes it from its own line 1 (C6-05).
    const near = sql.replace(/\r/g, '').slice(0, 80);
    return {
      ok: false,
      error: `ERROR 1064 (42000) at line 3: You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '${near}' at line 1\n`,
    };
  }
  let current = data;
  let db = defaultDb;
  const touched: Record<string, number> = {};
  let statement = '';
  let startLine = 0;
  const setTable = (name: string, table: MysqlTable | undefined) => {
    if (db === undefined) return;
    const rest = Object.entries(current.databases[db] ?? {}).filter(([k]) => k !== name);
    const tables = Object.fromEntries(table ? [...rest, [name, table]] : rest);
    current = { ...current, databases: { ...current.databases, [db]: tables } };
  };
  const rowBytesHint = new Map<string, number[]>();
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (statement === '' && (line === '' || line.startsWith('-- ') || line === '--')) continue;
    if (statement === '') startLine = index + 1;
    statement += (statement ? '\n' : '') + raw;
    if (!line.endsWith(';')) continue;
    const text = statement.trim().replace(/;$/, '').trim();
    statement = '';
    if (/^\/\*!\d+ .*\*\/$/s.test(text) || /^(SET|LOCK TABLES|UNLOCK TABLES)\b/i.test(text))
      continue;
    let m: RegExpExecArray | null;
    if (
      (m = /^CREATE DATABASE (?:\/\*!32312 IF NOT EXISTS\*\/ |IF NOT EXISTS )?(`?[\w-]+`?)/i.exec(
        text,
      ))
    ) {
      const name = ident(m[1] ?? '');
      if (!current.databases[name])
        current = { ...current, databases: { ...current.databases, [name]: {} } };
      continue;
    }
    if ((m = /^USE (`?[\w-]+`?)$/i.exec(text))) {
      const name = ident(m[1] ?? '');
      if (!current.databases[name])
        return {
          ok: false,
          error: `ERROR 1049 (42000) at line ${startLine}: Unknown database '${name}'\n`,
        };
      db = name;
      continue;
    }
    const needDb = (): SqlResult | undefined =>
      db === undefined
        ? { ok: false, error: `ERROR 1046 (3D000) at line ${startLine}: No database selected\n` }
        : undefined;
    if ((m = /^DROP TABLE (?:IF EXISTS )?(`?\w+`?)$/i.exec(text))) {
      const missing = needDb();
      if (missing) return missing;
      setTable(ident(m[1] ?? ''), undefined);
      continue;
    }
    if ((m = /^CREATE TABLE (?:IF NOT EXISTS )?(`?\w+`?) /i.exec(text))) {
      const missing = needDb();
      if (missing) return missing;
      const name = ident(m[1] ?? '');
      setTable(name, { rows: 0, rowBytes: DEFAULT_ROW_BYTES, schema: `${text};` });
      continue;
    }
    if ((m = /^INSERT INTO (`?\w+`?) VALUES (.*)$/is.exec(text))) {
      const missing = needDb();
      if (missing) return missing;
      const name = ident(m[1] ?? '');
      const table = db !== undefined ? current.databases[db]?.[name] : undefined;
      if (!table) {
        return {
          ok: false,
          error: `ERROR 1146 (42S02) at line ${startLine}: Table '${db ?? ''}.${name}' doesn't exist\n`,
        };
      }
      const values = (m[2] ?? '').trim();
      const added = insertRows(values);
      const hints = rowBytesHint.get(`${db}.${name}`) ?? [];
      hints.push(
        values.includes('…')
          ? added.rows
          : Math.max(1, Math.round(values.length / Math.max(1, added.rows))) * -1,
      );
      rowBytesHint.set(`${db}.${name}`, hints);
      setTable(name, {
        ...table,
        rows: table.rows + added.rows,
        ...(added.lastId !== undefined ? { lastId: added.lastId } : {}),
      });
      touched[`${db}.${name}`] = table.rows + added.rows;
      continue;
    }
    return {
      ok: false,
      simulator: true,
      error: simulatorMessage(
        `mysql solo sabe cargar lo que escribe mysqldump (y los .sql del catálogo): no entiende la línea ${startLine}`,
      ),
    };
  }
  // Row sizes: a full `INSERT` line of a dump holds about NET_BUFFER bytes; a seed's tuples
  // say their own length (stored as negative hints).
  for (const [key, hints] of rowBytesHint) {
    const [dbName = '', tableName = ''] = key.split('.');
    const table = current.databases[dbName]?.[tableName];
    if (!table) continue;
    const elided = hints.filter((h) => h > 0);
    const literal = hints.filter((h) => h < 0).map((h) => -h);
    const rowBytes =
      elided.length > 1
        ? Math.round(NET_BUFFER / Math.max(...elided))
        : literal.length
          ? Math.round(literal.reduce((a, b) => a + b, 0) / literal.length)
          : DEFAULT_ROW_BYTES;
    current = {
      ...current,
      databases: {
        ...current.databases,
        [dbName]: { ...current.databases[dbName], [tableName]: { ...table, rowBytes } },
      },
    };
  }
  return { ok: true, data: current, tables: touched };
}

// --- mysqldump's output ---

const HEADER_SETS = [
  '/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;',
  '/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;',
  '/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;',
  '/*!50503 SET NAMES utf8mb4 */;',
  '/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;',
  "/*!40103 SET TIME_ZONE='+00:00' */;",
  '/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;',
  '/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;',
  "/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;",
  '/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;',
];

const FOOTER_SETS = [
  '/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;',
  '',
  '/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;',
  '/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;',
  '/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;',
  '/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;',
  '/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;',
  '/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;',
  '/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;',
];

/** `2025-12-12  9:41:07`: mysqldump pads the hour with a space (`%2d`). */
function completedOn(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${String(d.getUTCHours()).padStart(2, ' ')}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function genericSchema(name: string, table: MysqlTable): string {
  return `CREATE TABLE \`${name}\` (\n  \`id\` int NOT NULL AUTO_INCREMENT,\n  PRIMARY KEY (\`id\`)\n) ENGINE=InnoDB AUTO_INCREMENT=${(table.lastId ?? table.rows) + 1} DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;`;
}

/** A dump's text and the bytes it really has (the rows are stand-ins). */
export interface DumpOutput {
  text: string;
  bytes: number;
}

/** The `mysql` system database as `--all-databases` dumps it (its biggest tables). */
const SYSTEM_TABLES: Record<string, MysqlTable> = {
  columns_priv: { rows: 0, rowBytes: 200 },
  db: { rows: 2, rowBytes: 220 },
  global_grants: { rows: 70, rowBytes: 60 },
  help_topic: { rows: 701, rowBytes: 1700 },
  user: { rows: 5, rowBytes: 900 },
};

/**
 * What mysqldump writes for these databases at `at` (header and footer as act6-08). `withDb`:
 * `--databases`/`--all-databases` (adds `CREATE DATABASE` and `USE`). `noData`: schema only.
 */
export function dumpText(
  data: MysqlData,
  databases: string[],
  options: { at: number; withDb: boolean; noData: boolean; all: boolean },
): DumpOutput {
  const lines: string[] = [];
  let extra = 0;
  lines.push(
    `-- MySQL dump 10.13  Distrib ${data.version}, for Linux (x86_64)`,
    '--',
    `-- Host: localhost    Database: ${options.all ? '' : (databases[0] ?? '')}`,
    '-- ------------------------------------------------------',
    `-- Server version\t${data.version}`,
    '',
    ...HEADER_SETS,
    '',
  );
  const all: [string, Record<string, MysqlTable>][] = databases.map((db) => [
    db,
    data.databases[db] ?? {},
  ]);
  if (options.all) all.unshift(['mysql', SYSTEM_TABLES]);
  for (const [db, tables] of all) {
    if (options.withDb) {
      lines.push(
        '--',
        `-- Current Database: \`${db}\``,
        '--',
        '',
        `CREATE DATABASE /*!32312 IF NOT EXISTS*/ \`${db}\` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;`,
        '',
        `USE \`${db}\`;`,
        '',
      );
    }
    for (const name of Object.keys(tables).sort()) {
      const table = tables[name] as MysqlTable;
      lines.push(
        '--',
        `-- Table structure for table \`${name}\``,
        '--',
        '',
        `DROP TABLE IF EXISTS \`${name}\`;`,
        '/*!40101 SET @saved_cs_client     = @@character_set_client */;',
        '/*!50503 SET character_set_client = utf8mb4 */;',
        table.schema ?? genericSchema(name, table),
        '/*!40101 SET character_set_client = @saved_cs_client */;',
        '',
      );
      if (options.noData) continue;
      lines.push(
        '--',
        `-- Dumping data for table \`${name}\``,
        '--',
        '',
        `LOCK TABLES \`${name}\` WRITE;`,
        `/*!40000 ALTER TABLE \`${name}\` DISABLE KEYS */;`,
      );
      const perLine = Math.max(1, Math.floor(NET_BUFFER / Math.max(1, table.rowBytes)));
      const lastId = table.lastId ?? table.rows;
      const firstId = lastId - table.rows + 1;
      for (let from = 0; from < table.rows; from += perLine) {
        const a = firstId + from;
        const b = Math.min(lastId, a + perLine - 1);
        const tuples =
          b === a ? `(${a},…)` : b === a + 1 ? `(${a},…),(${b},…)` : `(${a},…),…,(${b},…)`;
        const line = `INSERT INTO \`${name}\` VALUES ${tuples};`;
        lines.push(line);
        extra += (b - a + 1) * table.rowBytes - (byteLen(tuples) - 0);
      }
      lines.push(`/*!40000 ALTER TABLE \`${name}\` ENABLE KEYS */;`, 'UNLOCK TABLES;', '');
    }
  }
  lines.push(...FOOTER_SETS, '', `-- Dump completed on ${completedOn(options.at)}`);
  const text = lines.join('\n') + '\n';
  return { text, bytes: byteLen(text) + extra };
}

const byteLen = (text: string) => new TextEncoder().encode(text).length;

/** What a file holds, read as a dump (for the engine and the Map). */
export interface DumpInfo {
  validity: 'valid' | 'empty' | 'tainted' | 'other';
  /** Databases it creates (with `--databases`) or its header names. */
  databases: string[];
  /** Rows per `db.table` it would load. */
  tables: Record<string, number>;
  /** `-- Dump completed on …` as written. */
  completedOn?: string;
  /** Its lines end in `\r\n` (written through a TTY). */
  crlf: boolean;
}

/**
 * Reads a file's content as a mysqldump dump: `valid` (header and `Dump completed` footer),
 * `empty` (0 bytes: the dump failed), `tainted` (a client warning in its first line, the mark of
 * `docker exec -t`), or `other`.
 */
export function dumpInfo(content: string): DumpInfo {
  const crlf = content.includes('\r\n');
  const clean = content.replace(/\r/g, '');
  if (content === '') return { validity: 'empty', databases: [], tables: {}, crlf };
  const first = clean.split('\n')[0] ?? '';
  const completed = /^-- Dump completed on (.+)$/m.exec(clean)?.[1];
  const header = /^-- Host: \S+ +Database: (\S*)$/m.exec(clean)?.[1];
  const created = [...clean.matchAll(/^CREATE DATABASE .*?`([\w-]+)`/gm)].map((m) => m[1] ?? '');
  const databases = created.length ? created : header ? [header] : [];
  const empty: MysqlData = {
    initializedAt: 0,
    version: '',
    users: {},
    databases: Object.fromEntries(databases.map((d) => [d, {}])),
  };
  const applied = runSql(
    empty,
    clean.replace(/^(mysqldump|mysql): \[Warning\].*\n/, ''),
    databases[0],
  );
  const tables = applied.ok
    ? Object.fromEntries(
        Object.entries(applied.data.databases).flatMap(([db, t]) =>
          Object.entries(t).map(([name, table]) => [`${db}.${name}`, table.rows]),
        ),
      )
    : {};
  let validity: DumpInfo['validity'] = 'other';
  if (/^(mysqldump|mysql): \[Warning\]/.test(first)) validity = 'tainted';
  else if (first.startsWith('-- MySQL dump') && completed !== undefined) validity = 'valid';
  return { validity, databases, tables, ...(completed ? { completedOn: completed } : {}), crlf };
}
