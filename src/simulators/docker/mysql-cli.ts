/**
 * The `mysql` and `mysqldump` clients inside a MySQL container (script D137): what the act runs
 * from outside with `docker exec`. Only the local socket (`-h localhost`), the options of
 * section 7, counts and `SHOW` with `-e`, and SQL from stdin (a dump). Anything else answers the
 * simulator's honest message.
 */
import { simulatorMessage, type OutputChunk } from '../shell';
import { freeBytes } from './disk';
import {
  dataOf,
  dumpText,
  MYSQL_WRITE_BYTES,
  mysqlDataBytes,
  mysqlStoreKey,
  runSql,
  servesMysql,
} from './mysql';
import type { Behaviors, Container, DockerWorld, MysqlData, SimEvent } from './types';

export interface MysqlRun {
  world: DockerWorld;
  output: OutputChunk[];
  exitCode: number;
  /** How long it takes (a dump ~4 s, a restore ~20 s): the exec advances the clock this much. */
  duration: number;
  events: SimEvent[];
}

interface Login {
  user: string;
  /** undefined: no `-p`; `''`: `-p` alone (it asks). */
  password?: string;
  host?: string;
  database?: string;
}

const SOCKET_ERROR =
  "Can't connect to local MySQL server through socket '/var/run/mysqld/mysqld.sock' (2)";

/** Bytes per second a dump is written and a restore is loaded (implementation data). */
const DUMP_RATE = 12_000_000;
const RESTORE_RATE = 2_400_000;

interface Parsed {
  login: Login;
  /** Options of the client that the simulator runs. */
  flags: Set<string>;
  execute?: string;
  databases: string[];
  positional: string[];
  error?: string;
}

/** Options with a value, by their short letter and long name. */
const VALUE = { u: 'user', h: 'host', P: 'port', D: 'database', e: 'execute' } as const;

function parse(program: 'mysql' | 'mysqldump', args: string[]): Parsed {
  const login: Login = { user: 'root' };
  const flags = new Set<string>();
  const positional: string[] = [];
  let execute: string | undefined;
  const known =
    program === 'mysql'
      ? ['batch', 'table', 'skip-column-names', 'silent', 'raw', 'force', 'verbose']
      : [
          'single-transaction',
          'databases',
          'all-databases',
          'no-data',
          'quick',
          'routines',
          'triggers',
          'skip-lock-tables',
          'lock-tables',
          'no-create-info',
          'add-drop-database',
          'set-gtid-purged=OFF',
          'column-statistics=0',
          'no-tablespaces',
        ];
  const shortFlags: Record<string, string> =
    program === 'mysql'
      ? {
          B: 'batch',
          t: 'table',
          N: 'skip-column-names',
          s: 'silent',
          r: 'raw',
          f: 'force',
          v: 'verbose',
        }
      : {
          A: 'all-databases',
          B: 'databases',
          d: 'no-data',
          q: 'quick',
          R: 'routines',
          y: 'no-tablespaces',
        };
  const fail = (text: string): Parsed => ({ login, flags, databases: [], positional, error: text });
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--') {
      positional.push(...args.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      const inline = eq === -1 ? undefined : arg.slice(eq + 1);
      if (name === 'password') {
        login.password = inline ?? '';
        continue;
      }
      const valued = Object.values(VALUE).find((v) => v === name);
      if (valued) {
        const value = inline ?? args[++i];
        if (value === undefined)
          return fail(`${program}: option '--${name}' requires an argument\n`);
        if (valued === 'user') login.user = value;
        else if (valued === 'host') login.host = value;
        else if (valued === 'database') login.database = value;
        else if (valued === 'execute') execute = value;
        continue;
      }
      if (known.includes(arg.slice(2)) || known.includes(name)) {
        flags.add(name);
        continue;
      }
      return fail(
        simulatorMessage(`${program} --${name} todavía no está disponible en el simulador`),
      );
    }
    if (arg.startsWith('-') && arg.length > 1) {
      for (let j = 1; j < arg.length; j++) {
        const letter = arg[j] ?? '';
        if (letter === 'p') {
          // `-pSECRET` (glued): `-p` alone asks for it.
          login.password = arg.slice(j + 1);
          break;
        }
        const long = VALUE[letter as keyof typeof VALUE];
        if (long) {
          const glued = arg.slice(j + 1);
          const value = glued !== '' ? glued : args[++i];
          if (value === undefined)
            return fail(`${program}: option '-${letter}' requires an argument\n`);
          if (long === 'user') login.user = value;
          else if (long === 'host') login.host = value;
          else if (long === 'database') login.database = value;
          else if (long === 'execute' && program === 'mysql') execute = value;
          else if (long === 'port') continue;
          else
            return fail(
              simulatorMessage(`${program} -${letter} todavía no está disponible en el simulador`),
            );
          break;
        }
        const flag = shortFlags[letter];
        if (flag) {
          flags.add(flag);
          continue;
        }
        return fail(
          simulatorMessage(`${program} -${letter} todavía no está disponible en el simulador`),
        );
      }
      continue;
    }
    positional.push(arg);
  }
  return {
    login,
    flags,
    ...(execute !== undefined ? { execute } : {}),
    databases: [],
    positional,
  };
}

const PASSWORD_WARNING = (program: string) =>
  `${program}: [Warning] Using a password on the command line interface can be insecure.\n`;

interface ClientEnv {
  world: DockerWorld;
  behaviors: Behaviors;
  self: Container;
  /** stdin as the client gets it: `null` is the terminal (`-it`). */
  stdin: string | null;
  /** Its stdout is a terminal (`docker exec -t`). */
  tty: boolean;
}

/** Connects like the clients do: warning, readiness (2002), then the password (1045). */
function connect(
  program: 'mysql' | 'mysqldump',
  parsed: Parsed,
  env: ClientEnv,
  chunks: OutputChunk[],
): { ok: true; data: MysqlData } | { ok: false; exitCode: number } {
  const { login } = parsed;
  const err = (text: string) => chunks.push({ stream: 'stderr', text });
  const code = program === 'mysql' ? 1 : 2;
  if (login.host !== undefined && login.host !== 'localhost' && login.host !== '127.0.0.1') {
    err(
      simulatorMessage(
        `${program} -h ${login.host} todavía no está disponible: acá solo se conecta al servidor de este contenedor`,
      ),
    );
    return { ok: false, exitCode: 1 };
  }
  if (login.password !== undefined && login.password !== '') err(PASSWORD_WARNING(program));
  let password = login.password;
  if (password === '') {
    if (env.stdin === null) {
      err(
        simulatorMessage(
          `escribir la contraseña cuando ${program} la pide todavía no está disponible: pasala con -p"$MYSQL_ROOT_PASSWORD" adentro de sh -c '…'`,
        ),
      );
      return { ok: false, exitCode: 1 };
    }
    // Without a terminal it reads the password from stdin (C6-03: nothing, so none).
    err('Enter password: ');
    password = env.stdin.split('\n')[0] ?? '';
  }
  const behavior = env.self.behavior ? env.behaviors[env.self.behavior] : undefined;
  const isServer = behavior?.datastore === 'mysql';
  if (!isServer || !servesMysql(env.world, env.self, true)) {
    err(
      program === 'mysql'
        ? `ERROR 2002 (HY000): ${SOCKET_ERROR}\n`
        : `mysqldump: Got error: 2002: ${SOCKET_ERROR} when trying to connect\n`,
    );
    return { ok: false, exitCode: code };
  }
  const data = dataOf(env.world, env.self) as MysqlData;
  const account = data.users[login.user];
  const using = password ? 'YES' : 'NO';
  if (!account || account.password !== (password ?? '')) {
    const denied = `Access denied for user '${login.user}'@'localhost' (using password: ${using})`;
    err(
      program === 'mysql'
        ? `ERROR 1045 (28000): ${denied}\n`
        : `mysqldump: Got error: 1045: ${denied} when trying to connect\n`,
    );
    return { ok: false, exitCode: code };
  }
  return { ok: true, data };
}

const canUse = (data: MysqlData, user: string, db: string) => {
  const account = data.users[user];
  return account !== undefined && (account.databases === '*' || account.databases.includes(db));
};

/** `mysqldump [options] db | --databases db… | --all-databases` (act6-08…11). */
export function mysqldumpCli(args: string[], env: ClientEnv): MysqlRun {
  const chunks: OutputChunk[] = [];
  const done = (exitCode: number, duration = 0, world = env.world): MysqlRun => ({
    world,
    output: chunks,
    exitCode,
    duration,
    events: [],
  });
  const parsed = parse('mysqldump', args);
  if (parsed.error) {
    chunks.push({ stream: 'stderr', text: parsed.error });
    return done(parsed.error.startsWith('simulador:') ? 1 : 2);
  }
  const all = parsed.flags.has('all-databases');
  const withDb = all || parsed.flags.has('databases');
  if (!all && parsed.positional.length === 0) {
    chunks.push({
      stream: 'stdout',
      text: 'Usage: mysqldump [OPTIONS] database [tables]\nOR     mysqldump [OPTIONS] --databases [OPTIONS] DB1 [DB2 DB3...]\nOR     mysqldump [OPTIONS] --all-databases [OPTIONS]\nFor more options, use mysqldump --help\n',
    });
    return done(1);
  }
  if (!withDb && parsed.positional.length > 1) {
    chunks.push({
      stream: 'stderr',
      text: simulatorMessage(
        'elegir tablas sueltas con mysqldump todavía no está disponible: probá con --databases lumen',
      ),
    });
    return done(1);
  }
  const connected = connect('mysqldump', parsed, env, chunks);
  if (!connected.ok) return done(connected.exitCode);
  const { data } = connected;
  const user = parsed.login.user;
  const databases = all
    ? Object.keys(data.databases)
        .filter((db) => canUse(data, user, db))
        .sort()
    : parsed.positional;
  for (const db of databases) {
    if (!data.databases[db]) {
      chunks.push({
        stream: 'stderr',
        text: `mysqldump: Got error: 1049: Unknown database '${db}' when selecting the database\n`,
      });
      return done(2);
    }
    if (!canUse(data, user, db)) {
      chunks.push({
        stream: 'stderr',
        text: `mysqldump: Got error: 1044: Access denied for user '${user}'@'%' to database '${db}' when selecting the database\n`,
      });
      return done(2);
    }
  }
  if (data.users[user]?.databases !== '*' && !parsed.flags.has('no-tablespaces')) {
    // A user without the PROCESS privilege: the tablespaces part fails, the dump goes on (C6-02).
    chunks.push({
      stream: 'stderr',
      text: "mysqldump: Error: 'Access denied; you need (at least one of) the PROCESS privilege(s) for this operation' when trying to dump tablespaces\n",
    });
  }
  const preview = dumpText(data, databases, { at: env.world.now, withDb, noData: false, all });
  const duration = Math.max(200, Math.round((preview.bytes / DUMP_RATE) * 1000));
  // The rows are read at the start (one transaction); the footer is written at the end.
  const dump = dumpText(data, databases, {
    at: env.world.now + duration,
    withDb,
    noData: parsed.flags.has('no-data'),
    all,
  });
  chunks.push({ stream: 'stdout', text: dump.text, bytes: dump.bytes });
  return done(0, duration);
}

/** MySQL's boxed table (a terminal) or tab-separated batch output (no terminal). */
function table(header: string[], rows: string[][], boxed: boolean, numeric: boolean[]): string {
  if (!boxed) return [header, ...rows].map((r) => r.join('\t') + '\n').join('');
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const line = '+' + widths.map((w) => '-'.repeat(w + 2)).join('+') + '+\n';
  const row = (cells: string[], align: boolean) =>
    '|' +
    cells
      .map(
        (c, i) =>
          ` ${align && numeric[i] ? c.padStart(widths[i] ?? 0) : c.padEnd(widths[i] ?? 0)} `,
      )
      .join('|') +
    '|\n';
  return line + row(header, false) + line + rows.map((r) => row(r, true)).join('') + line;
}

const SYSTEM_DATABASES = ['information_schema', 'mysql', 'performance_schema', 'sys'];

/**
 * `mysql [options] [db] [-e "…"]` and SQL from stdin. Queries: `SELECT COUNT(*) FROM
 * [db.]table`, `SELECT 1`, `SHOW DATABASES`, `SHOW TABLES`.
 */
export function mysqlCli(args: string[], env: ClientEnv): MysqlRun {
  const chunks: OutputChunk[] = [];
  const events: SimEvent[] = [];
  const done = (exitCode: number, duration = 0, world = env.world): MysqlRun => ({
    world,
    output: chunks,
    exitCode,
    duration,
    events,
  });
  const parsed = parse('mysql', args);
  if (parsed.error) {
    chunks.push({ stream: 'stderr', text: parsed.error });
    return done(1);
  }
  if (parsed.positional.length > 1) {
    chunks.push({
      stream: 'stderr',
      text: simulatorMessage('mysql acepta una sola base como argumento'),
    });
    return done(1);
  }
  if (parsed.execute === undefined && env.stdin === null) {
    // D137: no interactive client.
    chunks.push({
      stream: 'stderr',
      text: simulatorMessage(
        'el cliente interactivo de mysql todavía no está disponible: probá con -e "SELECT …"',
      ),
    });
    return done(1);
  }
  const connected = connect('mysql', parsed, env, chunks);
  if (!connected.ok) return done(connected.exitCode);
  const { data } = connected;
  const user = parsed.login.user;
  const database = parsed.login.database ?? parsed.positional[0];
  if (database !== undefined && !data.databases[database] && !SYSTEM_DATABASES.includes(database)) {
    chunks.push({ stream: 'stderr', text: `ERROR 1049 (42000): Unknown database '${database}'\n` });
    return done(1);
  }
  if (
    database !== undefined &&
    !SYSTEM_DATABASES.includes(database) &&
    !canUse(data, user, database)
  ) {
    chunks.push({
      stream: 'stderr',
      text: `ERROR 1044 (42000): Access denied for user '${user}'@'%' to database '${database}'\n`,
    });
    return done(1);
  }

  if (parsed.execute === undefined) {
    // SQL from stdin: a dump (a restore) or an init file.
    const sql = env.stdin ?? '';
    if (sql.trim() === '') return done(0);
    const result = runSql(data, sql, database);
    const duration = Math.max(200, Math.round((sql.length / RESTORE_RATE) * 1000));
    if (!result.ok) {
      chunks.push({ stream: 'stderr', text: result.error });
      events.push({ type: 'mysql.restored', container: env.self.name, ok: false });
      return done(result.simulator ? 2 : 1);
    }
    // On a full disk MySQL does not fail the load: it waits for space and the client waits with
    // it, with no output. A client hanging until someone frees space is not simulated.
    const grows = mysqlDataBytes(result.data) - mysqlDataBytes(data);
    if (grows > 0 && freeBytes(env.world) < grows + MYSQL_WRITE_BYTES) {
      chunks.push({
        stream: 'stderr',
        text: simulatorMessage(
          'no hay espacio en el disco para lo que querés cargar: MySQL se quedaría esperando a que se libere (el simulador no carga nada); liberá espacio primero',
        ),
      });
      return done(2);
    }
    const key = mysqlStoreKey(env.self) as string;
    const world: DockerWorld = {
      ...env.world,
      mysql: { ...(env.world.mysql ?? {}), [key]: result.data },
    };
    events.push({
      type: 'mysql.restored',
      container: env.self.name,
      ok: true,
      tables: result.tables,
    });
    // Loading takes as long as the real bytes: the dump's rows count, not its stand-in text.
    const bytes = Object.entries(result.tables).reduce((n, [name, rows]) => {
      const [db = '', t = ''] = name.split('.');
      return n + rows * (result.data.databases[db]?.[t]?.rowBytes ?? 0);
    }, 0);
    return done(0, Math.max(duration, Math.round((bytes / RESTORE_RATE) * 1000)), world);
  }

  const output: string[] = [];
  const boxed = env.tty && !parsed.flags.has('batch');
  const skipHeader = parsed.flags.has('skip-column-names');
  const statements = parsed.execute
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  for (const statement of statements) {
    let m: RegExpExecArray | null;
    const print = (header: string[], rows: string[][], numeric: boolean[]) => {
      const text = table(header, rows, boxed, numeric);
      output.push(skipHeader && !boxed ? text.split('\n').slice(1).join('\n') : text);
    };
    if (
      (m = /^SELECT\s+COUNT\(\s*\*\s*\)\s+FROM\s+(?:`?([\w-]+)`?\.)?`?(\w+)`?$/i.exec(statement))
    ) {
      const db = m[1] ?? database;
      const name = m[2] ?? '';
      if (db === undefined) {
        flush();
        chunks.push({
          stream: 'stderr',
          text: 'ERROR 1046 (3D000) at line 1: No database selected\n',
        });
        return done(1);
      }
      if (!data.databases[db]) {
        flush();
        chunks.push({
          stream: 'stderr',
          text: `ERROR 1049 (42000) at line 1: Unknown database '${db}'\n`,
        });
        return done(1);
      }
      const t = data.databases[db]?.[name];
      if (!t) {
        flush();
        chunks.push({
          stream: 'stderr',
          text: `ERROR 1146 (42S02) at line 1: Table '${db}.${name}' doesn't exist\n`,
        });
        return done(1);
      }
      print([statement.match(/COUNT\(\s*\*\s*\)/i)?.[0] ?? 'COUNT(*)'], [[String(t.rows)]], [true]);
      continue;
    }
    if (/^SELECT\s+1$/i.test(statement)) {
      print(['1'], [['1']], [true]);
      continue;
    }
    if (/^SHOW\s+DATABASES$/i.test(statement)) {
      const names = [
        ...SYSTEM_DATABASES,
        ...Object.keys(data.databases).filter((d) => canUse(data, user, d)),
      ].sort();
      const visible =
        data.users[user]?.databases === '*'
          ? names
          : names.filter(
              (n) =>
                n === 'information_schema' || n === 'performance_schema' || canUse(data, user, n),
            );
      print(
        ['Database'],
        visible.map((n) => [n]),
        [false],
      );
      continue;
    }
    if (/^SHOW\s+TABLES$/i.test(statement)) {
      if (database === undefined) {
        flush();
        chunks.push({
          stream: 'stderr',
          text: 'ERROR 1046 (3D000) at line 1: No database selected\n',
        });
        return done(1);
      }
      const names = Object.keys(data.databases[database] ?? {}).sort();
      // An empty result prints nothing, not even the header.
      if (names.length)
        print(
          [`Tables_in_${database}`],
          names.map((n) => [n]),
          [false],
        );
      continue;
    }
    flush();
    chunks.push({
      stream: 'stderr',
      text: simulatorMessage(
        'esa consulta todavía no está disponible: probá con SELECT COUNT(*) …',
      ),
    });
    return done(1);
  }
  flush();
  return done(0);

  function flush() {
    if (output.length) chunks.push({ stream: 'stdout', text: output.splice(0).join('') });
  }
}
