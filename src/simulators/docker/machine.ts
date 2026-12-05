/**
 * A machine with Docker: the host shell, the Docker world and the interactive sessions open in
 * the terminal (nested `exec -it` shells, a `logs -f` that keeps printing).
 * Pure: every function returns a new `Machine`. The UI keeps the latest one and feeds it time.
 */
import {
  execute,
  promptText,
  type ExternalCommand,
  type OutputChunk,
  type ShellState,
} from '../shell';
import { formatLogLine } from './commands';
import { docker } from './docker';
import { advanceWorldEvents } from './clock';
import { stopAttached } from './compose-lifecycle';
import { stopPlan } from './daemon';
import { containerPrompt, containerShell, runInContainer } from './exec';
import { dmesg, hostCurl, publishedRequest, type PublishedRequest } from './host';
import { Out, type ExecSession, type LogStream } from './output';
import type { Behaviors, DockerWorld, HttpResponse, LogLine, SimEvent } from './types';

export interface Machine {
  host: ShellState;
  world: DockerWorld;
  behaviors: Behaviors;
  /** Open `exec -it` shells; the last one receives the lines. */
  sessions: { session: ExecSession; state: ShellState }[];
  /** A `logs -f` holding the terminal until Ctrl+C. */
  stream?: LogStream;
}

export interface RunResult {
  machine: Machine;
  output: OutputChunk[];
  exitCode: number;
  clear: boolean;
  events: SimEvent[];
}

export function createMachine(host: ShellState, world: DockerWorld, behaviors: Behaviors): Machine {
  return { host, world, behaviors, sessions: [] };
}

export function prompt(machine: Machine): string {
  const top = machine.sessions[machine.sessions.length - 1];
  return top ? containerPrompt(top.session, top.state) : promptText(machine.host);
}

/** True while a `logs -f` is printing: the terminal does not take new lines. */
export const isStreaming = (machine: Machine): boolean => machine.stream !== undefined;

export interface RunOptions {
  /**
   * false when no terminal is attached: `ssh prod-01 <command>` allocates none, so programs that
   * draw for a terminal (Compose's progress) print plain lines. Default: true.
   */
  tty?: boolean;
}

/**
 * Runs a line typed in the terminal, in the innermost open session. `externals` adds commands to
 * the host shell (the SSH session gives it `exit` and `logout`); container shells have their own.
 */
export function run(
  machine: Machine,
  line: string,
  externals: Record<string, ExternalCommand> = {},
  options: RunOptions = {},
): RunResult {
  const top = machine.sessions[machine.sessions.length - 1];
  if (top) return runNested(machine, top, line);

  let world = machine.world;
  let stream: LogStream | undefined;
  let session: ExecSession | undefined;
  const events: SimEvent[] = [];

  const dockerCommand: ExternalCommand = (args, stdin, state, context) => {
    const out = new Out(world);
    const exitCode = docker(
      args,
      {
        world,
        behaviors: machine.behaviors,
        shell: state,
        stdin,
        context,
        tty: options.tty ?? true,
      },
      out,
    );
    world = out.world;
    events.push({
      type: 'command.executed',
      raw: ['docker', ...args].join(' '),
      argv: ['docker', ...args],
      exitCode,
      cwd: state.cwd,
    });
    events.push(...out.events);
    if (out.stream) stream = out.stream;
    if (out.session) session = out.session;
    return { state, stdout: '', stderr: '', exitCode, output: out.chunks };
  };

  const curl = hostCurl(
    () => world,
    (w) => {
      world = w;
    },
    machine.behaviors,
    events,
  );
  const result = execute(line, machine.host, {
    curl,
    dmesg,
    ...externals,
    docker: dockerCommand,
  });
  const next: Machine = { ...machine, host: result.state, world };
  if (stream) next.stream = stream;
  if (session) {
    const state = containerShell(world, session);
    if (state) next.sessions = [...machine.sessions, { session, state }];
  }
  return {
    machine: next,
    output: result.output ?? [],
    exitCode: result.exitCode,
    clear: result.clear ?? false,
    events,
  };
}

function runNested(machine: Machine, top: Machine['sessions'][number], line: string): RunResult {
  const result = runInContainer(machine.world, machine.behaviors, top.session, top.state, line);
  const sessions = machine.sessions.slice(0, -1);
  if (!result.exited) sessions.push({ session: top.session, state: result.state });
  const clear = result.clear ?? false;
  return {
    machine: { ...machine, world: result.world, sessions },
    output: result.output,
    exitCode: result.exitCode,
    clear,
    events: result.events,
  };
}

/**
 * Ctrl+C on what holds the terminal. A `logs -f` just stops. A `docker run` without `-d`
 * passes SIGINT to its container's process (the app exits as it does on a stop signal) and
 * keeps the terminal until the container stops. A `docker compose up` without `-d` stops the
 * project's containers; its lines come at the next poll.
 */
export function interrupt(machine: Machine): Machine {
  const { stream } = machine;
  if (!stream) return machine;
  if (stream.closing) return machine;
  if (stream.attached) {
    const id = stream.attached;
    const c = machine.world.containers.find((x) => x.id === id);
    if (!c || c.state.status !== 'running') return endStream(machine);
    const plan = stopPlan(machine.behaviors, c);
    const at = machine.world.now + plan.after;
    const world: DockerWorld = {
      ...machine.world,
      containers: machine.world.containers.map((x) =>
        x.id === id && x.process && (x.process.exit === undefined || x.process.exit.at > at)
          ? { ...x, process: { ...x.process, exit: { at, code: plan.exitCode } } }
          : x,
      ),
    };
    return { ...machine, world };
  }
  if (stream.compose) {
    const stopped = stopAttached(machine.world, machine.behaviors, stream.compose);
    return {
      ...machine,
      world: stopped.world,
      stream: { ...stream, sources: [], closing: stopped.output },
    };
  }
  return endStream(machine);
}

function endStream(machine: Machine): Machine {
  const rest = { ...machine };
  delete rest.stream;
  return rest;
}

/**
 * New lines of what holds the terminal since the last poll, oldest first. A container that
 * stopped is no longer followed and the stream ends when none is left. Attached to a Compose
 * project, a container that exits gets Compose's `exited with code N` line, and one that is
 * restarting keeps being followed.
 */
export function poll(machine: Machine): { machine: Machine; output: OutputChunk[] } {
  const { stream } = machine;
  if (!stream) return { machine, output: [] };
  if (stream.closing) return { machine: endStream(machine), output: stream.closing };
  const fresh: { line: LogLine; prefix: string }[] = [];
  const sources: LogStream['sources'] = [];
  const exited: string[] = [];
  for (const source of stream.sources) {
    const container = machine.world.containers.find((c) => c.id === source.containerId);
    if (!container) continue;
    for (const line of container.logs.slice(source.printed))
      fresh.push({ line, prefix: source.prefix });
    const status = container.state.status;
    if (status === 'running' || (stream.compose && status === 'restarting'))
      sources.push({ ...source, printed: container.logs.length });
    else if (stream.compose) {
      // TODO(reference): Compose's line when an attached container exits.
      exited.push(`${container.name} exited with code ${container.state.exitCode}\n`);
    }
  }
  fresh.sort((a, b) => a.line.time - b.line.time);
  const output: OutputChunk[] = [];
  const push = (chunk: OutputChunk) => {
    const last = output[output.length - 1];
    if (last?.stream === chunk.stream) last.text += chunk.text;
    else output.push({ ...chunk });
  };
  for (const { line, prefix } of fresh) {
    push({ stream: line.stream, text: prefix + formatLogLine(line, stream.timestamps) });
  }
  for (const text of exited) push({ stream: 'stdout', text });
  const next: Machine = { ...machine, stream: { ...stream, sources } };
  return { machine: sources.length ? next : endStream(next), output };
}

export { advanceWorld, advanceWorldEvents } from './clock';

/**
 * Advances the machine's world and returns the new output of what holds the terminal, if any,
 * and what happened by itself (an OOM kill, a restart by policy…).
 */
export function advance(
  machine: Machine,
  ms: number,
): { machine: Machine; output: OutputChunk[]; events: SimEvent[] } {
  const advanced = advanceWorldEvents(machine.world, machine.behaviors, ms);
  return { ...poll({ ...machine, world: advanced.world }), events: advanced.events };
}

/**
 * A request from outside the server (the notebook's Browser) to a published port of the host.
 * Returns a null response if the connection is refused.
 */
export function hostRequest(
  machine: Machine,
  port: number,
  req: PublishedRequest,
): { machine: Machine; response: HttpResponse | null; events: SimEvent[] } {
  const result = worldRequest(machine.world, machine.behaviors, port, req);
  return {
    machine: { ...machine, world: result.world },
    response: result.response,
    events: result.events,
  };
}

/**
 * `hostRequest` over a world, for callers without a shell (the desktop's Browser): only ports
 * published on every address answer (not those on `127.0.0.1`), and only if the container's app
 * listens on the target port.
 */
export function worldRequest(
  world: DockerWorld,
  behaviors: Behaviors,
  port: number,
  req: PublishedRequest,
): { world: DockerWorld; response: HttpResponse | null; events: SimEvent[] } {
  const result = publishedRequest(
    world,
    behaviors,
    port,
    { ...req, host: req.host ?? (port === 80 ? 'localhost' : `localhost:${port}`) },
    'outside',
  );
  return { world: result.world, response: result.response, events: result.events };
}
