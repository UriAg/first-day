/**
 * The user's workstation: a local shell (the notebook) that reaches a server with `ssh`, like a
 * real first day. While connected, every line goes to the server's machine (with its Docker and
 * its `exec -it` sessions); `exit`, `logout` or Ctrl+D close the connection and come back.
 * Pure: every function returns a new `Workstation`.
 */
import { git } from '../git';
import {
  advance as advanceMachine,
  complete as completeMachine,
  interrupt as interruptMachine,
  isStreaming as machineStreaming,
  poll as pollMachine,
  prompt as machinePrompt,
  run as runMachine,
  type Completion,
  type Machine,
  type SimEvent,
} from '../docker';
import {
  BUILTIN_NAMES,
  completePath,
  execute,
  finish,
  lookup,
  promptText,
  simulatorMessage,
  splitWords,
  type ExternalCommand,
  type OutputChunk,
  type ShellState,
} from '../shell';

/** The server the notebook can reach. */
export interface SshServer {
  /** Name in DNS (`prod-01.lumen.example`). */
  hostname: string;
  /** Users whose public key the server accepts. */
  users: string[];
  /** What the server prints on login (Ubuntu's welcome), without the last-login line. */
  welcome: string;
}

export interface Workstation {
  local: ShellState;
  /** The server's machine. Its `host` is the login shell while connected. */
  remote: Machine;
  server: SshServer;
  connected: boolean;
  /** For `Last login:`; updated on each connection. */
  lastLogin: { time: number; from: string };
  /** The notebook's address on the VPN, shown in the next `Last login:`. */
  localAddress: string;
}

/** Where a line ran: the notebook, the server, or a container shell (`docker exec -it`). */
export type Place = 'notebook' | 'server' | 'container';

export type WorkstationEvent =
  | SimEvent
  /** Every line the user ran, wherever it ran. */
  | { type: 'shell.line'; place: Place; line: string; cwd: string; exitCode: number }
  /** An interactive `ssh` session opened. */
  | { type: 'ssh.connected'; host: string; user: string };

export const placeOf = (ws: Workstation): Place =>
  !ws.connected ? 'notebook' : ws.remote.sessions.length > 0 ? 'container' : 'server';

const cwdOf = (ws: Workstation): string => {
  if (!ws.connected) return ws.local.cwd;
  return ws.remote.sessions.at(-1)?.state.cwd ?? ws.remote.host.cwd;
};

export interface WorkstationResult {
  workstation: Workstation;
  output: OutputChunk[];
  exitCode: number;
  clear: boolean;
  /** The local shell ended (`exit` on the notebook): the terminal window closes. */
  close: boolean;
  events: WorkstationEvent[];
}

export function createWorkstation(
  local: ShellState,
  remote: Machine,
  server: SshServer,
  lastLogin: Workstation['lastLogin'],
  localAddress: string,
): Workstation {
  // The notebook's bash has no command-not-found handler: it prints `bash: x: command not found`.
  const notebook: ShellState = { notFound: 'bash', ...local };
  return { local: notebook, remote, server, connected: false, lastLogin, localAddress };
}

export const prompt = (ws: Workstation): string =>
  ws.connected ? machinePrompt(ws.remote) : promptText(ws.local);

export const isStreaming = (ws: Workstation): boolean =>
  ws.connected && machineStreaming(ws.remote);

export function interrupt(ws: Workstation): Workstation {
  return ws.connected ? { ...ws, remote: interruptMachine(ws.remote) } : ws;
}

export function poll(ws: Workstation): { workstation: Workstation; output: OutputChunk[] } {
  if (!ws.connected) return { workstation: ws, output: [] };
  const result = pollMachine(ws.remote);
  return { workstation: { ...ws, remote: result.machine }, output: result.output };
}

export function advance(
  ws: Workstation,
  ms: number,
): { workstation: Workstation; output: OutputChunk[] } {
  const result = advanceMachine(ws.remote, ms);
  const next = { ...ws, remote: result.machine };
  return { workstation: next, output: ws.connected ? result.output : [] };
}

// --- ssh ---

const pad2 = (n: number) => String(n).padStart(2, ' ');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `Fri Dec  5 18:19:40 2025`, like `Last login:` (the server is in UTC). */
function loginDate(ms: number): string {
  const d = new Date(ms);
  const time = [d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${pad2(d.getUTCDate())} ${time} ${d.getUTCFullYear()}`;
}

interface HostConfig {
  hostname?: string;
  user?: string;
  port?: string;
}

/** The `Host` block of `~/.ssh/config` that matches the alias (only exact names, no patterns). */
function sshConfig(local: ShellState, alias: string): HostConfig {
  const found = lookup(local.fs, local.cwd, `${local.home}/.ssh/config`, local.user);
  if (!found.ok || found.node.kind !== 'file') return {};
  const config: HostConfig = {};
  let matching = false;
  for (const raw of found.node.content.split('\n')) {
    const [key = '', ...rest] = raw.trim().split(/\s+/);
    const value = rest.join(' ');
    const k = key.toLowerCase();
    if (k === 'host') matching = rest.includes(alias);
    else if (matching && k === 'hostname') config.hostname = value;
    else if (matching && k === 'user') config.user = value;
    else if (matching && k === 'port') config.port = value;
  }
  return config;
}

/** Host aliases in `~/.ssh/config`, for Tab. */
function configAliases(local: ShellState): string[] {
  const found = lookup(local.fs, local.cwd, `${local.home}/.ssh/config`, local.user);
  if (!found.ok || found.node.kind !== 'file') return [];
  return found.node.content
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .filter(([key]) => key?.toLowerCase() === 'host')
    .flatMap(([, ...names]) => names.filter((n) => !/[*?]/.test(n)));
}

type SshTarget =
  | { ok: true; user: string; hostname: string; command: string[] }
  | { ok: false; stderr: string; exitCode: number };

function parseSsh(args: string[], local: ShellState, server: SshServer): SshTarget {
  let user: string | undefined;
  let port: string | undefined;
  let i = 0;
  for (; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (!arg.startsWith('-')) break;
    if (arg === '-l') user = args[++i];
    else if (arg === '-p') port = args[++i];
    else if (arg === '-i')
      i += 1; // the key: the notebook only has one
    else if (arg === '-t' || arg === '-T') continue;
    else {
      return {
        ok: false,
        stderr: simulatorMessage(
          `la opción ${arg} de ssh todavía no está disponible en este escenario`,
        ),
        exitCode: 255,
      };
    }
  }
  const destination = args[i];
  if (destination === undefined) {
    return {
      ok: false,
      stderr: simulatorMessage('uso: ssh [-l usuario] [-p puerto] [usuario@]servidor [comando]'),
      exitCode: 255,
    };
  }
  const at = destination.lastIndexOf('@');
  const host = at === -1 ? destination : destination.slice(at + 1);
  if (at !== -1) user = destination.slice(0, at);
  const config = sshConfig(local, host);
  const hostname = (config.hostname ?? host).toLowerCase();
  user ??= config.user ?? local.user;
  port ??= config.port ?? '22';

  if (hostname !== server.hostname) {
    return {
      ok: false,
      stderr: `ssh: Could not resolve hostname ${host.toLowerCase()}: Name or service not known\n`,
      exitCode: 255,
    };
  }
  if (port !== '22') {
    return {
      ok: false,
      stderr: `ssh: connect to host ${hostname} port ${port}: Connection refused\n`,
      exitCode: 255,
    };
  }
  if (!server.users.includes(user)) {
    return {
      ok: false,
      stderr: `${user}@${hostname}: Permission denied (publickey).\n`,
      exitCode: 255,
    };
  }
  return { ok: true, user, hostname, command: args.slice(i + 1) };
}

/**
 * A fresh login shell on the server: in home, with its history and files. Variables set or
 * exported in an earlier session do not survive it.
 */
function login(remote: Machine): Machine {
  const host = remote.host;
  const env = Object.fromEntries(
    Object.entries(host.env).filter(([name]) => !(host.exported ?? []).includes(name)),
  );
  const fresh = { ...host, cwd: host.home, env: { ...env, PWD: host.home } };
  delete fresh.exported;
  delete fresh.locals;
  return { ...remote, host: fresh, sessions: [] };
}

const chunks = (stdout: string, stderr = ''): OutputChunk[] => [
  ...(stdout ? [{ stream: 'stdout' as const, text: stdout }] : []),
  ...(stderr ? [{ stream: 'stderr' as const, text: stderr }] : []),
];

/** Runs a line where the user is: on the notebook or on the server. */
export function run(ws: Workstation, line: string): WorkstationResult {
  const result = ws.connected ? runRemote(ws, line) : runLocal(ws, line);
  if (line.trim() === '') return result;
  const events: WorkstationEvent[] = [
    { type: 'shell.line', place: placeOf(ws), line, cwd: cwdOf(ws), exitCode: result.exitCode },
    ...result.events,
  ];
  if (!ws.connected && result.workstation.connected) {
    events.push({
      type: 'ssh.connected',
      host: ws.server.hostname,
      user: result.workstation.remote.host.user,
    });
  }
  return { ...result, events };
}

function runRemote(ws: Workstation, line: string): WorkstationResult {
  let loggedOut = false;
  const leave: ExternalCommand = (_args, _stdin, state) => {
    loggedOut = true;
    return { state, stdout: '', stderr: '', exitCode: 0 };
  };
  const result = runMachine(ws.remote, line, { exit: leave, logout: leave });
  const next: Workstation = { ...ws, remote: result.machine };
  if (!loggedOut) {
    return {
      workstation: next,
      output: result.output,
      exitCode: result.exitCode,
      clear: result.clear,
      close: false,
      events: result.events,
    };
  }
  return {
    workstation: { ...next, connected: false },
    output: [...result.output, ...closing(ws)],
    exitCode: 0,
    clear: result.clear,
    close: false,
    events: result.events,
  };
}

/** What bash and the ssh client print when the session ends. */
const closing = (ws: Workstation): OutputChunk[] =>
  chunks('logout\n', `Connection to ${ws.server.hostname} closed.\n`);

function runLocal(ws: Workstation, line: string): WorkstationResult {
  let next = ws;
  let close = false;
  const events: WorkstationEvent[] = [];

  const ssh: ExternalCommand = (args, _stdin, state) => {
    const target = parseSsh(args, state, ws.server);
    events.push({
      type: 'command.executed',
      raw: ['ssh', ...args].join(' '),
      argv: ['ssh', ...args],
      exitCode: target.ok ? 0 : target.exitCode,
    });
    if (!target.ok) return { state, stdout: '', stderr: target.stderr, exitCode: target.exitCode };

    if (target.command.length > 0) {
      // `ssh prod-01 docker ps`: runs one command in a fresh login and comes back.
      // No terminal is allocated for a remote command: programs print their plain output.
      const result = runMachine(login(next.remote), target.command.join(' '), {}, { tty: false });
      if (machineStreaming(result.machine)) {
        // Real ssh would stream until Ctrl+C; the simulator only runs one-shot commands that end.
        return {
          state,
          stdout: '',
          stderr: simulatorMessage(
            `para seguir logs en vivo, conectate primero con ssh ${args[0] ?? ''}: no se ejecutó.`,
          ),
          exitCode: 2,
        };
      }
      if (result.machine.sessions.length > 0) {
        return {
          state,
          stdout: '',
          stderr: simulatorMessage(
            `para algo interactivo o que sigue corriendo, conectate primero (ssh ${args[0] ?? ''}) y ejecutalo ahí`,
          ),
          exitCode: 2,
        };
      }
      // The command's effects on the server stay: the world and the files (a `git pull`).
      next = {
        ...next,
        remote: {
          ...next.remote,
          world: result.machine.world,
          host: { ...next.remote.host, fs: result.machine.host.fs },
        },
      };
      events.push(...result.events);
      return { state, stdout: '', stderr: '', exitCode: result.exitCode, output: result.output };
    }

    const welcome =
      ws.server.welcome + `Last login: ${loginDate(ws.lastLogin.time)} from ${ws.lastLogin.from}\n`;
    next = {
      ...next,
      connected: true,
      remote: login(next.remote),
      lastLogin: { time: next.remote.world.now, from: ws.localAddress },
    };
    return { state, stdout: welcome, stderr: '', exitCode: 0 };
  };

  // On the notebook, `exit` ends the terminal's shell and the window closes.
  const exit: ExternalCommand = (_args, _stdin, state) => {
    close = true;
    return { state, stdout: '', stderr: '', exitCode: 0 };
  };

  // The terminal's bash is not a login shell, so `logout` refuses like the real one.
  const logout: ExternalCommand = (_args, _stdin, state) => ({
    state,
    stdout: '',
    stderr: "bash: logout: not login shell: use `exit'\n",
    exitCode: 1,
  });

  // The notebook has git but no working copy: every git command there says so.
  const gitLocal: ExternalCommand = (args, _stdin, state, context) => {
    const result = git(args, state, undefined, next.remote.world.now, context.stdoutIsTTY);
    return { state, stdout: '', stderr: '', exitCode: result.exitCode, output: result.output };
  };

  const result = execute(line, ws.local, { ssh, exit, logout, git: gitLocal });
  return {
    workstation: { ...next, local: result.state },
    output: result.output ?? chunks(result.stdout, result.stderr),
    exitCode: result.exitCode,
    clear: result.clear ?? false,
    close,
    events,
  };
}

/**
 * Ctrl+D on an empty line. In a container shell it ends that shell; on the server it ends the
 * login (and the ssh connection); on the notebook the terminal closes.
 */
export function endOfInput(ws: Workstation): WorkstationResult {
  if (!ws.connected) {
    return { workstation: ws, output: [], exitCode: 0, clear: false, close: true, events: [] };
  }
  if (ws.remote.sessions.length > 0) return runRemote(ws, 'exit');
  return {
    workstation: { ...ws, connected: false },
    output: closing(ws),
    exitCode: 0,
    clear: false,
    close: false,
    events: [],
  };
}

/** Tab: on the server, Docker's completion; on the notebook, commands, ssh hosts and paths. */
export function complete(ws: Workstation, before: string): Completion | null {
  if (ws.connected) return completeMachine(ws.remote, before);
  const { words, current } = splitWords(before);
  const [command, ...args] = words;
  if (command === undefined) {
    return current.includes('/')
      ? completePath(ws.local, current, false)
      : finish(current, [...BUILTIN_NAMES, 'ssh', 'exit']);
  }
  if (command === 'ssh' && args.filter((a) => !a.startsWith('-')).length === 0) {
    const at = current.lastIndexOf('@');
    const prefix = at === -1 ? '' : current.slice(0, at + 1);
    const hosts = [...configAliases(ws.local), ws.server.hostname].map((h) => prefix + h);
    return finish(current, hosts);
  }
  return completePath(ws.local, current, command === 'cd');
}
