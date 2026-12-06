import { describe, expect, it } from 'vitest';
import { testMachine } from '../docker/fixture';
import { stagingMachine } from '../docker/fixture-mysql';
import { createFS, createShell } from '../shell';
import {
  activeMachine,
  advance,
  complete,
  createWorkstation,
  endOfInput,
  hostOf,
  isStreaming,
  machineOf,
  prompt,
  run,
  type Workstation,
} from './workstation';

const SERVER = {
  hostname: 'srv-01.demo.example',
  users: ['dev'],
  welcome: 'Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-49-generic x86_64)\n\n',
};

function start(): Workstation {
  const fs = createFS(
    {
      '/home/dev/.ssh/config':
        'Host srv-01\n    HostName srv-01.demo.example\n    User dev\n\nHost other\n    HostName other.demo.example\n',
    },
    ['/home/dev/Descargas', '/tmp'],
  );
  const local = createShell({ user: 'dev', host: 'nb', home: '/home/dev', fs });
  return createWorkstation(
    local,
    testMachine(),
    SERVER,
    { time: Date.UTC(2025, 2, 7, 18, 5, 9), from: '10.8.0.14' },
    '10.8.0.23',
  );
}

const text = (r: ReturnType<typeof run>, stream?: 'stdout' | 'stderr') =>
  r.output
    .filter((c) => stream === undefined || c.stream === stream)
    .map((c) => c.text)
    .join('');

function lines(ws: Workstation, ...input: string[]) {
  let result = run(ws, input[0] ?? '');
  for (const line of input.slice(1)) result = run(result.workstation, line);
  return result;
}

describe('the terminal opens on the notebook', () => {
  it('local prompt, and Docker is not here', () => {
    const ws = start();
    expect(prompt(ws)).toBe('dev@nb:~$ ');
    const r = run(ws, 'docker ps');
    expect(r.exitCode).toBe(127);
    expect(text(r, 'stderr')).toBe('bash: docker: command not found\n');
    // On the server, Ubuntu's command-not-found handler prints it without the prefix.
    expect(text(lines(start(), 'ssh srv-01', 'nope'), 'stderr')).toBe('nope: command not found\n');
  });

  it('logout is refused like in a non-login bash; exit closes the terminal', () => {
    expect(text(run(start(), 'logout'), 'stderr')).toBe(
      "bash: logout: not login shell: use `exit'\n",
    );
    expect(run(start(), 'exit').close).toBe(true);
  });
});

describe('ssh', () => {
  it('connects with the alias of ~/.ssh/config: welcome, last login and the server prompt', () => {
    const r = run(start(), 'ssh srv-01');
    expect(r.exitCode).toBe(0);
    expect(text(r)).toBe(
      'Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-49-generic x86_64)\n\n' +
        'Last login: Fri Mar  7 18:05:09 2025 from 10.8.0.14\n',
    );
    expect(prompt(r.workstation)).toBe('dev@srv-01:~$ ');
    expect(r.events).toEqual([
      { type: 'shell.line', place: 'notebook', line: 'ssh srv-01', cwd: '/home/dev', exitCode: 0 },
      { type: 'command.executed', raw: 'ssh srv-01', argv: ['ssh', 'srv-01'], exitCode: 0 },
      { type: 'ssh.connected', host: 'srv-01.demo.example', user: 'dev' },
    ]);
  });

  it('each line says where it ran: notebook, server or container', () => {
    let r = lines(start(), 'ssh srv-01', 'cd /tmp');
    expect(r.events[0]).toMatchObject({ type: 'shell.line', place: 'server', cwd: '/home/dev' });
    r = run(r.workstation, 'docker exec -it demo-app sh');
    expect(r.events[0]).toMatchObject({ place: 'server', cwd: '/tmp' });
    expect(r.events[1]).toMatchObject({ type: 'command.executed', cwd: '/tmp' });
    r = run(r.workstation, 'printenv');
    expect(r.events[0]).toMatchObject({ type: 'shell.line', place: 'container', cwd: '/app' });
    expect(run(start(), '   ').events).toEqual([]);
  });

  it('also with the full name and with user@', () => {
    expect(run(start(), 'ssh srv-01.demo.example').workstation.connected).toBe(true);
    expect(run(start(), 'ssh dev@srv-01').workstation.connected).toBe(true);
    expect(run(start(), 'ssh -l dev srv-01').workstation.connected).toBe(true);
  });

  it('on the server, docker works with the shared world', () => {
    const r = lines(start(), 'ssh srv-01', 'docker ps -q');
    expect(text(r).trim().split('\n')).toHaveLength(2);
  });

  it('errors of the real client, with exit 255', () => {
    const unknown = run(start(), 'ssh prod-99');
    expect(text(unknown, 'stderr')).toBe(
      'ssh: Could not resolve hostname prod-99: Name or service not known\n',
    );
    expect(unknown.exitCode).toBe(255);
    expect(text(run(start(), 'ssh root@srv-01'), 'stderr')).toBe(
      'root@srv-01.demo.example: Permission denied (publickey).\n',
    );
    expect(text(run(start(), 'ssh -p 2222 srv-01'), 'stderr')).toBe(
      'ssh: connect to host srv-01.demo.example port 2222: Connection refused\n',
    );
    // In the config, but not a server of this world.
    expect(run(start(), 'ssh other').exitCode).toBe(255);
  });

  it('exit and logout close the connection and come back to the notebook', () => {
    for (const leave of ['exit', 'logout']) {
      const r = lines(start(), 'ssh srv-01', 'cd /tmp', leave);
      expect(text(r, 'stdout')).toBe('logout\n');
      expect(text(r, 'stderr')).toBe('Connection to srv-01.demo.example closed.\n');
      expect(r.close).toBe(false);
      expect(prompt(r.workstation)).toBe('dev@nb:~$ ');
    }
  });

  it('a new connection starts in home and shows the previous login', () => {
    const r = lines(start(), 'ssh srv-01', 'cd /tmp', 'exit', 'ssh srv-01');
    expect(prompt(r.workstation)).toBe('dev@srv-01:~$ ');
    expect(text(r)).toMatch(/Last login: Mon Mar 10 12:00:00 2025 from 10\.8\.0\.23/);
  });

  it('exec -it inside the server, and exit goes back one level at a time', () => {
    let r = lines(start(), 'ssh srv-01', 'docker exec -it demo-app sh');
    expect(prompt(r.workstation)).toBe('/app $ ');
    r = run(r.workstation, 'exit');
    expect(prompt(r.workstation)).toBe('dev@srv-01:~$ ');
    r = run(r.workstation, 'exit');
    expect(prompt(r.workstation)).toBe('dev@nb:~$ ');
  });

  it('ssh host command runs one command and comes back', () => {
    const r = run(start(), 'ssh srv-01 docker ps -q');
    expect(text(r).trim().split('\n')).toHaveLength(2);
    expect(r.workstation.connected).toBe(false);
    // The server's command reports its events, like one typed after connecting.
    expect(r.events.map((e) => e.type)).toEqual([
      'shell.line',
      'command.executed',
      'command.executed',
    ]);
    expect(r.events[2]).toMatchObject({ raw: 'docker ps -q', exitCode: 0, cwd: '/home/dev' });
    expect(run(start(), 'ssh srv-01 docker logs -f demo-app').exitCode).toBe(2);
  });

  it('logs -f streams only while connected', () => {
    const r = lines(start(), 'ssh srv-01', 'docker logs -f --tail 0 demo-app');
    expect(isStreaming(r.workstation)).toBe(true);
    expect(
      advance(r.workstation, 60_000)
        .output.map((c) => c.text)
        .join(''),
    ).toBe('tick\n');
  });
});

describe('Ctrl+D', () => {
  it('container shell → server → notebook → closes the terminal', () => {
    let ws = lines(start(), 'ssh srv-01', 'docker exec -it demo-app sh').workstation;
    ws = endOfInput(ws).workstation;
    expect(prompt(ws)).toBe('dev@srv-01:~$ ');
    const out = endOfInput(ws);
    expect(out.output.map((c) => c.text).join('')).toBe(
      'logout\nConnection to srv-01.demo.example closed.\n',
    );
    expect(prompt(out.workstation)).toBe('dev@nb:~$ ');
    expect(endOfInput(out.workstation).close).toBe(true);
  });
});

describe('Tab on the notebook', () => {
  it('commands, ssh hosts and local paths', () => {
    expect(complete(start(), 'ss')?.word).toBe('ssh');
    expect(complete(start(), 'ssh sr')?.word).toBe('srv-01');
    expect(complete(start(), 'ssh dev@sr')?.word).toBe('dev@srv-01');
    expect(complete(start(), 'cd Desc')?.word).toBe('Descargas/');
    expect(complete(start(), 'dock')).toBeNull();
  });

  it('once connected, Docker completion', () => {
    const ws = run(start(), 'ssh srv-01').workstation;
    expect(complete(ws, 'docker logs demo-j')?.word).toBe('demo-job');
  });
});

describe('session state', () => {
  it('export lasts for the SSH session: a new ssh starts without it', () => {
    let ws = run(start(), 'ssh srv-01').workstation;
    ws = run(ws, 'export API_TAG=c5a09f3').workstation;
    expect(text(run(ws, 'echo $API_TAG'))).toBe('c5a09f3\n');
    ws = run(ws, 'exit').workstation;
    ws = run(ws, 'ssh srv-01').workstation;
    expect(text(run(ws, 'echo "[$API_TAG]"'))).toBe('[]\n');
  });

  it('git on the notebook: there is no working copy there', () => {
    const r = run(start(), 'git log');
    expect(text(r, 'stderr')).toBe(
      'fatal: not a git repository (or any of the parent directories): .git\n',
    );
    expect(r.exitCode).toBe(128);
  });
});

describe('a second server (staging-01, D129)', () => {
  const STAGING = {
    hostname: 'staging-01.demo.example',
    users: ['dev'],
    welcome: 'Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-49-generic x86_64)\n\n',
  };
  function two(): Workstation {
    const ws = start();
    const fs = createFS(
      {
        '/home/dev/.ssh/config':
          'Host srv-01\n    HostName srv-01.demo.example\n    User dev\n\nHost staging-01\n    HostName staging-01.demo.example\n    User dev\n',
      },
      ['/home/dev/Descargas'],
    );
    return {
      ...ws,
      local: { ...ws.local, fs },
      others: [
        {
          server: STAGING,
          machine: stagingMachine(),
          lastLogin: { time: Date.UTC(2025, 11, 11, 16, 20), from: '10.8.0.23' },
        },
      ],
    };
  }

  it('ssh reaches it with its own daemon, prompt and last login', () => {
    const r = run(two(), 'ssh staging-01');
    expect(text(r)).toMatch(/Last login: Thu Dec 11 16:20:00 2025 from 10\.8\.0\.23\n$/);
    expect(prompt(r.workstation)).toBe('dev@staging-01:~$ ');
    expect(hostOf(r.workstation)).toBe('staging-01.demo.example');
    expect(r.events).toContainEqual({
      type: 'ssh.connected',
      host: 'staging-01.demo.example',
      user: 'dev',
    });
    const ps = run(r.workstation, 'docker ps --format "{{.Names}}"');
    expect(text(ps)).toBe('lumen-db\nlumen-redis\n');
    expect(ps.host).toBe('staging-01.demo.example');
    expect(ps.events[0]).toMatchObject({ type: 'shell.line', host: 'staging-01.demo.example' });
  });

  it('what happens there stays there: the main server is untouched', () => {
    const ws = two();
    const r = lines(ws, 'ssh staging-01', 'docker rm -f lumen-redis', 'exit');
    expect(r.workstation.remote).toBe(ws.remote);
    expect(machineOf(r.workstation, 'staging-01.demo.example')?.world.containers).toHaveLength(1);
    expect(text(r, 'stderr')).toBe('Connection to staging-01.demo.example closed.\n');
  });

  it('the line that answers a [y/N] question says so', () => {
    const r = lines(two(), 'ssh staging-01', 'docker volume prune', 'N');
    expect(r.events[0]).toMatchObject({
      type: 'shell.line',
      line: 'N',
      answering: ['docker', 'volume', 'prune'],
    });
    expect(r.events).toContainEqual(
      expect.objectContaining({ type: 'prompt.answered', confirmed: false }),
    );
    expect(prompt(r.workstation)).toBe('dev@staging-01:~$ ');
  });

  it('one-shot commands run there too', () => {
    const r = run(two(), 'ssh staging-01 docker volume ls -q');
    expect(text(r)).toMatch(/^[0-9a-f]{64}\nlumen_dbdata\n$/);
    expect(r.workstation.connected).toBe(false);
  });

  it('from a server, no other server resolves (the aliases live on the notebook)', () => {
    const r = lines(two(), 'ssh srv-01', 'ssh staging-01');
    expect(text(r, 'stderr')).toBe(
      'ssh: Could not resolve hostname staging-01: Temporary failure in name resolution\n',
    );
    expect(r.exitCode).toBe(255);
  });

  it('time passes on every server; only the one the user is on prints', () => {
    const ws = run(two(), 'ssh srv-01').workstation;
    const before = machineOf(ws, 'staging-01.demo.example')?.world.now ?? 0;
    const later = advance(ws, 1_000).workstation;
    expect(machineOf(later, 'staging-01.demo.example')?.world.now).toBe(before + 1_000);
    expect(activeMachine(later)).toBe(later.remote);
  });
});
