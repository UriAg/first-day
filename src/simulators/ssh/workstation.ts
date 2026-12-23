/**
 * The user's workstation: a local shell (the notebook) that reaches servers with `ssh`, like a
 * real first day. While connected, every line goes to that server's machine (with its Docker and
 * its `exec -it` sessions); `exit`, `logout` or Ctrl+D close the connection and come back.
 * The main server is `remote` (prod-01); `others` are more servers the notebook reaches
 * (staging-01), each a machine of its own with its own daemon, files and clock. The servers do
 * not reach each other by name (only the notebook has the aliases).
 * Pure: every function returns a new `Workstation`.
 */
import { git } from '../git';
import {
  advance as advanceMachine,
  complete as completeMachine,
  interrupt as interruptMachine,
  isStreaming as machineStreaming,
  pendingQuestion,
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
  saveEdited,
  lookup,
  promptText,
  simulatorMessage,
  splitWords,
  type DirNode,
  type EditRequest,
  type ExternalCommand,
  type OutputChunk,
  type ShellState,
  type VirtualFS,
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

/** Another server the notebook reaches (staging-01). */
export interface RemoteHost {
  server: SshServer;
  machine: Machine;
  /** For `Last login:`; updated on each connection. */
  lastLogin: { time: number; from: string };
}

export interface Workstation {
  local: ShellState;
  /** The main server's machine (prod-01). Its `host` is the login shell while connected. */
  remote: Machine;
  server: SshServer;
  connected: boolean;
  /** For `Last login:` on the main server; updated on each connection. */
  lastLogin: { time: number; from: string };
  /** The notebook's address on the VPN, shown in the next `Last login:`. */
  localAddress: string;
  /** More servers the notebook reaches. */
  others?: RemoteHost[];
  /** While connected to one of `others`: its hostname. Unset: the main server. */
  at?: string;
}

/** Where a line ran: the notebook, the server, or a container shell (`docker exec -it`). */
export type Place = 'notebook' | 'server' | 'container';

export type WorkstationEvent =
  | SimEvent
  /**
   * Every line the user ran, wherever it ran. `host`: the server's hostname (absent on the
   * notebook).
   */
  | {
      type: 'shell.line';
      place: Place;
      line: string;
      cwd: string;
      exitCode: number;
      host?: string;
      /** Inside an `exec -it` session: that container's name. */
      container?: string;
      /** The line was the answer to a command's `[y/N]` question: that command's argv. */
      answering?: string[];
    }
  /** An interactive `ssh` session opened. */
  | { type: 'ssh.connected'; host: string; user: string }
  /**
   * A file was written: the terminal's editor saved it (`nano`), or a line did (`echo … >> .env`).
   * `host`: the server (absent: the notebook).
   */
  | { type: 'file.saved'; place: Place; path: string; host?: string };

/** The machine of the server the user is on (the main one when on the notebook). */
export function activeMachine(ws: Workstation): Machine {
  if (ws.at === undefined) return ws.remote;
  return ws.others?.find((o) => o.server.hostname === ws.at)?.machine ?? ws.remote;
}

/** The machine of a server by its hostname, or undefined. */
export function machineOf(ws: Workstation, hostname: string): Machine | undefined {
  if (hostname === ws.server.hostname) return ws.remote;
  return ws.others?.find((o) => o.server.hostname === hostname)?.machine;
}

/** A new workstation with `machine` as the machine of the server `hostname`. */
export function withMachine(ws: Workstation, hostname: string, machine: Machine): Workstation {
  if (hostname === ws.server.hostname) return { ...ws, remote: machine };
  return {
    ...ws,
    others: (ws.others ?? []).map((o) => (o.server.hostname === hostname ? { ...o, machine } : o)),
  };
}

/** Hostname of the server the user is connected to; undefined on the notebook. */
export const hostOf = (ws: Workstation): string | undefined =>
  ws.connected ? (ws.at ?? ws.server.hostname) : undefined;

const setActive = (ws: Workstation, machine: Machine): Workstation =>
  withMachine(ws, ws.at ?? ws.server.hostname, machine);

/**
 * Which shell's history the arrow keys go through: the notebook's, a server's login shell, or a
 * shell open inside a container (each level its own, as in a real terminal: `sh` in a container
 * does not know what was typed outside).
 */
export function historyScope(ws: Workstation): string {
  const host = hostOf(ws);
  if (host === undefined) return 'notebook';
  const sessions = activeMachine(ws).sessions;
  return [host, ...sessions.map((s) => s.session.containerId)].join('/');
}

export const placeOf = (ws: Workstation): Place =>
  !ws.connected ? 'notebook' : activeMachine(ws).sessions.length > 0 ? 'container' : 'server';

/** The container an `exec -it` session the user is in runs in, by name. */
const insideOf = (ws: Workstation): string | undefined => {
  if (!ws.connected) return undefined;
  const machine = activeMachine(ws);
  const id = machine.sessions.at(-1)?.session.containerId;
  return id === undefined ? undefined : machine.world.containers.find((c) => c.id === id)?.name;
};

const cwdOf = (ws: Workstation): string => {
  if (!ws.connected) return ws.local.cwd;
  const machine = activeMachine(ws);
  return machine.sessions.at(-1)?.state.cwd ?? machine.host.cwd;
};

export interface WorkstationResult {
  workstation: Workstation;
  /** The server the line ran on (absent: the notebook). */
  host?: string;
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
  others?: RemoteHost[],
): Workstation {
  // The notebook's bash has no command-not-found handler: it prints `bash: x: command not found`.
  const notebook: ShellState = { notFound: 'bash', ...local };
  return {
    local: notebook,
    remote,
    server,
    connected: false,
    lastLogin,
    localAddress,
    ...(others?.length ? { others } : {}),
  };
}

export const prompt = (ws: Workstation): string =>
  ws.connected ? machinePrompt(activeMachine(ws)) : promptText(ws.local);

export const isStreaming = (ws: Workstation): boolean =>
  ws.connected && machineStreaming(activeMachine(ws));

export function interrupt(ws: Workstation): Workstation {
  return ws.connected ? setActive(ws, interruptMachine(activeMachine(ws))) : ws;
}

export function poll(ws: Workstation): { workstation: Workstation; output: OutputChunk[] } {
  if (!ws.connected) return { workstation: ws, output: [] };
  const result = pollMachine(activeMachine(ws));
  return { workstation: setActive(ws, result.machine), output: result.output };
}

/**
 * Time passes on every server (each world keeps its own clock); only the one the user is on
 * prints to the Terminal.
 */
export function advance(
  ws: Workstation,
  ms: number,
): { workstation: Workstation; output: OutputChunk[] } {
  const main = advanceMachine(ws.remote, ms);
  let output = ws.connected && ws.at === undefined ? main.output : [];
  const others = ws.others?.map((o) => {
    const result = advanceMachine(o.machine, ms);
    if (ws.connected && ws.at === o.server.hostname) output = result.output;
    return { ...o, machine: result.machine };
  });
  const next: Workstation = { ...ws, remote: main.machine, ...(others ? { others } : {}) };
  return { workstation: next, output };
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
  | { ok: true; user: string; hostname: string; command: string[]; server: SshServer }
  | { ok: false; stderr: string; exitCode: number };

function parseSsh(args: string[], local: ShellState, servers: SshServer[]): SshTarget {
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

  const server = servers.find((s) => s.hostname === hostname);
  if (!server) {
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
  return { ok: true, user, hostname, command: args.slice(i + 1), server };
}

/**
 * `ssh` typed on a server: the aliases live in the notebook's `~/.ssh/config`, so no name
 * resolves from there. ⚠️ Wording not verified (script C6-14).
 */
const sshFromServer: ExternalCommand = (args, _stdin, state) => {
  const destination = args.find(
    (a, i) => !a.startsWith('-') && !['-l', '-p', '-i'].includes(args[i - 1] ?? ''),
  );
  if (destination === undefined) {
    return {
      state,
      stdout: '',
      stderr: simulatorMessage('uso: ssh [-l usuario] [-p puerto] [usuario@]servidor [comando]'),
      exitCode: 255,
    };
  }
  const host = destination.slice(destination.lastIndexOf('@') + 1).toLowerCase();
  return {
    state,
    stdout: '',
    stderr: `ssh: Could not resolve hostname ${host}: Temporary failure in name resolution\n`,
    exitCode: 255,
  };
};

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

/** Files whose content differs between two trees (untouched folders are the same object). */
function changedFiles(before: DirNode | undefined, after: DirNode, prefix = ''): string[] {
  return Object.entries(after.children).flatMap(([name, node]) => {
    const old = before?.children[name];
    if (old === node) return [];
    const path = `${prefix}/${name}`;
    if (node.kind === 'dir') return changedFiles(old?.kind === 'dir' ? old : undefined, node, path);
    return old?.kind === 'file' && old.content === node.content ? [] : [path];
  });
}

/** The files a line wrote with a redirection (or `truncate`), as `file.saved` events. */
function savedByLine(
  line: string,
  before: VirtualFS,
  after: VirtualFS | undefined,
  host?: string,
): WorkstationEvent[] {
  if (!after || before.root === after.root || !/>|\btruncate\b/.test(line)) return [];
  if (/\bgit\b/.test(line)) return [];
  return changedFiles(before.root, after.root).map((path) => ({
    type: 'file.saved',
    path,
    ...(host !== undefined ? { place: 'server' as const, host } : { place: 'notebook' as const }),
  }));
}

/** Runs a line where the user is: on the notebook or on the server. */
export function run(ws: Workstation, line: string): WorkstationResult {
  const asking = ws.connected ? pendingQuestion(activeMachine(ws)) : undefined;
  const result = ws.connected ? runRemote(ws, line) : runLocal(ws, line);
  const host = hostOf(ws);
  const withHost = host !== undefined ? { ...result, host } : result;
  if (line.trim() === '') return withHost;
  const inside = insideOf(ws);
  const events: WorkstationEvent[] = [
    {
      type: 'shell.line',
      place: placeOf(ws),
      line,
      cwd: cwdOf(ws),
      exitCode: result.exitCode,
      ...(host !== undefined ? { host } : {}),
      ...(inside !== undefined ? { container: inside } : {}),
      ...(asking ? { answering: asking.argv } : {}),
    },
    ...result.events,
  ];
  // On the server the line ran on (a one-shot `ssh` reports its own), or on the notebook.
  if (ws.connected && host !== undefined) {
    const after = machineOf(result.workstation, host);
    events.push(...savedByLine(line, activeMachine(ws).host.fs, after?.host.fs, host));
  } else events.push(...savedByLine(line, ws.local.fs, result.workstation.local.fs));
  if (!ws.connected && result.workstation.connected) {
    events.push({
      type: 'ssh.connected',
      host: hostOf(result.workstation) ?? ws.server.hostname,
      user: activeMachine(result.workstation).host.user,
    });
  }
  return { ...withHost, events };
}

function runRemote(ws: Workstation, line: string): WorkstationResult {
  let loggedOut = false;
  const leave: ExternalCommand = (_args, _stdin, state) => {
    loggedOut = true;
    return { state, stdout: '', stderr: '', exitCode: 0 };
  };
  const result = runMachine(activeMachine(ws), line, {
    ssh: sshFromServer,
    exit: leave,
    logout: leave,
  });
  const next = setActive(ws, result.machine);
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
    workstation: disconnect(next),
    output: [...result.output, ...closing(ws)],
    exitCode: 0,
    clear: result.clear,
    close: false,
    events: result.events,
  };
}

function disconnect(ws: Workstation): Workstation {
  const next = { ...ws, connected: false };
  delete next.at;
  return next;
}

/** What bash and the ssh client print when the session ends. */
const closing = (ws: Workstation): OutputChunk[] =>
  chunks('logout\n', `Connection to ${hostOf(ws) ?? ws.server.hostname} closed.\n`);

function runLocal(ws: Workstation, line: string): WorkstationResult {
  let next = ws;
  let close = false;
  const events: WorkstationEvent[] = [];

  const ssh: ExternalCommand = (args, _stdin, state) => {
    const target = parseSsh(args, state, [ws.server, ...(ws.others ?? []).map((o) => o.server)]);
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
      const machine = machineOf(next, target.hostname) ?? next.remote;
      const result = runMachine(login(machine), target.command.join(' '), {}, { tty: false });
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
      next = withMachine(next, target.hostname, {
        ...machine,
        world: result.machine.world,
        host: { ...machine.host, fs: result.machine.host.fs },
      });
      events.push(
        ...result.events,
        ...savedByLine(
          target.command.join(' '),
          machine.host.fs,
          result.machine.host.fs,
          target.hostname,
        ),
      );
      return { state, stdout: '', stderr: '', exitCode: result.exitCode, output: result.output };
    }

    const other = next.others?.find((o) => o.server.hostname === target.hostname);
    const last = other ? other.lastLogin : next.lastLogin;
    const welcome =
      target.server.welcome + `Last login: ${loginDate(last.time)} from ${last.from}\n`;
    if (other) {
      next = {
        ...next,
        connected: true,
        at: target.hostname,
        others: (next.others ?? []).map((o) =>
          o === other
            ? {
                ...o,
                machine: login(o.machine),
                lastLogin: { time: o.machine.world.now, from: ws.localAddress },
              }
            : o,
        ),
      };
    } else {
      next = {
        ...next,
        connected: true,
        remote: login(next.remote),
        lastLogin: { time: next.remote.world.now, from: ws.localAddress },
      };
    }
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
  if (activeMachine(ws).sessions.length > 0) return runRemote(ws, 'exit');
  return {
    workstation: disconnect(ws),
    output: closing(ws),
    exitCode: 0,
    clear: false,
    close: false,
    events: [],
  };
}

/** Tab: on the server, Docker's completion; on the notebook, commands, ssh hosts and paths. */
export function complete(ws: Workstation, before: string): Completion | null {
  if (ws.connected) return completeMachine(activeMachine(ws), before);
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
    const hosts = [
      ...configAliases(ws.local),
      ws.server.hostname,
      ...(ws.others ?? []).map((o) => o.server.hostname),
    ].map((h) => prefix + h);
    return finish(current, hosts);
  }
  return completePath(ws.local, current, command === 'cd');
}

// --- The terminal's editor (`nano`) -------------------------------------------------------------

/** The login shell the user is on: the notebook's, or the server's (not a container's). */
const loginShell = (ws: Workstation): ShellState =>
  ws.connected ? activeMachine(ws).host : ws.local;

const withLoginShell = (ws: Workstation, state: ShellState): Workstation =>
  ws.connected ? setActive(ws, { ...activeMachine(ws), host: state }) : { ...ws, local: state };

/** The file the user opened in the editor with the last line, if any. */
export const editing = (ws: Workstation): EditRequest | undefined =>
  placeOf(ws) === 'container' ? undefined : loginShell(ws).editing;

/** The editor closed: back to the prompt. */
export function closeEditor(ws: Workstation): Workstation {
  const state = { ...loginShell(ws) };
  delete state.editing;
  return withLoginShell(ws, state);
}

/**
 * Saves the editor's text over its file. The editor stays open; `error` is the reason it could not
 * (nano's own message line).
 */
export function saveEditor(
  ws: Workstation,
  content: string,
): { workstation: Workstation; events: WorkstationEvent[]; error?: string } {
  const shell = loginShell(ws);
  const edit = shell.editing;
  if (!edit) return { workstation: ws, events: [] };
  if (!edit.writable) return { workstation: ws, events: [], error: 'Permission denied' };
  // nano ends the file with a newline unless told not to (`--nonewlines`).
  if (content !== '' && !content.endsWith('\n')) content += '\n';
  const now = ws.connected ? activeMachine(ws).world.now : shell.now;
  const saved = saveEdited({ ...shell, ...(now !== undefined ? { now } : {}) }, edit, content);
  if (!saved.ok) return { workstation: ws, events: [], error: saved.error.trim() };
  const rest = { ...saved.state };
  delete rest.now;
  const state: ShellState = {
    ...rest,
    ...(shell.now !== undefined ? { now: shell.now } : {}),
    editing: { ...edit, content, existed: true },
  };
  const host = hostOf(ws);
  return {
    workstation: withLoginShell(ws, state),
    events: [
      {
        type: 'file.saved',
        place: placeOf(ws),
        path: edit.path,
        ...(host !== undefined ? { host } : {}),
      },
    ],
  };
}
