/**
 * `docker exec`, shells inside containers and HTTP between containers (`curl`).
 * The container shell reuses the generic shell over the image's root filesystem.
 */
import { commandHelp } from './help';
import { freeBytes } from './disk';
import { growLog, jsonLineBytes } from './logs';
import {
  createFS,
  createShell,
  execute,
  lookup,
  nodeAt,
  putNode,
  simulatorMessage,
  type ExternalCommand,
  type OutputChunk,
  type ShellState,
  type VirtualFS,
} from '../shell';
import { flagBool, flagValue, flagValues, parseFlags, type CommandSpec } from './args';
import { shortId } from './format';
import type { DockerCommand, ExecSession } from './output';
import { advanceWorldEvents } from './clock';
import { captureWrites, containerView } from './container-fs';
import { bindContext } from './context';
import { mysqlCli, mysqldumpCli } from './mysql-cli';
import { redisCli } from './redis';
import type {
  Behaviors,
  Container,
  DockerWorld,
  HttpRequest,
  HttpResponse,
  SimEvent,
} from './types';
import { imageOf, resolveHost } from './world';
import { isIPv4, lookupEvent, lookupName } from './dns';
import { getent, nslookup, wget } from './net-tools';

const EXEC_SPEC: CommandSpec = {
  path: 'docker exec',
  flags: [
    { long: 'interactive', short: 'i' },
    { long: 'tty', short: 't' },
    { long: 'user', short: 'u', value: true },
    { long: 'workdir', short: 'w', value: true },
    { long: 'env', short: 'e', value: true },
    { long: 'detach', short: 'd' },
  ],
  unsupported: ['privileged', 'env-file', 'detach-keys'],
  interspersed: false,
};

const SHELLS = new Set(['sh', '/bin/sh', 'ash', '/bin/ash']);

/** Default prompt of each image's `sh`: BusyBox ash (`\w \$ `), dash (`$ `), bash as sh (`sh-5.1$ `). */
export function containerPrompt(session: ExecSession, state: ShellState): string {
  const sign = state.user === 'root' ? '#' : '$';
  if (session.shell === 'dash') return `${sign} `;
  if (session.shell === 'bash') return `sh-5.1${sign} `;
  return `${state.cwd} ${sign} `;
}

/** Resolves `-u`: a name or uid (`0` is root). Only users of the image exist. */
function execUser(value: string | undefined, container: Container): string {
  if (value === undefined) return container.config.user || 'root';
  const name = value.split(':')[0] ?? value;
  return name === '0' ? 'root' : name === '1000' ? 'node' : name;
}

export function containerShell(
  world: DockerWorld,
  session: ExecSession,
  host?: VirtualFS,
): ShellState | undefined {
  const container = world.containers.find((c) => c.id === session.containerId);
  if (!container) return undefined;
  const image = imageOf(world, container);
  const rootfs = image?.rootfs ?? { shell: 'busybox' as const, files: {}, binaries: [] };
  const home = session.user === 'root' ? '/root' : `/home/${session.user}`;
  const env = Object.fromEntries(
    session.env.map((pair) => {
      const eq = pair.indexOf('=');
      return [pair.slice(0, eq), pair.slice(eq + 1)];
    }),
  );
  const state = createShell({
    user: session.user,
    host: shortId(container.id),
    home,
    cwd: session.workdir,
    fs: createFS({}, []),
    env: { HOME: home, ...env },
  });
  // Alpine's tools are BusyBox's (`ls -l` columns); `now` dates old files with their year.
  return withContainerFiles(
    {
      ...state,
      name: 'sh',
      ...(rootfs.shell === 'busybox' ? { toolset: 'busybox' as const } : {}),
    },
    world,
    container,
    host,
    session.workdir,
  );
}

/**
 * The container's files as its processes see them now (image, writable layer, mounts), with the
 * read-only and managed paths. Recomputed for every line: other processes (a restore, MySQL's
 * init) change what is under the mounts.
 */
function withContainerFiles(
  state: ShellState,
  world: DockerWorld,
  container: Container,
  host: VirtualFS | undefined,
  workdir?: string,
): ShellState {
  const view = containerView(world, container, host);
  let fs = view.fs;
  // The working directory exists in the process's view (Docker creates it).
  if (workdir !== undefined && !nodeAt(fs, workdir))
    fs = putNode(fs, workdir, { kind: 'dir', children: {} });
  return {
    ...state,
    fs,
    readOnly: view.readOnly,
    managed: view.managed,
    now: world.now,
  };
}

/** Reads a JSON file of the container's filesystem, or undefined. */
function readJson(state: ShellState, path: string): Record<string, unknown> | undefined {
  const found = lookup(state.fs, state.cwd, path, 'root');
  if (!found.ok || found.node.kind !== 'file') return undefined;
  try {
    const parsed: unknown = JSON.parse(found.node.content);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

interface ProgramResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

const NPM_VERSION = '10.8.2';

/**
 * `npm ls [pkg…]` as npm 10 prints it (act4-21): the project and its installed dependencies in an
 * ASCII tree, then a blank line. Other npm commands are outside the scenario.
 */
export function npm(args: string[], state: ShellState): ProgramResult {
  const [sub, ...rest] = args;
  if (sub === '-v' || sub === '--version') {
    return { stdout: `${NPM_VERSION}\n`, stderr: '', exitCode: 0 };
  }
  if (sub !== 'ls' && sub !== 'list') {
    const what = sub === undefined ? 'npm' : `npm ${sub}`;
    return {
      stdout: '',
      stderr: simulatorMessage(`${what} todavía no está disponible: acá podés usar npm ls`),
      exitCode: 1,
    };
  }
  const options = rest.filter((a) => a.startsWith('-'));
  if (options.length) {
    return {
      stdout: '',
      stderr: simulatorMessage(`npm ls ${options.join(' ')} todavía no está disponible`),
      exitCode: 1,
    };
  }
  const project = readJson(state, 'package.json');
  if (!project) {
    // TODO(reference): npm ls without a package.json in the folder.
    return { stdout: `${state.cwd}\n\`-- (empty)\n\n`, stderr: '', exitCode: 1 };
  }
  const name = typeof project.name === 'string' ? project.name : '';
  const version = typeof project.version === 'string' ? project.version : '';
  const declared = (project.dependencies ?? {}) as Record<string, string>;
  const wanted = rest.filter((a) => !a.startsWith('-'));
  const rows: string[] = [];
  for (const dep of Object.keys(declared).sort()) {
    if (wanted.length && !wanted.includes(dep)) continue;
    const installed = readJson(state, `node_modules/${dep}/package.json`);
    if (!installed) continue;
    rows.push(`${dep}@${String(installed.version ?? '')}`);
  }
  let out = `${name}@${version} ${state.cwd}\n`;
  if (rows.length === 0) out += '`-- (empty)\n';
  rows.forEach((row, i) => {
    out += `${i === rows.length - 1 ? '`--' : '+--'} ${row}\n`;
  });
  return { stdout: out + '\n', stderr: '', exitCode: rows.length === 0 ? 1 : 0 };
}

/** `node -v`; running scripts is the apps' business (`AppBehavior`), not a shell's. */
function node(args: string[], state: ShellState): ProgramResult {
  if (args[0] === '-v' || args[0] === '--version') {
    return { stdout: `v${state.env.NODE_VERSION ?? '20.20.2'}\n`, stderr: '', exitCode: 0 };
  }
  return {
    stdout: '',
    stderr: simulatorMessage(
      `node ${args.join(' ')} todavía no está disponible acá: para ver la versión, node -v`,
    ),
    exitCode: 1,
  };
}

/** Environment of a process in the container: image + container config + `-e`, plus HOSTNAME and HOME. */
function processEnv(container: Container, user: string, extra: string[]): string[] {
  const vars = new Map<string, string>();
  const put = (pair: string) => {
    const eq = pair.indexOf('=');
    if (eq > 0) vars.set(pair.slice(0, eq), pair.slice(eq + 1));
  };
  put(`HOSTNAME=${shortId(container.id)}`);
  container.config.env.forEach(put);
  extra.forEach(put);
  put(`HOME=${user === 'root' ? '/root' : `/home/${user}`}`);
  return [...vars].map(([k, v]) => `${k}=${v}`);
}

export interface ContainerRun {
  world: DockerWorld;
  output: OutputChunk[];
  exitCode: number;
  events: SimEvent[];
  /** The line ran `exit`: the session ends. */
  exited?: boolean;
  clear?: boolean;
  /** The host's files, if a writable bind mount changed them. */
  host?: VirtualFS;
}

/** How a line runs inside a container. */
export interface ContainerIo {
  /** The process's stdin: `null` the terminal (default), a text (`exec -i … < file`), `''` none. */
  stdin?: string | null;
  /** A TTY is allocated (`-t`, an `exec -it` session). Default true. */
  tty?: boolean;
  /** The host's files, for bind mounts. */
  host?: VirtualFS;
}

/**
 * Runs a shell line inside a container: the generic shell over the container's files (image,
 * writable layer and mounts; see `container-fs.ts`), with `curl`, `redis-cli`, `mysql`,
 * `mysqldump` and `exit` as externals. Only the binaries the image has can run. What the line
 * writes lands in a volume, a writable bind mount (the host) or the container's layer; programs
 * that take time (a dump, a restore) advance the world's clock.
 */
export function runInContainer(
  world: DockerWorld,
  behaviors: Behaviors,
  session: ExecSession,
  state: ShellState,
  line: string,
  io: ContainerIo = {},
): ContainerRun & { state: ShellState } {
  let current = world;
  const events: SimEvent[] = [];
  let exited = false;
  let duration = 0;
  const container = world.containers.find((c) => c.id === session.containerId);
  const binaries = new Set(container ? (imageOf(world, container)?.rootfs.binaries ?? []) : []);
  const notFound = (name: string, shellState: ShellState) => ({
    state: shellState,
    stdout: '',
    stderr: `sh: ${name}: not found\n`,
    exitCode: 127,
  });

  const mysqlProgram =
    (name: 'mysql' | 'mysqldump'): ExternalCommand =>
    (args, stdin, shellState, context) => {
      const self = current.containers.find((c) => c.id === session.containerId);
      if (!self || !binaries.has(name)) return notFound(name, shellState);
      const client = {
        world: current,
        behaviors,
        self,
        stdin: context.stdinIsTTY ? null : stdin,
        tty: context.stdoutIsTTY,
      };
      const result = name === 'mysql' ? mysqlCli(args, client) : mysqldumpCli(args, client);
      current = result.world;
      events.push(...result.events);
      duration += result.duration;
      return {
        state: shellState,
        stdout: '',
        stderr: '',
        exitCode: result.exitCode,
        output: result.output,
      };
    };

  const netTool =
    (name: string, tool: typeof getent): ExternalCommand =>
    (args, _stdin, shellState) => {
      const self = current.containers.find((c) => c.id === session.containerId);
      if (!self || !binaries.has(name)) return notFound(name, shellState);
      const result = tool(args, { world: current, behaviors, self });
      current = result.world;
      events.push(...result.events);
      return {
        state: shellState,
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
      };
    };

  const externals: Record<string, ExternalCommand> = {
    curl: (args, _stdin, shellState) => {
      const self = current.containers.find((c) => c.id === session.containerId);
      if (!self || !binaries.has('curl')) return notFound('curl', shellState);
      const result = curl(args, (host, port, req) => {
        if (host !== 'localhost' && !isIPv4(host)) {
          const found = lookupName(current, self, host);
          if (found.kind !== 'outside') events.push(lookupEvent(self, host, found));
        }
        const r = httpRequest(current, behaviors, self, host, port, req);
        // The curl of Alpine's current images (act3-34's wording).
        return r.failure === 'refused'
          ? {
              ...r,
              error: `curl: (7) Failed to connect to ${host}:${port} after 0 ms: Could not connect to server`,
            }
          : r;
      });
      current = result.world ?? current;
      events.push(...result.events);
      return {
        state: shellState,
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
      };
    },
    // `redis-server --version`; a second server is not simulated (playtest 2026-12-19).
    // TODO(reference): the build field, against a real `redis:7.2` (7.2.11).
    'redis-server': (args, _stdin, shellState) => {
      if (!binaries.has('redis-server')) return notFound('redis-server', shellState);
      if (args[0] === '--version' || args[0] === '-v') {
        return {
          state: shellState,
          stdout:
            'Redis server v=7.2.11 sha=00000000:0 malloc=jemalloc-5.3.0 bits=64 build=5d1c8b7a2e0f4c19\n',
          stderr: '',
          exitCode: 0,
        };
      }
      return {
        state: shellState,
        stdout: '',
        stderr: simulatorMessage(
          'otro redis-server adentro de un contenedor todavía no está disponible: probá con --version',
        ),
        exitCode: 1,
      };
    },
    'redis-cli': (args, _stdin, shellState, context) => {
      const self = current.containers.find((c) => c.id === session.containerId);
      if (!self || !binaries.has('redis-cli')) return notFound('redis-cli', shellState);
      // redis-cli formats its replies for a terminal only when its stdout is one.
      const result = redisCli(current, behaviors, self, args, context.stdoutIsTTY);
      current = result.world;
      return {
        state: shellState,
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
      };
    },
    getent: netTool('getent', getent),
    nslookup: netTool('nslookup', nslookup),
    wget: netTool('wget', wget),
    mysql: mysqlProgram('mysql'),
    mysqldump: mysqlProgram('mysqldump'),
    npm: (args, _stdin, shellState) =>
      binaries.has('npm')
        ? { state: shellState, ...npm(args, shellState) }
        : notFound('npm', shellState),
    node: (args, _stdin, shellState) =>
      binaries.has('node')
        ? { state: shellState, ...node(args, shellState) }
        : notFound('node', shellState),
    exit: (args, _stdin, shellState) => {
      exited = true;
      const code = Number.parseInt(args[0] ?? '0', 10);
      return { state: shellState, stdout: '', stderr: '', exitCode: Number.isNaN(code) ? 0 : code };
    },
  };

  const before = container ? withContainerFiles(state, world, container, io.host) : state;
  const result = execute(line, before, externals, {
    stdin: io.stdin === undefined ? null : io.stdin,
    tty: io.tty ?? true,
  });
  const written = captureWrites(current, session.containerId, before.fs, result.state.fs, io.host);
  current = written.world;
  if (duration > 0) {
    const advanced = advanceWorldEvents(current, behaviors, duration);
    current = advanced.world;
    events.push(...advanced.events);
  }
  return {
    world: current,
    state: result.state,
    output: result.output ?? [],
    exitCode: result.exitCode,
    events,
    ...(written.host && written.host !== io.host ? { host: written.host } : {}),
    ...(exited ? { exited } : {}),
    ...(result.clear ? { clear: true } : {}),
  };
}

/** argv → a shell line, quoting each word so the generic shell sees the same argv. */
export function quoteArgv(argv: string[]): string {
  return argv
    .map((a) => (/^[A-Za-z0-9_./:=@%+,-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`))
    .join(' ');
}

export const exec: DockerCommand = (args, env, out) => {
  const parsed = parseFlags(args, EXEC_SPEC);
  if (!parsed.ok) {
    out.err(parsed.stderr);
    return parsed.exitCode;
  }
  const flags = parsed.flags;
  if (flagBool(flags, 'help')) {
    out.out(commandHelp('docker exec', env) ?? '');
    return 0;
  }
  const [ref, ...argv] = flags.operands;
  if (ref === undefined || argv.length === 0) {
    out.err(
      "docker: 'docker exec' requires at least 2 arguments\n\nUsage:  docker exec [OPTIONS] CONTAINER COMMAND [ARG...]\n\nSee 'docker exec --help' for more information\n",
    );
    return 1;
  }
  const { world } = out;
  const container =
    world.containers.find((c) => c.name === ref || c.id === ref) ??
    (/^[0-9a-f]+$/.test(ref) ? world.containers.find((c) => c.id.startsWith(ref)) : undefined);
  if (!container) {
    out.err(`Error response from daemon: No such container: ${ref}\n`);
    return 1;
  }
  out.discovered('container', container.name);
  if (container.state.status === 'restarting') {
    out.err(
      `Error response from daemon: Container ${container.id} is restarting, wait until the container is running\n`,
    );
    return 1;
  }
  if (container.state.status !== 'running') {
    out.err(`Error response from daemon: container ${container.id} is not running\n`);
    return 1;
  }
  if (flagBool(flags, 'detach')) {
    out.err(simulatorMessage('docker exec -d todavía no está disponible en este escenario'));
    return 2;
  }

  const interactive = flagBool(flags, 'interactive');
  const tty = flagBool(flags, 'tty');
  // The CLI only checks the terminal when it attaches stdin to a TTY (`-it`); `-t` alone works
  // from a script (act3-32) and with a redirected stdin (it is just not attached).
  if (tty && interactive && !env.context.stdinIsTTY) {
    out.err(STDIN_NOT_A_TERMINAL);
    return 1;
  }

  const image = imageOf(world, container);
  const binaries = new Set(image?.rootfs.binaries ?? []);
  const program = argv[0] ?? '';
  const name = program.slice(program.lastIndexOf('/') + 1);
  if (!binaries.has(name)) {
    // Engine 29 (reference/outputs/19-exec-missing-binary.txt): this text and exit code 127.
    out.err(
      `OCI runtime exec failed: exec failed: unable to start container process: exec: "${program}": executable file not found in $PATH\n`,
    );
    return 127;
  }

  const user = execUser(flagValue(flags, 'user'), container);
  const workdir = flagValue(flags, 'workdir') ?? (container.config.workingDir || '/');
  const session: ExecSession = {
    containerId: container.id,
    shell: image?.rootfs.shell ?? 'busybox',
    user,
    workdir,
    env: processEnv(container, user, flagValues(flags, 'env')),
  };
  const state = containerShell(world, session, env.shell.fs);
  if (!state) return 1;
  // `-i` attaches the host's stdin (a terminal, a file, a pipe); without it the process reads
  // nothing (act6-20).
  const stdin = interactive ? (env.context.stdinIsTTY ? null : env.stdin) : '';

  if (SHELLS.has(program)) {
    const cIndex = argv.indexOf('-c');
    if (cIndex !== -1) {
      return runLine(argv[cIndex + 1] ?? '', true);
    }
    if (interactive && tty) {
      // A real shell would run with its output going to the pipe: not simulated.
      if (!env.context.stdoutIsTTY) {
        out.err(
          simulatorMessage(
            'abrir una shell interactiva (-it) dentro de un pipe todavía no está disponible',
          ),
        );
        return 2;
      }
      out.session = session;
      return 0;
    }
    if (interactive && stdin !== null) {
      // `docker exec -i c sh < script.sh`: the shell runs what it reads.
      return runLine(stdin);
    }
    if (interactive || tty) {
      out.err(
        simulatorMessage(
          'para entrar a un contenedor usá -it juntos: docker exec -it CONTENEDOR sh',
        ),
      );
      return 2;
    }
    // Without -i the shell's stdin is empty: it reads nothing and exits, as in real Docker.
    return 0;
  }
  return runLine(quoteArgv(argv));

  /**
   * `script`: the line is a `sh -c` string. When the image's `/bin/sh` is bash 5.1 (`mysql:8.0`,
   * Oracle Linux 9) its own errors then name the line: `sh: line 1: /srv/backups/x.sql: No such
   * file or directory`, and a redirection that fails stops the command before it runs.
   * ⚠️ Not captured (C6-18). BusyBox ash and dash keep the simulator's current wording (their own
   * forms are not captured either). Multi-line strings are not numbered (TODO(reference)).
   */
  function runLine(line: string, script = false): number {
    const numbered = script && session.shell === 'bash' && !line.includes('\n');
    const shellState = numbered
      ? { ...(state as ShellState), lineNumber: 1 }
      : (state as ShellState);
    const result = runInContainer(out.world, env.behaviors, session, shellState, line, {
      stdin: SHELLS.has(program) && argv.indexOf('-c') === -1 ? '' : stdin,
      tty,
      host: out.fs ?? env.shell.fs,
    });
    out.world = result.world;
    out.events.push(...result.events);
    if (result.host) out.fs = result.host;
    for (const chunk of result.output) {
      if (!tty) {
        out.write(chunk.stream, chunk.text, undefined, chunk.bytes);
        continue;
      }
      // With a TTY both streams go to the terminal device: the host gets them merged on stdout,
      // with the terminal's CRLF line endings (act6-11). On a screen they look the same.
      if (env.context.stdoutIsTTY) {
        out.write('stdout', chunk.text, undefined, chunk.bytes);
        continue;
      }
      const newlines = chunk.text.split('\n').length - 1;
      out.write(
        'stdout',
        chunk.text.replace(/\r?\n/g, '\r\n'),
        undefined,
        chunk.bytes === undefined ? undefined : chunk.bytes + newlines,
      );
    }
    return result.exitCode;
  }
};

/** The CLI's check before attaching a stdin that is not a terminal to a TTY (act6-13, act6-21). */
export const STDIN_NOT_A_TERMINAL =
  'cannot attach stdin to a TTY-enabled container because stdin is not a terminal\n';

// --- HTTP between containers ---

export interface HttpResult {
  world: DockerWorld;
  response: HttpResponse | null;
  /** curl's error when there is no response. */
  error?: string;
  /**
   * Why there is no response: the name does not resolve, nothing listens on the port, or an
   * address the simulation has nothing at (`error` is then the simulator's message).
   */
  failure?: 'resolve' | 'refused' | 'unreachable';
  events: SimEvent[];
}

/** One HTTP request from a container to `host:port`, through the target's behavior. */
export function httpRequest(
  world: DockerWorld,
  behaviors: Behaviors,
  from: Container,
  host: string,
  port: number,
  req: Omit<HttpRequest, 'from' | 'host'> & { host?: string },
  depth = 0,
): HttpResult {
  const target = resolveHost(world, from, host);
  if (!target && /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return {
      world,
      response: null,
      error: simulatorMessage(
        `en ${host} no hay ningún contenedor en la red de ${from.name}: usá el nombre del servicio`,
      ).trimEnd(),
      failure: 'unreachable',
      events: [],
    };
  }
  if (!target)
    return {
      world,
      response: null,
      error: `curl: (6) Could not resolve host: ${host}`,
      failure: 'resolve',
      events: [],
    };
  const behavior = target.behavior ? behaviors[target.behavior] : undefined;
  // Until the app listens (its start-up), the port refuses connections.
  const listening = target.process?.readyAt === undefined || world.now >= target.process.readyAt;
  if (!behavior?.onHttp || !(behavior.listens ?? []).includes(port) || !listening || depth > 5) {
    return {
      world,
      response: null,
      error: `curl: (7) Failed to connect to ${host} port ${port} after 0 ms: Couldn't connect to server`,
      failure: 'refused',
      events: [],
    };
  }

  const cell = { world };
  const events: SimEvent[] = [];
  const bound = bindContext(cell, behaviors, target, () => cell.world.now, events);
  const response = behavior.onHttp(bound.ctx, {
    ...req,
    host: req.host ?? (port === 80 ? host : `${host}:${port}`),
    from: from.name,
  });
  bound.flush();
  const current = cell.world;
  events.push({
    type: 'http.request',
    from: from.name,
    to: target.name,
    path: req.path,
    status: response.status,
  });
  return { world: current, response, events };
}

export function appendLogs(
  world: DockerWorld,
  lines: { id: string; line: { time: number; stream: 'stdout' | 'stderr'; text: string } }[],
): DockerWorld {
  if (!lines.length) return world;
  if (!world.host?.disk) {
    return {
      ...world,
      containers: world.containers.map((c) => {
        const mine = lines.filter((l) => l.id === c.id).map((l) => l.line);
        return mine.length ? { ...c, logs: [...c.logs, ...mine] } : c;
      }),
    };
  }
  // With a disk model the daemon writes each line to the container's file: on a full disk it
  // cannot, and the line is lost.
  let current = world;
  let free = freeBytes(world);
  for (const { id, line } of lines) {
    const c = current.containers.find((x) => x.id === id);
    if (!c) continue;
    const bytes = jsonLineBytes(line);
    if (bytes > free) continue;
    free -= bytes;
    const grown = growLog(c, bytes, line.time, line.time);
    const kept =
      grown.cutoff === undefined ? c.logs : c.logs.filter((l) => l.time >= (grown.cutoff ?? 0));
    current = {
      ...current,
      containers: current.containers.map((x) =>
        x.id === id ? { ...x, logs: [...kept, line], logFile: grown.files } : x,
      ),
    };
  }
  return current;
}

/** curl options the simulator knows but does not run: an honest message instead. */
const CURL_NOT_YET = new Set([
  '-v',
  '--verbose',
  '-H',
  '--header',
  '-d',
  '--data',
  '-m',
  '--max-time',
]);

/** Boolean short options, possibly grouped (`-sS`, `-fsS`). */
const CURL_BOOLEANS = 'sfiISL';
/** Short options that take a value (`-X POST` or `-XPOST`). */
const CURL_VALUES: Record<string, string> = { X: '--request', o: '--output', w: '--write-out' };

interface CurlOptions {
  silent: boolean;
  fail: boolean;
  include: boolean;
  head: boolean;
  showError: boolean;
  method: string;
  output?: string;
  writeOut?: string;
  url?: string;
}

type CurlParse =
  { ok: true; options: CurlOptions } | { ok: false; stderr: string; exitCode: number };

const curlUnknown = (arg: string): CurlParse => ({
  ok: false,
  stderr: `curl: option ${arg}: is unknown\ncurl: try 'curl --help' or 'curl --manual' for more information\n`,
  exitCode: 2,
});

const curlNotYet = (arg: string): CurlParse => ({
  ok: false,
  stderr: simulatorMessage(`curl ${arg} todavía no está disponible en este escenario`),
  exitCode: 2,
});

function parseCurl(args: string[]): CurlParse {
  const o: CurlOptions = {
    silent: false,
    fail: false,
    include: false,
    head: false,
    showError: false,
    method: 'GET',
  };
  const setValue = (long: string, value: string | undefined, arg: string): CurlParse | null => {
    if (value === undefined)
      return {
        ok: false,
        stderr: `curl: option ${arg}: requires parameter\ncurl: try 'curl --help' or 'curl --manual' for more information\n`,
        exitCode: 2,
      };
    if (long === '--request') o.method = value;
    else if (long === '--output') o.output = value;
    else o.writeOut = value;
    return null;
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (!arg.startsWith('-') || arg === '-') {
      o.url = arg;
      continue;
    }
    if (arg.startsWith('--')) {
      const [name = '', inline] = arg.includes('=')
        ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)]
        : [arg];
      if (name === '--silent') o.silent = true;
      else if (name === '--fail') o.fail = true;
      else if (name === '--include') o.include = true;
      else if (name === '--head') o.head = true;
      else if (name === '--show-error') o.showError = true;
      else if (name === '--location') continue;
      else if (name === '--request' || name === '--output' || name === '--write-out') {
        const error = setValue(name, inline ?? args[++i], name);
        if (error) return error;
      } else if (CURL_NOT_YET.has(name)) return curlNotYet(name);
      else return curlUnknown(name);
      continue;
    }
    // Short options, grouped: -sS, -XPOST, -sX POST.
    for (let j = 1; j < arg.length; j++) {
      const letter = arg[j] ?? '';
      if (CURL_BOOLEANS.includes(letter)) {
        if (letter === 's') o.silent = true;
        if (letter === 'f') o.fail = true;
        if (letter === 'i') o.include = true;
        if (letter === 'I') o.head = true;
        if (letter === 'S') o.showError = true;
        continue;
      }
      const long = CURL_VALUES[letter];
      if (long) {
        const rest = arg.slice(j + 1);
        const error = setValue(long, rest !== '' ? rest : args[++i], `-${letter}`);
        if (error) return error;
        break;
      }
      if (CURL_NOT_YET.has(`-${letter}`)) return curlNotYet(`-${letter}`);
      return curlUnknown(`-${letter}`);
    }
  }
  return { ok: true, options: o };
}

/** curl's `-w`: `%{http_code}` and the `\n` escape. */
function writeOut(format: string, status: number): string {
  return format.replace(/%\{http_code\}/g, String(status).padStart(3, '0')).replace(/\\n/g, '\n');
}

/** How curl reaches `host:port` (from a container, or from the server's own shell). */
export type CurlTransport = (
  host: string,
  port: number,
  req: { method: string; path: string },
) => HttpResult;

export interface CurlResult {
  world?: DockerWorld;
  stdout: string;
  stderr: string;
  exitCode: number;
  events: SimEvent[];
}

/**
 * The part of curl the missions use: -s, -f, -i, -I, -S, -L, -X, -o /dev/null and
 * -w '%{http_code}', over a `transport`.
 */
export function curl(args: string[], transport: CurlTransport): CurlResult {
  const parsed = parseCurl(args);
  if (!parsed.ok)
    return { stdout: '', stderr: parsed.stderr, exitCode: parsed.exitCode, events: [] };
  const { silent, fail, include, head, showError, url } = parsed.options;
  const method = head ? 'HEAD' : parsed.options.method;
  const message = (text: string): CurlResult => ({
    stdout: '',
    stderr: simulatorMessage(text),
    exitCode: 2,
    events: [],
  });
  if (parsed.options.output !== undefined && parsed.options.output !== '/dev/null') {
    return message('curl -o a un archivo todavía no está disponible; probá con -o /dev/null');
  }
  if (parsed.options.writeOut !== undefined && /%\{(?!http_code\})/.test(parsed.options.writeOut)) {
    return message('curl -w solo admite %{http_code} en este escenario');
  }
  if (url === undefined) {
    return {
      stdout: '',
      stderr: "curl: try 'curl --help' or 'curl --manual' for more information\n",
      exitCode: 2,
      events: [],
    };
  }
  const match = /^(?:(https?):\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/.exec(url);
  if (!match) {
    return {
      stdout: '',
      stderr: `curl: (3) URL rejected: Malformed input to a URL function\n`,
      exitCode: 3,
      events: [],
    };
  }
  const [, scheme = 'http', host = '', portText, path = '/'] = match;
  if (scheme === 'https') {
    return message('https todavía no está disponible en este escenario; usá http');
  }
  const port = portText ? Number(portText) : 80;
  const result = transport(host, port, { method, path });
  const quietErrors = silent && !showError;
  if (!result.response) {
    const code = result.error?.startsWith('curl: (6)') ? 6 : 7;
    if (result.error?.startsWith('simulador:')) {
      return {
        world: result.world,
        stdout: '',
        stderr: `${result.error}\n`,
        exitCode: 2,
        events: [],
      };
    }
    return {
      world: result.world,
      stdout: parsed.options.writeOut !== undefined ? writeOut(parsed.options.writeOut, 0) : '',
      stderr: quietErrors ? '' : `${result.error ?? ''}\n`,
      exitCode: code,
      events: result.events,
    };
  }
  const { response } = result;
  if (fail && response.status >= 400) {
    return {
      world: result.world,
      stdout: '',
      stderr: quietErrors
        ? ''
        : `curl: (22) The requested URL returned error: ${response.status}\n`,
      exitCode: 22,
      events: result.events,
    };
  }
  let stdout = '';
  if (include || head) {
    stdout += `HTTP/1.1 ${response.status} ${REASONS[response.status] ?? ''}\r\n`;
    for (const [k, v] of Object.entries(response.headers ?? {})) stdout += `${k}: ${v}\r\n`;
    stdout += '\r\n';
  }
  if (parsed.options.output === undefined && !head) stdout += response.body;
  if (parsed.options.writeOut !== undefined)
    stdout += writeOut(parsed.options.writeOut, response.status);
  return { world: result.world, stdout, stderr: '', exitCode: 0, events: result.events };
}

const REASONS: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  204: 'No Content',
  301: 'Moved Permanently',
  302: 'Found',
  304: 'Not Modified',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Not Allowed',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
};
