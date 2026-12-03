/**
 * `docker exec`, shells inside containers and HTTP between containers (`curl`).
 * The container shell reuses the generic shell over the image's root filesystem.
 */
import {
  createFS,
  createShell,
  execute,
  simulatorMessage,
  type ExternalCommand,
  type ShellState,
} from '../shell';
import { flagBool, flagValue, flagValues, parseFlags, type CommandSpec } from './args';
import { shortId } from './format';
import type { DockerCommand, ExecSession } from './output';
import type {
  AppContext,
  Behaviors,
  Container,
  DockerWorld,
  HttpRequest,
  HttpResponse,
  SimEvent,
} from './types';
import { imageOf, resolveHost } from './world';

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

export function containerShell(world: DockerWorld, session: ExecSession): ShellState | undefined {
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
  return createShell({
    user: session.user,
    host: shortId(container.id),
    home,
    cwd: session.workdir,
    fs: createFS(rootfs.files, [...(rootfs.dirs ?? []), session.workdir], rootfs.meta),
    env: { HOME: home, ...env },
  });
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
  output: { stream: 'stdout' | 'stderr'; text: string }[];
  exitCode: number;
  events: SimEvent[];
  /** The line ran `exit`: the session ends. */
  exited?: boolean;
  clear?: boolean;
}

/**
 * Runs a shell line inside a container: the generic shell over the image filesystem, with `curl`
 * and `exit` as externals. Only the binaries the image has can run.
 */
export function runInContainer(
  world: DockerWorld,
  behaviors: Behaviors,
  session: ExecSession,
  state: ShellState,
  line: string,
): ContainerRun & { state: ShellState } {
  let current = world;
  const events: SimEvent[] = [];
  let exited = false;
  const container = world.containers.find((c) => c.id === session.containerId);
  const binaries = new Set(container ? (imageOf(world, container)?.rootfs.binaries ?? []) : []);

  const externals: Record<string, ExternalCommand> = {
    curl: (args, _stdin, shellState) => {
      const self = current.containers.find((c) => c.id === session.containerId);
      if (!self || !binaries.has('curl')) {
        return { state: shellState, stdout: '', stderr: 'sh: curl: not found\n', exitCode: 127 };
      }
      const result = curl(current, behaviors, self, args);
      current = result.world;
      events.push(...result.events);
      return {
        state: shellState,
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
      };
    },
    exit: (args, _stdin, shellState) => {
      exited = true;
      const code = Number.parseInt(args[0] ?? '0', 10);
      return { state: shellState, stdout: '', stderr: '', exitCode: Number.isNaN(code) ? 0 : code };
    },
  };

  const result = execute(line, state, externals);
  return {
    world: current,
    state: result.state,
    output: result.output ?? [],
    exitCode: result.exitCode,
    events,
    ...(exited ? { exited } : {}),
    ...(result.clear ? { clear: true } : {}),
  };
}

/** argv → a shell line, quoting each word so the generic shell sees the same argv. */
function quoteArgv(argv: string[]): string {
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
    out.out(
      simulatorMessage(
        `la ayuda completa de 'docker exec' todavía no está disponible. El Manual de Primer Día explica cada comando`,
      ),
    );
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
  if (tty && !env.context.stdinIsTTY) {
    out.err('the input device is not a TTY\n');
    return 1;
  }

  const image = imageOf(world, container);
  const binaries = new Set(image?.rootfs.binaries ?? []);
  const program = argv[0] ?? '';
  const name = program.slice(program.lastIndexOf('/') + 1);
  if (!binaries.has(name)) {
    // TODO(reference): exit code of the CLI for this error (126 or 127 depending on the version).
    out.err(
      `OCI runtime exec failed: exec failed: unable to start container process: exec: "${program}": executable file not found in $PATH: unknown\n`,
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
  const state = containerShell(world, session);
  if (!state) return 1;

  if (SHELLS.has(program)) {
    const cIndex = argv.indexOf('-c');
    if (cIndex !== -1) {
      return runLine(argv[cIndex + 1] ?? '');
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

  function runLine(line: string): number {
    const result = runInContainer(out.world, env.behaviors, session, state as ShellState, line);
    out.world = result.world;
    out.events.push(...result.events);
    for (const chunk of result.output) out.write(chunk.stream, chunk.text);
    return result.exitCode;
  }
};

// --- HTTP between containers ---

export interface HttpResult {
  world: DockerWorld;
  response: HttpResponse | null;
  /** curl's error when there is no response. */
  error?: string;
  events: SimEvent[];
}

/** One HTTP request from a container to `host:port`, through the target's behavior. */
export function httpRequest(
  world: DockerWorld,
  behaviors: Behaviors,
  from: Container,
  host: string,
  port: number,
  req: Omit<HttpRequest, 'from' | 'host'>,
  depth = 0,
): HttpResult {
  const target = resolveHost(world, from, host);
  if (!target)
    return {
      world,
      response: null,
      error: `curl: (6) Could not resolve host: ${host}`,
      events: [],
    };
  const behavior = target.behavior ? behaviors[target.behavior] : undefined;
  if (!behavior?.onHttp || !(behavior.listens ?? []).includes(port) || depth > 5) {
    return {
      world,
      response: null,
      error: `curl: (7) Failed to connect to ${host} port ${port} after 0 ms: Couldn't connect to server`,
      events: [],
    };
  }

  let current = world;
  const events: SimEvent[] = [];
  const pending: {
    id: string;
    line: { time: number; stream: 'stdout' | 'stderr'; text: string };
  }[] = [];
  const ctx: AppContext = {
    get world() {
      return current;
    },
    container: target,
    log(text, stream = 'stdout', time = current.now) {
      pending.push({ id: target.id, line: { time, stream, text } });
    },
    request(h, p, r) {
      flush();
      const inner = httpRequest(current, behaviors, target, h, p, r, depth + 1);
      current = inner.world;
      events.push(...inner.events);
      return inner.response;
    },
  };
  function flush() {
    if (!pending.length) return;
    current = appendLogs(current, pending.splice(0));
  }
  const response = behavior.onHttp(ctx, {
    ...req,
    host: port === 80 ? host : `${host}:${port}`,
    from: from.name,
  });
  flush();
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
  return {
    ...world,
    containers: world.containers.map((c) => {
      const mine = lines.filter((l) => l.id === c.id).map((l) => l.line);
      return mine.length ? { ...c, logs: [...c.logs, ...mine] } : c;
    }),
  };
}

const CURL_KNOWN = new Set([
  '-s',
  '--silent',
  '-f',
  '--fail',
  '-i',
  '--include',
  '-S',
  '--show-error',
  '-sS',
  '-sf',
  '-fs',
  '-fsS',
  '-sSf',
  '-L',
  '--location',
  '-v',
  '-X',
  '--request',
  '-I',
  '--head',
  '-H',
  '--header',
  '-d',
  '--data',
  '-o',
  '--output',
  '-w',
  '--write-out',
  '-m',
  '--max-time',
]);

/** The part of curl the missions use: GET, -s, -f, -i, -S, -L. */
function curl(world: DockerWorld, behaviors: Behaviors, from: Container, args: string[]) {
  let silent = false;
  let fail = false;
  let include = false;
  let showError = false;
  let url: string | undefined;
  for (const arg of args) {
    if (arg.startsWith('-') && arg.length > 1) {
      if (!CURL_KNOWN.has(arg) && !/^-[sfiSL]+$/.test(arg)) {
        return {
          world,
          stdout: '',
          stderr: `curl: option ${arg}: is unknown\ncurl: try 'curl --help' or 'curl --manual' for more information\n`,
          exitCode: 2,
          events: [],
        };
      }
      if (/^-[sfiSL]+$/.test(arg)) {
        silent ||= arg.includes('s');
        fail ||= arg.includes('f');
        include ||= arg.includes('i');
        showError ||= arg.includes('S');
        continue;
      }
      if (['--silent'].includes(arg)) silent = true;
      else if (['--fail'].includes(arg)) fail = true;
      else if (['--include'].includes(arg)) include = true;
      else if (['--show-error'].includes(arg)) showError = true;
      else if (arg !== '--location') {
        return {
          world,
          stdout: '',
          stderr: simulatorMessage(`curl ${arg} todavía no está disponible en este escenario`),
          exitCode: 2,
          events: [],
        };
      }
      continue;
    }
    url = arg;
  }
  if (url === undefined) {
    return {
      world,
      stdout: '',
      stderr: "curl: try 'curl --help' or 'curl --manual' for more information\n",
      exitCode: 2,
      events: [],
    };
  }
  const match = /^(?:(https?):\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/.exec(url);
  if (!match) {
    return {
      world,
      stdout: '',
      stderr: `curl: (3) URL rejected: Malformed input to a URL function\n`,
      exitCode: 3,
      events: [],
    };
  }
  const [, scheme = 'http', host = '', portText, path = '/'] = match;
  if (scheme === 'https') {
    return {
      world,
      stdout: '',
      stderr: simulatorMessage(
        'https entre contenedores todavía no está disponible en este escenario; usá http',
      ),
      exitCode: 2,
      events: [],
    };
  }
  const port = portText ? Number(portText) : 80;
  const result = httpRequest(world, behaviors, from, host, port, { method: 'GET', path });
  const quietErrors = silent && !showError;
  if (!result.response) {
    const code = result.error?.startsWith('curl: (6)') ? 6 : 7;
    return {
      world: result.world,
      stdout: '',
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
  if (include) {
    stdout += `HTTP/1.1 ${response.status} ${REASONS[response.status] ?? ''}\r\n`;
    for (const [k, v] of Object.entries(response.headers ?? {})) stdout += `${k}: ${v}\r\n`;
    stdout += '\r\n';
  }
  stdout += response.body;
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
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
};
