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
import { appendLogs, containerPrompt, containerShell, httpRequest, runInContainer } from './exec';
import { Out, type ExecSession, type LogStream } from './output';
import type {
  AppContext,
  Behaviors,
  DockerWorld,
  HttpRequest,
  HttpResponse,
  LogLine,
  SimEvent,
} from './types';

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

/**
 * Runs a line typed in the terminal, in the innermost open session. `externals` adds commands to
 * the host shell (the SSH session gives it `exit` and `logout`); container shells have their own.
 */
export function run(
  machine: Machine,
  line: string,
  externals: Record<string, ExternalCommand> = {},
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
      { world, behaviors: machine.behaviors, shell: state, stdin, context },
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

  const result = execute(line, machine.host, { ...externals, docker: dockerCommand });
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

/** Ctrl+C: stops a `logs -f`. */
export function interrupt(machine: Machine): Machine {
  if (!machine.stream) return machine;
  const rest = { ...machine };
  delete rest.stream;
  return rest;
}

/**
 * New lines of a `logs -f` since the last poll, oldest first. A container that stopped is no
 * longer followed; the stream ends when none is left.
 */
export function poll(machine: Machine): { machine: Machine; output: OutputChunk[] } {
  const { stream } = machine;
  if (!stream) return { machine, output: [] };
  const fresh: { line: LogLine; prefix: string }[] = [];
  const sources: LogStream['sources'] = [];
  for (const source of stream.sources) {
    const container = machine.world.containers.find((c) => c.id === source.containerId);
    if (!container) continue;
    for (const line of container.logs.slice(source.printed))
      fresh.push({ line, prefix: source.prefix });
    if (container.state.status === 'running')
      sources.push({ ...source, printed: container.logs.length });
  }
  fresh.sort((a, b) => a.line.time - b.line.time);
  const output: OutputChunk[] = [];
  for (const { line, prefix } of fresh) {
    const text = prefix + formatLogLine(line, stream.timestamps);
    const last = output[output.length - 1];
    if (last?.stream === line.stream) last.text += text;
    else output.push({ stream: line.stream, text });
  }
  const next: Machine = { ...machine, stream: { ...stream, sources } };
  return { machine: sources.length ? next : interrupt(next), output };
}

/** Advances simulated time: apps write their periodic logs. */
export function advanceWorld(world: DockerWorld, behaviors: Behaviors, ms: number): DockerWorld {
  if (ms <= 0) return world;
  const from = world.now;
  const to = from + ms;
  let current: DockerWorld = { ...world, now: to };
  for (const id of current.containers.map((c) => c.id)) {
    const container = current.containers.find((c) => c.id === id);
    const behavior = container?.behavior ? behaviors[container.behavior] : undefined;
    if (!container || !behavior?.onTick || container.state.status !== 'running') continue;
    const pending: Parameters<typeof appendLogs>[1] = [];
    const ctx: AppContext = {
      get world() {
        return current;
      },
      container,
      log(text, stream = 'stdout', time = to) {
        pending.push({ id: container.id, line: { time, stream, text } });
      },
      request(host, port, req) {
        current = appendLogs(current, pending.splice(0));
        const result = httpRequest(current, behaviors, container, host, port, req);
        current = result.world;
        return result.response;
      },
    };
    behavior.onTick(ctx, from, to);
    current = appendLogs(current, pending);
  }
  return current;
}

/** Advances the machine's world and returns the new output of a `logs -f`, if any. */
export function advance(machine: Machine, ms: number): { machine: Machine; output: OutputChunk[] } {
  return poll({ ...machine, world: advanceWorld(machine.world, machine.behaviors, ms) });
}

/**
 * A request from outside the server (the notebook's Browser) to a published port of the host.
 * Returns a null response if nothing listens there.
 */
export function hostRequest(
  machine: Machine,
  port: number,
  req: Omit<HttpRequest, 'from' | 'host'>,
): { machine: Machine; response: HttpResponse | null; events: SimEvent[] } {
  const result = worldRequest(machine.world, machine.behaviors, port, req);
  return {
    machine: { ...machine, world: result.world },
    response: result.response,
    events: result.events,
  };
}

/** `hostRequest` over a world, for callers without a shell (the desktop's Browser). */
export function worldRequest(
  world: DockerWorld,
  behaviors: Behaviors,
  port: number,
  req: Omit<HttpRequest, 'from' | 'host'>,
): { world: DockerWorld; response: HttpResponse | null; events: SimEvent[] } {
  const target = world.containers.find(
    (c) => c.state.status === 'running' && c.config.ports.some((p) => p.hostPort === port),
  );
  if (!target) return { world, response: null, events: [] };
  const binding = target.config.ports.find((p) => p.hostPort === port);
  // The request reaches the container through the published port.
  const result = httpRequest(
    world,
    behaviors,
    target,
    'localhost',
    binding?.containerPort ?? port,
    req,
  );
  return { world: result.world, response: result.response, events: result.events };
}
