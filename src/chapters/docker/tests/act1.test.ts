/**
 * Act 1 ("Reconnaissance") in the terminal: every expected and alternative path of M1.1–M1.7
 * and the challenge, run over the real Act 1 world. Source: chapters/docker/script.md §2.
 * The mission engine (B3) validates the answers; here we check that the terminal gives the
 * user what they need to answer them, with the outputs a real server would show.
 */
import { describe, expect, it } from 'vitest';
import { createFS, createShell } from '../../../simulators/shell';
import {
  advance,
  createMachine,
  interrupt,
  isStreaming,
  prompt,
  run,
  type Machine,
} from '../../../simulators/docker';
import { lumenBehaviors } from '../apps/lumen';
import { ACT1_START, act1World } from '../world/act1';
import { reach, sh as sh2 } from './harness';
import { baseDirs, baseFiles, baseMeta } from '../world/files';

function start(): Machine {
  const host = createShell({
    user: 'dev',
    host: 'prod-01',
    home: '/home/dev',
    fs: createFS(baseFiles, baseDirs, baseMeta),
  });
  return createMachine(host, act1World(), lumenBehaviors);
}

interface Step {
  stdout: string;
  stderr: string;
  exit: number;
  machine: Machine;
}

function sh(machine: Machine, line: string): Step {
  const result = run(machine, line);
  const text = (stream: string) =>
    result.output
      .filter((c) => c.stream === stream)
      .map((c) => c.text)
      .join('');
  return {
    stdout: text('stdout'),
    stderr: text('stderr'),
    exit: result.exitCode,
    machine: result.machine,
  };
}

/** Runs the lines in order; returns the last step. */
function path(lines: string[], from = start()): Step {
  let step: Step = { stdout: '', stderr: '', exit: 0, machine: from };
  for (const line of lines) step = sh(step.machine, line);
  return step;
}

const RUNNING = ['lumen-web', 'lumen-api', 'lumen-worker', 'lumen-redis', 'lumen-db'];

describe('Act 1 world', () => {
  it('starts on Monday at 09:40 UTC', () => {
    expect(new Date(ACT1_START).toISOString()).toBe('2025-12-08T09:40:00.000Z');
    expect(new Date(ACT1_START).getUTCDay()).toBe(1);
  });

  it('the user logs in to prod-01 as dev, in ~', () => {
    expect(prompt(start())).toBe('dev@prod-01:~$ ');
  });
});

describe('M1.1 — ¿Qué hay corriendo?', () => {
  it('docker ps lists the 5 running services with state and ports (golden)', () => {
    const step = path(['docker ps']);
    expect(step.exit).toBe(0);
    expect(step.stdout).toMatchSnapshot();
    const names = step.stdout
      .trim()
      .split('\n')
      .slice(1)
      .map((l) => l.split(/\s+/).at(-1));
    expect(names.sort()).toEqual([...RUNNING].sort());
    expect(step.stdout).toContain('0.0.0.0:80->80/tcp, [::]:80->80/tcp');
    expect(step.stdout).not.toContain('lumen-migrations');
  });

  it('alternative: docker compose ps from /srv/lumen also lists the 5', () => {
    const step = path(['cd /srv/lumen', 'docker compose ps']);
    expect(step.exit).toBe(0);
    expect(step.stdout.trim().split('\n')).toHaveLength(1 + RUNNING.length);
  });

  it('alternative: docker container ls and docker ps -q count the same', () => {
    expect(path(['docker container ls']).stdout).toBe(path(['docker ps']).stdout);
    expect(path(['docker ps -q']).stdout.trim().split('\n')).toHaveLength(5);
  });

  it('a typo gets the real Docker error, not a made-up one', () => {
    const step = path(['docker sp']);
    expect(step.exit).toBe(1);
    expect(step.stderr).toContain("docker: 'sp' is not a docker command.");
  });
});

describe('M1.2 — ¿Hay algo que no esté corriendo?', () => {
  it('docker ps -a shows lumen-migrations Exited (0) (golden)', () => {
    const step = path(['docker ps -a']);
    expect(step.stdout).toMatchSnapshot();
    expect(step.stdout).toMatch(/lumen-migrations/);
    expect(step.stdout).toMatch(/Exited \(0\) 2 days ago/);
  });

  it('alternatives: filter by status, and the exit code from inspect', () => {
    expect(path(['docker ps -a --filter status=exited']).stdout).toContain('lumen-migrations');
    expect(path(["docker inspect -f '{{.State.ExitCode}}' lumen-migrations"]).stdout).toBe('0\n');
  });

  it('its logs say it finished on purpose: nothing pending', () => {
    expect(path(['docker logs lumen-migrations']).stdout).toMatch(/No pending migrations/);
  });
});

describe('M1.3 — ¿De qué está hecho cada uno?', () => {
  it('docker images shows three lumen-api tags, two with the same ID (golden)', () => {
    const step = path(['docker images']);
    expect(step.stdout).toMatchSnapshot();
    const api = step.stdout.split('\n').filter((l) => l.startsWith('lumen-api'));
    // Engine 29's view: `repo:tag`, then the ID; sorted by name.
    expect(api.map((l) => l.split(/\s+/)[0])).toEqual([
      'lumen-api:4f2a91c',
      'lumen-api:9c1d2e0',
      'lumen-api:latest',
    ]);
    const ids = api.map((l) => l.split(/\s+/)[1]);
    expect(ids[0]).toBe(ids[2]);
    expect(ids[1]).not.toBe(ids[0]);
  });

  it('what runs is 4f2a91c: in ps and in inspect', () => {
    const ps = path(['docker ps'])
      .stdout.split('\n')
      .find((l) => l.endsWith('lumen-api'));
    expect(ps).toContain('lumen-api:4f2a91c');
    expect(path(["docker inspect -f '{{.Config.Image}}' lumen-api"]).stdout).toBe(
      'lumen-api:4f2a91c\n',
    );
  });

  it('api, worker and migrations come from the same image', () => {
    const ids = path([
      "docker inspect -f '{{.Image}}' lumen-api lumen-worker lumen-migrations",
    ]).stdout;
    expect(new Set(ids.trim().split('\n')).size).toBe(1);
    expect(
      path(['docker ps -a --filter ancestor=lumen-api:4f2a91c -q']).stdout.trim().split('\n'),
    ).toHaveLength(3);
  });
});

describe('M1.4 — La ficha técnica', () => {
  it('docker inspect lumen-api prints the full JSON', () => {
    const step = path(['docker inspect lumen-api']);
    expect(step.exit).toBe(0);
    const [info] = JSON.parse(step.stdout) as [Record<string, unknown>];
    expect(info).toMatchObject({
      Name: '/lumen-api',
      State: { Status: 'running', Health: { Status: 'healthy' } },
      HostConfig: { RestartPolicy: { Name: 'unless-stopped' } },
    });
  });

  it('expected path with -f: restart policy and health', () => {
    expect(path(["docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-api"]).stdout).toBe(
      'unless-stopped\n',
    );
    expect(path(["docker inspect -f '{{.State.Health.Status}}' lumen-api"]).stdout).toBe(
      'healthy\n',
    );
  });

  it('alternatives: both in one template, with --format and through docker container inspect', () => {
    expect(
      path([
        "docker inspect --format '{{.HostConfig.RestartPolicy.Name}} {{.State.Health.Status}}' lumen-api",
      ]).stdout,
    ).toBe('unless-stopped healthy\n');
    expect(path(["docker container inspect -f '{{.State.Health.Status}}' lumen-api"]).stdout).toBe(
      'healthy\n',
    );
    expect(path(['docker ps --filter name=lumen-api']).stdout).toContain('(healthy)');
  });

  it('a container without a healthcheck has a nil Health: Go prints <nil>', () => {
    // The template runs on the typed struct, where Health is a nil pointer (the JSON omits it).
    const step = path(["docker inspect -f '{{.State.Health}}' lumen-redis"]);
    expect(step.stdout).toBe('<nil>\n');
    expect(path(['docker inspect lumen-redis']).stdout).not.toContain('"Health"');
  });
});

describe('M1.5 — Escuchá a la app', () => {
  it('docker logs lumen-api --tail 20 shows the last 20 lines (golden)', () => {
    const step = path(['docker logs lumen-api --tail 20']);
    expect(step.exit).toBe(0);
    const lines = (step.stdout + step.stderr).trim().split('\n');
    expect(lines).toHaveLength(20);
    // ESC shown as \e so the golden is readable: the colors are Nest's ConsoleLogger ones.
    expect(step.stdout.replaceAll('\x1b', '\\e')).toMatchSnapshot();
  });

  it("Nest's lines carry its ANSI colors; nginx's do not", () => {
    const api = path(['docker logs --tail 1 lumen-api']).stdout;
    // ESC written as \e so the pattern has no control characters.
    expect(api.replaceAll('\x1b', '\\e')).toMatch(
      /^\\e\[32m\[Nest\] 1 {2}- \\e\[39m\d\d\/\d\d\/2025, .* \\e\[32m {4}LOG\\e\[39m \\e\[33m\[HTTP\] \\e\[39m\\e\[32m.*\\e\[39m\n$/,
    );
    expect(path(['docker logs --tail 1 lumen-web']).stdout).not.toContain('\x1b');
    // grep still finds the text, as on a real server.
    expect(path(['docker logs lumen-api | grep CheckoutService']).stdout).toMatch(/Order \d+ paid/);
  });

  it('logs -f holds the terminal, shows new requests and ends with Ctrl+C', () => {
    let m = path(['docker logs -f --tail 0 lumen-web']).machine;
    expect(isStreaming(m)).toBe(true);
    // Half an hour of traffic on a Monday morning brings visits to the store.
    const later = advance(m, 30 * 60_000);
    expect(later.output.map((c) => c.text).join('')).toMatch(/"GET \/[^"]* HTTP\/1\.1" 200/);
    m = interrupt(later.machine);
    expect(isStreaming(m)).toBe(false);
    expect(prompt(m)).toBe('dev@prod-01:~$ ');
  });

  it('until B4, a curl from inside a container produces the log line', () => {
    const m = path(['docker exec lumen-web curl -s localhost/api/products']).machine;
    const tail = path(['docker logs --tail 1 lumen-api'], m).stdout;
    expect(tail).toMatch(/\/products/);
  });

  it('alternatives: --since and -t', () => {
    expect(path(['docker logs --since 10m lumen-api']).exit).toBe(0);
    expect(path(['docker logs -t --tail 1 lumen-worker']).stdout).toMatch(
      /^2025-12-08T\d\d:\d\d:\d\d\.\d{9}Z /,
    );
  });
});

describe('M1.6 — Adentro del contenedor', () => {
  it('expected path: docker exec lumen-api printenv → DB_HOST=db', () => {
    const step = path(['docker exec lumen-api printenv']);
    expect(step.exit).toBe(0);
    expect(step.stdout).toMatch(/^DB_HOST=db$/m);
    expect(step.stdout).toMatch(/^REDIS_HOST=redis$/m);
  });

  it('alternatives: printenv DB_HOST, and printenv | grep DB on the host', () => {
    expect(path(['docker exec lumen-api printenv DB_HOST']).stdout).toBe('db\n');
    expect(path(['docker exec lumen-api printenv | grep DB']).stdout).toMatch(/DB_HOST=db/);
    expect(path(['docker exec lumen-api env']).stdout).toMatch(/DB_HOST=db/);
  });

  it('alternative: exec -it sh, then printenv | grep DB inside, then exit', () => {
    let step = path(['docker exec -it lumen-api sh']);
    expect(prompt(step.machine)).toBe('/app $ ');
    step = sh(step.machine, 'printenv | grep DB');
    expect(step.stdout).toMatch(/DB_HOST=db/);
    step = sh(step.machine, 'ls');
    expect(step.stdout).toMatch(/package\.json/);
    step = sh(step.machine, 'exit');
    expect(prompt(step.machine)).toBe('dev@prod-01:~$ ');
  });

  it('as root the BusyBox prompt ends with #', () => {
    expect(prompt(path(['docker exec -it -u 0 lumen-api sh']).machine)).toBe('/app # ');
  });

  it('bonus: curl localhost:3000/health inside the API answers', () => {
    const step = path(['docker exec lumen-api curl -s localhost:3000/health']);
    expect(step.exit).toBe(0);
    expect(step.stdout).toMatch(/ok/);
  });

  it('localhost inside lumen-web is nginx, not the API: port 3000 refuses', () => {
    const step = path(['docker exec lumen-web curl -s localhost:3000/health']);
    expect(step.exit).toBe(7);
  });

  it('the API reaches db by its service name', () => {
    expect(path(['docker exec lumen-api curl -s api:3000/health']).exit).toBe(0);
  });

  it('exec without -it on sh returns immediately with no output', () => {
    const step = path(['docker exec lumen-api sh']);
    expect(step).toMatchObject({ stdout: '', exit: 0 });
    expect(step.machine.sessions).toHaveLength(0);
  });

  it('bash is not in an Alpine image', () => {
    const step = path(['docker exec -it lumen-api bash']);
    expect(step.exit).toBe(127);
    expect(step.stderr).toMatch(/executable file not found in \$PATH/);
  });
});

describe('M1.7 — ¿Quién levantó todo esto?', () => {
  it('the labels give the project and its directory', () => {
    const step = path(["docker inspect -f '{{json .Config.Labels}}' lumen-api"]);
    const labels = JSON.parse(step.stdout) as Record<string, string>;
    expect(labels['com.docker.compose.project']).toBe('lumen');
    expect(labels['com.docker.compose.project.working_dir']).toBe('/srv/lumen');
    expect(labels['com.docker.compose.service']).toBe('api');
  });

  it('alternative: index on one label', () => {
    expect(
      path([
        'docker inspect -f \'{{index .Config.Labels "com.docker.compose.project.working_dir"}}\' lumen-api',
      ]).stdout,
    ).toBe('/srv/lumen\n');
  });

  it('expected path: cd /srv/lumen, cat compose.yaml, docker compose ps (golden)', () => {
    const cat = path(['cd /srv/lumen', 'cat compose.yaml']);
    expect(cat.stdout).toMatch(/^services:/);
    expect(cat.stdout).toMatch(/container_name: lumen-api/);
    const ps = sh(cat.machine, 'docker compose ps');
    expect(ps.exit).toBe(0);
    expect(ps.stdout).toMatchSnapshot();
  });

  it('compose ps -a also shows the migrations job', () => {
    expect(path(['cd /srv/lumen', 'docker compose ps -a']).stdout).toMatch(
      /lumen-migrations .*Exited \(0\)/,
    );
  });

  it('outside the project, compose does not find it, like the real one', () => {
    const step = path(['docker compose ps']);
    expect(step.exit).toBe(1);
    expect(step.stderr).toBe('no configuration file provided: not found\n');
  });

  it('from anywhere: -p lumen or -f with the path', () => {
    expect(path(['docker compose -p lumen ps']).exit).toBe(0);
    expect(path(['docker compose -f /srv/lumen/compose.yaml ps']).exit).toBe(0);
  });
});

describe('Act 1 challenge — El reporte para Lucía', () => {
  it('1. the worker runs 4f2a91c and its restart policy', () => {
    expect(path(["docker inspect -f '{{.Config.Image}}' lumen-worker"]).stdout).toBe(
      'lumen-api:4f2a91c\n',
    );
    expect(
      path(["docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-worker"]).stdout,
    ).toMatch(/^\S+\n$/);
  });

  it('2. only lumen-web is published to the host, on port 80', () => {
    const published = path(['docker ps --format "{{.Names}} {{.Ports}}"'])
      .stdout.trim()
      .split('\n')
      .filter((l) => l.includes('->'));
    expect(published).toEqual(['lumen-web 0.0.0.0:80->80/tcp, [::]:80->80/tcp']);
  });

  it('3. 9c1d2e0 is downloaded but nothing uses it', () => {
    expect(path(['docker images lumen-api']).stdout).toContain('9c1d2e0');
    expect(path(['docker ps -a --filter ancestor=lumen-api:9c1d2e0 -q']).stdout).toBe('');
  });
});

describe('Act 1 is read-only', () => {
  it('no mission command changes a container', () => {
    const before = start();
    const lines = [
      'docker ps -a',
      'docker images',
      'docker inspect lumen-api',
      'docker logs lumen-api --tail 20',
      'docker exec lumen-api printenv',
      'cd /srv/lumen',
      'docker compose ps',
    ];
    const after = path(lines, before).machine;
    expect(after.world.containers.map((c) => c.state)).toEqual(
      before.world.containers.map((c) => c.state),
    );
  });

  it("write commands never run: the engine's read-only guard stops the whole line", () => {
    const play = sh2(reach('M1.1'), 'docker ps && docker restart lumen-api');
    expect(play.output).toBe(
      'simulador: en el Acto 1 este comando está deshabilitado: no se ejecutó.\n',
    );
    expect(play.exitCode).toBe(1);
    expect(play.ws.remote.world).toEqual(reach('M1.1').ws.remote.world);
  });
});
