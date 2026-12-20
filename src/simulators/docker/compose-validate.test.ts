/**
 * Compose reads `compose.yaml` on every command (D247): the YAML and schema errors of a file the
 * user edited, the sizes Compose accepts, `logging:` and the daemon's refusal of an unknown log
 * option, and a named `up` that recreates diverged dependencies (M9.4, D242).
 */
import { describe, expect, it } from 'vitest';
import { writeFile } from '../shell';
import { COMPOSE_YAML, composeMachine } from './fixture-compose';
import { COMPOSE_YAML as STAGING_YAML, stagingMachine } from './fixture-mysql';
import { composeFileError, ramInBytes } from './compose-validate';
import { advance, run, type Machine } from './machine';

const PATH = '/srv/lumen/compose.yaml';

const plain = (m: Machine, line: string) => {
  const r = run(m, line, {}, { tty: false });
  const text = (s: string) =>
    r.output
      .filter((c) => c.stream === s)
      .map((c) => c.text)
      .join('');
  return { ...r, stdout: text('stdout'), stderr: text('stderr') };
};

const withFile = (m: Machine, content: string): Machine => ({
  ...m,
  host: { ...m.host, fs: writeFile(m.host.fs, PATH, content) },
});

const byName = (m: Machine, name: string) => m.world.containers.find((c) => c.name === name);

/** The fixture's file with `lines` added under `service:` (at the level of its `image:`). */
function under(content: string, service: string, lines: string): string {
  const header = `  ${service}:\n`;
  const at = content.indexOf(header);
  if (at < 0) throw new Error(service);
  const next = content.indexOf('\n', content.indexOf('image:', at)) + 1;
  return content.slice(0, next) + lines + content.slice(next);
}

const LOGGING = `    logging:
      driver: json-file
      options:
        max-size: '10m'
        max-file: '3'
`;

describe('YAML errors: a file that does not parse stops every Compose command', () => {
  it('a block indented one space too far after a value: mapping values are not allowed', () => {
    const file = under(COMPOSE_YAML, 'api', '     logging:\n       driver: json-file\n');
    const line = file.split('\n').indexOf('     logging:') + 1;
    expect(composeFileError(PATH, file)).toBe(
      `failed to parse ${PATH}: yaml: line ${line}: mapping values are not allowed in this context\n`,
    );
  });

  it('a key that dedents to no level: did not find expected key, on the line before its block', () => {
    const file = under(COMPOSE_YAML, 'api', '   logging:\n');
    // Indentation 3 is no level: the block that cannot go on is the services' mapping (indent 2),
    // which starts at `web:` on line 2; go-yaml names its 0-based line.
    expect(composeFileError(PATH, file)).toBe(
      `failed to parse ${PATH}: yaml: line 1: did not find expected key\n`,
    );
  });

  it("a key without its colon: could not find expected ':'", () => {
    const file = under(COMPOSE_YAML, 'api', '    logging\n');
    const line = file.split('\n').indexOf('    logging') + 1;
    expect(composeFileError(PATH, file)).toBe(
      `failed to parse ${PATH}: yaml: line ${line}: could not find expected ':'\n`,
    );
  });

  it('a tab in the indentation: found character that cannot start any token', () => {
    const file = under(COMPOSE_YAML, 'api', '\tlogging:\n');
    const line = file.split('\n').indexOf('\tlogging:') + 1;
    expect(composeFileError(PATH, file)).toBe(
      `failed to parse ${PATH}: yaml: line ${line}: found character that cannot start any token\n`,
    );
  });

  it('the same key twice in a service: the unmarshal error names both lines', () => {
    const file = under(under(COMPOSE_YAML, 'api', LOGGING), 'api', LOGGING);
    const lines = file.split('\n');
    const first = lines.indexOf('    logging:') + 1;
    const second = lines.indexOf('    logging:', first) + 1;
    expect(composeFileError(PATH, file)).toBe(
      `failed to parse ${PATH}: yaml: unmarshal errors:\n  line ${second}: mapping key "logging" already defined at line ${first}\n`,
    );
  });

  it('every Compose command fails with it, exit 1, before doing anything', () => {
    const m = composeMachine();
    const broken = withFile(m, under(COMPOSE_YAML, 'api', '     logging:\n'));
    for (const line of [
      'docker compose up -d',
      'docker compose config',
      'docker compose ps',
      'docker compose restart api',
    ]) {
      const r = plain(broken, line);
      expect(r.exitCode, line).toBe(1);
      expect(r.stdout).toBe('');
      expect(r.stderr).toMatch(/^failed to parse \/srv\/lumen\/compose\.yaml: yaml: line \d+: /);
      expect(r.machine.world.containers.map((c) => c.id)).toEqual(
        broken.world.containers.map((c) => c.id),
      );
    }
  });

  it('the fixtures parse and validate', () => {
    expect(composeFileError(PATH, COMPOSE_YAML)).toBeUndefined();
    expect(composeFileError(PATH, STAGING_YAML)).toBeUndefined();
  });

  it('YAML it does not model answers the honest message, not a guess', () => {
    expect(composeFileError(PATH, 'x-base: &base\n  image: a\n')).toMatch(/^simulador: /);
  });
});

describe('schema errors (compose-go): the most specific one, exit 1', () => {
  it('logging at the top level: additional properties not allowed at the root', () => {
    expect(composeFileError(PATH, `${COMPOSE_YAML}logging:\n  driver: json-file\n`)).toBe(
      `validating ${PATH}: additional properties 'logging' not allowed\n`,
    );
  });

  it('logging inside environment: an environment value must be a scalar', () => {
    const file = COMPOSE_YAML.replace(
      '      PAYMENT_API_KEY: ${PAYMENT_API_KEY}\n',
      `      PAYMENT_API_KEY: \${PAYMENT_API_KEY}\n  ${LOGGING.replace(/\n {4}/g, '\n      ')}`,
    );
    expect(composeFileError(PATH, file)).toBe(
      `validating ${PATH}: services.api.environment.logging must be a boolean, null, number or string\n`,
    );
  });

  it('mem_limit inside environment is just a variable: no error', () => {
    const file = STAGING_YAML.replace(
      '      MYSQL_DATABASE: lumen\n',
      '      MYSQL_DATABASE: lumen\n      mem_limit: 1g\n',
    );
    expect(composeFileError(PATH, file)).toBeUndefined();
  });

  it('mem_limit under deploy: additional properties not allowed under deploy', () => {
    const file = under(STAGING_YAML, 'db', '    deploy:\n      mem_limit: 1g\n');
    expect(composeFileError(PATH, file)).toBe(
      `validating ${PATH}: services.db.deploy additional properties 'mem_limit' not allowed\n`,
    );
  });

  it('deploy.resources.limits.memory must be a string: an unquoted number is refused', () => {
    const deploy = (v: string) =>
      under(
        STAGING_YAML,
        'db',
        `    deploy:\n      resources:\n        limits:\n          memory: ${v}\n`,
      );
    expect(composeFileError(PATH, deploy('1073741824'))).toBe(
      `validating ${PATH}: services.db.deploy.resources.limits.memory must be a string\n`,
    );
    expect(composeFileError(PATH, deploy('1g'))).toBeUndefined();
    expect(composeFileError(PATH, deploy("'1g'"))).toBeUndefined();
  });

  it('logging options take numbers or strings, quoted or not', () => {
    const file = under(
      COMPOSE_YAML,
      'api',
      '    logging:\n      options:\n        max-size: 10m\n        max-file: 3\n',
    );
    expect(composeFileError(PATH, file)).toBeUndefined();
  });

  it('a misspelled service key is refused too', () => {
    const file = under(COMPOSE_YAML, 'api', '    mem-limit: 1g\n');
    expect(composeFileError(PATH, file)).toBe(
      `validating ${PATH}: services.api additional properties 'mem-limit' not allowed\n`,
    );
  });

  it('docker compose up prints it on stderr and changes nothing', () => {
    const m = composeMachine();
    const r = plain(
      withFile(m, `${COMPOSE_YAML}logging:\n  driver: json-file\n`),
      'docker compose up -d',
    );
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toBe(`validating ${PATH}: additional properties 'logging' not allowed\n`);
  });
});

describe('memory limits from the file', () => {
  it('mem_limit takes go-units sizes: 1g, 1G, 1gb, 1GiB, 1024m and bytes are all 1 GiB', () => {
    for (const v of ['1g', '1G', '1gb', '1GiB', '1024m', '1073741824', '1 g'])
      expect(ramInBytes(v), v).toBe(1073741824);
    expect(ramInBytes('1 gigabyte')).toBeUndefined();
  });

  it('a mem_limit change makes the service diverge: up recreates it with the limit', () => {
    for (const v of ['1g', '1GiB', '1073741824']) {
      const m = stagingMachine();
      const r = plain(
        withFile(m, under(STAGING_YAML, 'db', `    mem_limit: ${v}\n`)),
        'docker compose up -d',
      );
      expect(r.exitCode, v).toBe(0);
      expect(r.stderr).toContain(' Container lumen-db Recreate');
      expect(byName(r.machine, 'lumen-db')?.config.memoryLimit).toBe(1073741824);
    }
  });

  it('deploy.resources.limits.memory is applied on a plain up, like mem_limit', () => {
    const m = stagingMachine();
    const file = under(
      STAGING_YAML,
      'db',
      `    deploy:\n      resources:\n        limits:\n          memory: 1g\n`,
    );
    const r = plain(withFile(m, file), 'docker compose up -d');
    expect(r.exitCode).toBe(0);
    expect(byName(r.machine, 'lumen-db')?.config.memoryLimit).toBe(1073741824);
    expect(plain(r.machine, 'docker compose config').stdout).toContain('memory: "1073741824"');
  });

  it('mem_limit inside environment gives a variable and no limit', () => {
    const m = stagingMachine();
    const file = STAGING_YAML.replace(
      '      MYSQL_DATABASE: lumen\n',
      '      MYSQL_DATABASE: lumen\n      mem_limit: 1g\n',
    );
    const r = plain(withFile(m, file), 'docker compose up -d');
    const db = byName(r.machine, 'lumen-db');
    expect(db?.config.env).toContain('mem_limit=1g');
    expect(db?.config.memoryLimit).toBe(0);
  });

  it('a size Compose would refuse stops the up honestly, without a fake limit', () => {
    const m = stagingMachine();
    const r = plain(
      withFile(m, under(STAGING_YAML, 'db', '    mem_limit: 1 gigabyte\n')),
      'docker compose up -d',
    );
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toMatch(/^simulador: /);
    expect(byName(r.machine, 'lumen-db')?.id).toBe(byName(m, 'lumen-db')?.id);
  });
});

describe('logging per service', () => {
  it('the log configuration is applied when the container is recreated (numbers become strings)', () => {
    const m = composeMachine();
    const file = under(
      COMPOSE_YAML,
      'api',
      '    logging:\n      options:\n        max-size: 10m\n        max-file: 3\n',
    );
    const r = plain(withFile(m, file), 'docker compose up -d api');
    expect(r.exitCode).toBe(0);
    expect(
      plain(r.machine, "docker inspect -f '{{json .HostConfig.LogConfig}}' lumen-api").stdout,
    ).toBe('{"Type":"json-file","Config":{"max-file":"3","max-size":"10m"}}\n');
  });

  it('restart keeps the log configuration the container was created with', () => {
    const m = composeMachine();
    const r = plain(withFile(m, under(COMPOSE_YAML, 'api', LOGGING)), 'docker restart lumen-api');
    expect(byName(r.machine, 'lumen-api')?.config.logConfig).toBeUndefined();
  });

  it('an unknown log option: the daemon refuses the create and the old container keeps running', () => {
    const m = composeMachine();
    const bad = LOGGING.replace("max-size: '10m'", "max_size: '10m'");
    const r = plain(withFile(m, under(COMPOSE_YAML, 'api', bad)), 'docker compose up -d api');
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toContain(' Container lumen-api Recreate \n');
    expect(r.stderr).not.toContain('Recreated');
    expect(
      r.stderr.endsWith(
        "Error response from daemon: unknown log opt 'max_size' for json-file log driver\n",
      ),
    ).toBe(true);
    const api = byName(r.machine, 'lumen-api');
    expect(api?.id).toBe(byName(m, 'lumen-api')?.id);
    expect(api?.state.status).toBe('running');
  });

  it('a log driver the simulator does not run answers honestly before touching anything', () => {
    const m = composeMachine();
    const file = under(COMPOSE_YAML, 'api', '    logging:\n      driver: syslog\n');
    const r = plain(withFile(m, file), 'docker compose up -d api');
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toMatch(/^simulador: el driver de logs syslog/);
  });
});

describe('a named up recreates diverged dependencies (M9.4, D242)', () => {
  /** db, redis, api and web get a limit; the worker's line does not change. */
  const limits = (m: Machine) =>
    withFile(
      m,
      ['db', 'redis', 'api', 'web'].reduce(
        (f, s) => under(f, s, '    mem_limit: 256m\n'),
        COMPOSE_YAML,
      ),
    );

  it('without --no-deps, the dependencies whose configuration changed are recreated first', () => {
    const r = plain(limits(composeMachine()), 'docker compose up -d web api worker');
    expect(r.exitCode).toBe(0);
    const lines = r.stderr.split('\n');
    for (const name of ['lumen-db', 'lumen-redis', 'lumen-api', 'lumen-web'])
      expect(lines).toContain(` Container ${name} Recreated `);
    expect(lines.indexOf(' Container lumen-db Recreated ')).toBeLessThan(
      lines.indexOf(' Container lumen-api Recreate '),
    );
    expect(byName(r.machine, 'lumen-db')?.config.memoryLimit).toBe(256 * 1024 ** 2);
  });

  it('a short depends_on never restarts a dependent: the worker stays Running', () => {
    const m = limits(composeMachine());
    const worker = byName(m, 'lumen-worker');
    const r = plain(m, 'docker compose up -d web api worker');
    expect(r.stderr.split('\n')).toContain(' Container lumen-worker Running ');
    const after = byName(r.machine, 'lumen-worker');
    expect(after?.id).toBe(worker?.id);
    expect(after?.state.startedAt).toBe(worker?.state.startedAt);
  });

  it('--no-deps leaves the dependencies alone', () => {
    const m = limits(composeMachine());
    const r = plain(m, 'docker compose up -d --no-deps web api worker');
    expect(r.stderr).not.toContain('lumen-db');
    expect(r.stderr).not.toContain('lumen-redis');
    expect(byName(r.machine, 'lumen-db')?.id).toBe(byName(m, 'lumen-db')?.id);
  });

  it('a recreated MySQL comes back on the same volume with its data, ready after the up', () => {
    const m = stagingMachine();
    const before = plain(
      m,
      'docker exec lumen-db mysql -uroot -pdemo-root-staging -e "SELECT COUNT(*) FROM lumen.products"',
    );
    const r = plain(
      withFile(m, under(STAGING_YAML, 'db', '    mem_limit: 1g\n')),
      'docker compose up -d',
    );
    const db = byName(r.machine, 'lumen-db');
    expect(db?.id).not.toBe(byName(m, 'lumen-db')?.id);
    expect(db?.config.mounts.find((x) => x.destination === '/var/lib/mysql')?.name).toBe(
      'lumen_dbdata',
    );
    expect(plain(r.machine, 'docker logs lumen-db').stdout).not.toContain(
      'Initializing database files',
    );
    const later = advance(r.machine, 15_000).machine;
    const after = plain(
      later,
      'docker exec lumen-db mysql -uroot -pdemo-root-staging -e "SELECT COUNT(*) FROM lumen.products"',
    );
    expect(after.stdout).toBe(before.stdout);
  });
});
