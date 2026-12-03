/**
 * Golden outputs of every B2 command over the test world (fixture.ts). The snapshots in
 * __snapshots__/ are the goldens: each one was checked against the real Docker CLI format
 * (Engine 27 / Compose 2.29) before being accepted. A change in them is a change in behavior.
 */
import { describe, expect, it } from 'vitest';
import { testMachine } from './fixture';
import { advance, interrupt, isStreaming, poll, prompt, run, type Machine } from './machine';

interface Shot {
  stdout: string;
  stderr: string;
  exit: number;
}

function sh(machine: Machine, line: string): Shot & { machine: Machine } {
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

/** Runs one line on a fresh machine and returns only what the terminal shows. */
const shot = (line: string): Shot => {
  const { stdout, stderr, exit } = sh(testMachine(), line);
  return { stdout, stderr, exit };
};

const GOLDENS: string[] = [
  // ps
  'docker ps',
  'docker ps -a',
  'docker ps -q',
  'docker ps -aq',
  'docker ps --no-trunc',
  "docker ps --format '{{.Names}}\\t{{.Status}}'",
  "docker ps --format '{{json .}}' -f name=demo-app",
  'docker ps -a --filter status=exited',
  'docker ps -a --filter exited=0',
  'docker ps --filter health=healthy',
  'docker ps -a --filter ancestor=demo-app:v2',
  'docker ps --filter label=com.docker.compose.service=cache',
  'docker container ls',
  // images
  'docker images',
  'docker images demo-app',
  'docker images -q',
  'docker image ls --format "{{.Repository}}:{{.Tag}}"',
  'docker images --filter reference=cache',
  // inspect
  'docker inspect demo-app',
  'docker inspect demo-cache',
  "docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' demo-job",
  "docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' demo-app",
  "docker inspect -f '{{.State.Health.Status}}' demo-app",
  "docker inspect -f '{{json .Config.Labels}}' demo-app",
  "docker inspect -f '{{.Config.Labels}}' demo-app",
  "docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' demo-app",
  "docker inspect -f '{{.NetworkSettings.Networks.demo_default.IPAddress}}' demo-app",
  'docker inspect -f \'{{index .Config.Labels "com.docker.compose.service"}}\' demo-app',
  "docker inspect -f '{{.Config.Image}}' demo-app demo-job",
  'docker inspect demo-app:v2',
  'docker image inspect -f "{{.Id}}" demo-app',
  'docker network inspect demo_default',
  'docker inspect nope',
  "docker inspect -f '{{.Nope}}' demo-app",
  // logs
  'docker logs demo-app',
  'docker logs --tail 1 demo-app',
  'docker logs -n 2 -t demo-app',
  'docker logs --since 2025-03-10T11:59:00Z demo-app',
  'docker logs demo-job',
  'docker logs nope',
  'docker logs demo-app 2>/dev/null',
  // exec
  'docker exec demo-app printenv CACHE_HOST',
  'docker exec demo-app printenv | grep CACHE',
  'docker exec demo-app ls /app',
  'docker exec demo-app curl -s localhost:8080/health',
  'docker exec demo-app curl -s localhost:8080/nope',
  'docker exec demo-app curl -sf localhost:8080/nope',
  'docker exec demo-app curl -s cache:9999',
  'docker exec demo-app curl -s nowhere:80',
  'docker exec demo-app bash',
  'docker exec demo-job ls',
  'docker exec -it demo-app sh',
  // compose
  'docker compose ps',
  // dispatcher and flags
  'docker --version',
  'docker ps --bogus',
  'docker frobnicate',
  'docker run demo-app:v2',
  'docker compose up -d',
];

describe('golden outputs', () => {
  it.each(GOLDENS)('%s', (line) => {
    expect(shot(line)).toMatchSnapshot();
  });

  it('compose ps from the project directory', () => {
    const inProject = sh(testMachine(), 'cd /srv/demo').machine;
    const { stdout, stderr, exit } = sh(inProject, 'docker compose ps');
    expect({ stdout, stderr, exit }).toMatchSnapshot();
    expect(sh(inProject, 'docker compose ps --services').stdout).toBe('app\ncache\n');
    expect(sh(inProject, 'docker compose ps -a -q').stdout.trim().split('\n')).toHaveLength(3);
  });
});

describe('behavior details', () => {
  it('ps hides stopped containers and -a shows the exit code', () => {
    expect(shot('docker ps').stdout).not.toContain('demo-job');
    expect(shot('docker ps -a').stdout).toContain('Exited (0) 18 hours ago');
  });

  it('a long command is cut at 20 characters with an ellipsis and quoted', () => {
    expect(shot('docker ps -a').stdout).toContain('"node migrate.js --a…"');
  });

  it('published ports show IPv4 and IPv6, unpublished ones only the container port', () => {
    const out = shot('docker ps').stdout;
    expect(out).toContain('0.0.0.0:8080->8080/tcp, [::]:8080->8080/tcp');
    expect(out).toContain('6379/tcp');
  });

  it('stderr log lines go to stderr', () => {
    const { stdout, stderr } = shot('docker logs demo-app');
    expect(stderr).toBe('warn: slow query\n');
    expect(stdout).not.toContain('slow query');
  });

  it('every command emits command.executed', () => {
    const result = run(testMachine(), 'docker ps -a');
    expect(result.events[0]).toEqual({
      type: 'command.executed',
      raw: 'docker ps -a',
      argv: ['docker', 'ps', '-a'],
      exitCode: 0,
      cwd: '/home/dev',
    });
  });

  it('commands only read: the world does not change', () => {
    const machine = testMachine();
    for (const line of GOLDENS) {
      const next = run(machine, line).machine;
      expect(next.world.containers.map((c) => c.state)).toEqual(
        machine.world.containers.map((c) => c.state),
      );
    }
  });
});

describe('exec -it sessions', () => {
  it('opens a shell with the image prompt and closes it with exit', () => {
    let m = sh(testMachine(), 'docker exec -it demo-app sh').machine;
    expect(prompt(m)).toBe('/app $ ');
    const ls = sh(m, 'ls');
    expect(ls.stdout).toContain('server.js');
    m = sh(ls.machine, 'cd /tmp').machine;
    expect(prompt(m)).toBe('/tmp $ ');
    expect(sh(m, 'printenv CACHE_HOST').stdout).toBe('cache\n');
    m = sh(m, 'exit').machine;
    expect(m.sessions).toHaveLength(0);
    expect(prompt(m)).toBe('dev@srv-01:~$ ');
  });

  it('dash shows # as root and $ as any other user', () => {
    expect(prompt(sh(testMachine(), 'docker exec -it demo-cache sh').machine)).toBe('# ');
    expect(prompt(sh(testMachine(), 'docker exec -it -u 999 demo-cache sh').machine)).toBe('$ ');
  });

  it('inside a pipe, -it does not open a session and says so', () => {
    const result = sh(testMachine(), 'docker exec -it demo-app sh | grep x');
    expect(result.machine.sessions).toHaveLength(0);
    expect(result.stderr).toMatch(/^simulador: .*dentro de un pipe/);
  });

  it('inside the container, docker does not exist', () => {
    const m = sh(testMachine(), 'docker exec -it demo-app sh').machine;
    const out = sh(m, 'docker ps');
    expect(out.exit).toBe(127);
  });

  it('without -t, an interactive shell is refused honestly', () => {
    expect(shot('docker exec -i demo-app sh').exit).not.toBe(0);
  });
});

describe('logs -f', () => {
  it('holds the terminal, prints new lines as time passes and stops with Ctrl+C', () => {
    const started = sh(testMachine(), 'docker logs -f --tail 0 demo-app');
    expect(started.stdout).toBe('');
    expect(isStreaming(started.machine)).toBe(true);

    const later = advance(started.machine, 3 * 60_000);
    expect(later.output.map((c) => c.text).join('')).toBe('tick\ntick\ntick\n');
    expect(poll(later.machine).output).toEqual([]);

    const stopped = interrupt(later.machine);
    expect(isStreaming(stopped)).toBe(false);
    expect(advance(stopped, 60_000).output).toEqual([]);
  });

  it('inside a pipe, -f does not stream', () => {
    const result = sh(testMachine(), 'docker logs -f demo-app | grep GET');
    expect(isStreaming(result.machine)).toBe(false);
  });

  it('a request made with exec curl shows up in the logs', () => {
    const after = sh(testMachine(), 'docker exec demo-app curl -s localhost:8080/missing').machine;
    expect(sh(after, 'docker logs --tail 1 demo-app').stdout).toBe('GET /missing 404\n');
  });
});
