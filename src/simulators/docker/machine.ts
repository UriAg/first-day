/**
 * A machine with Docker: the host shell, the Docker world and the interactive sessions open in
 * the terminal (nested `exec -it` shells, a `logs -f` that keeps printing).
 * Pure: every function returns a new `Machine`. The UI keeps the latest one and feeds it time.
 */
import {
  byteLength,
  execute,
  promptText,
  simulatorMessage,
  type AskInfo,
  type ExternalCommand,
  type MeasuredLine,
  type OutputChunk,
  type ShellState,
} from '../shell';
import { git } from '../git';
import type { BuildHooks } from './build';
import { formatLogLine } from './commands';
import { docker } from './docker';
import { advanceWorldEvents } from './clock';
import { stopAttached } from './compose-lifecycle';
import { exitContainer, stopPlan } from './daemon';
import { containerPrompt, containerShell, runInContainer } from './exec';
import { dmesg, hostCurl, publishedRequest, type PublishedRequest } from './host';
import { stepWait } from './compose-wait';
import { dfCommand } from './df';
import { hostTools, UNAVAILABLE, UNMODELED_PATHS, withKernLog, withoutKernLog } from './hosttools';
import { syncLogs, withDockerTree, withHostFiles, withoutDockerTree } from './disk';
import { logDiskBytes, writtenBy } from './logs';
import { diskWaitStarted } from './mysql';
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
  /** What the chapter says `RUN` steps do in `docker build`. */
  hooks?: BuildHooks;
  /**
   * A command asked a `[y/N]` question on the terminal (`docker volume prune`): the next line
   * typed is its answer, not a command.
   */
  pending?: { line: string; item: number; ask: AskInfo };
}

export interface RunResult {
  machine: Machine;
  output: OutputChunk[];
  exitCode: number;
  clear: boolean;
  events: SimEvent[];
}

export function createMachine(
  host: ShellState,
  world: DockerWorld,
  behaviors: Behaviors,
  hooks?: BuildHooks,
): Machine {
  return { host, world, behaviors, sessions: [], ...(hooks ? { hooks } : {}) };
}

export function prompt(machine: Machine): string {
  // The question is already on screen: the answer is typed right after it.
  if (machine.pending) return '';
  const top = machine.sessions[machine.sessions.length - 1];
  return top ? containerPrompt(top.session, top.state) : promptText(machine.host);
}

/** The question waiting for an answer, if any (the engine's guards can look at it). */
export const pendingQuestion = (machine: Machine): AskInfo | undefined => machine.pending?.ask;

/** Ctrl+C or Ctrl+D at a question: the command ends without an answer. TODO(reference): the CLI's exact output and code. */
export function cancelQuestion(machine: Machine): Machine {
  if (!machine.pending) return machine;
  const rest = { ...machine };
  delete rest.pending;
  return { ...rest, host: { ...rest.host, lastExit: 130 } };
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
  if (top && !machine.pending) return runNested(machine, top, line);
  const tty = options.tty ?? true;
  const asking = machine.pending;

  // The host's files may have changed since the last line (a chapter wrote one): the disk
  // follows them.
  let world = withHostFiles(machine.world, machine.host.fs);
  let stream: LogStream | undefined;
  let session: ExecSession | undefined;
  const events: SimEvent[] = [];

  // What the line did by hand to a container's log (in Docker's folders) reaches the daemon
  // before anything else asks it.
  const sync = (state: ShellState) => {
    const synced = syncLogs(world, state.fs);
    world = synced.world;
    events.push(...synced.events);
  };

  const dockerCommand: ExternalCommand = (args, stdin, state, context) => {
    sync(state);
    const out = new Out(world);
    const exitCode = docker(
      args,
      {
        world,
        behaviors: machine.behaviors,
        shell: state,
        stdin,
        context,
        tty,
        ...(machine.hooks ? { hooks: machine.hooks } : {}),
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
    // Docker's folders follow what the command changed.
    const fs = withDockerTree(withoutDockerTree(out.fs ?? state.fs, world), world);
    return {
      state: { ...state, fs },
      stdout: '',
      stderr: '',
      exitCode,
      output: out.chunks,
      ...(out.asked ? { asked: out.asked } : {}),
    };
  };

  const curl = hostCurl(
    () => world,
    (w) => {
      world = w;
    },
    machine.behaviors,
    events,
  );
  // git works on the host's working copies: files in the shell's filesystem, history in the world.
  const gitCommand: ExternalCommand = (args, _stdin, state, context) => {
    const result = git(args, state, world.git, world.now, context.stdoutIsTTY);
    if (result.git) world = { ...world, git: result.git };
    return {
      state: { ...state, fs: result.fs },
      stdout: '',
      stderr: '',
      exitCode: result.exitCode,
      output: result.output,
    };
  };
  const df = dfCommand(() => world, events);
  const dfSynced: ExternalCommand = (args, stdin, state, context) => {
    sync(state);
    return df(args, stdin, state, context);
  };
  const tools = hostTools(() => world, machine.behaviors, events);
  const host: ShellState = {
    ...machine.host,
    now: world.now,
    fs: withKernLog(withDockerTree(machine.host.fs, world), world, machine.host.host),
    ...(world.kernel
      ? { unmodeled: { paths: UNMODELED_PATHS, message: UNAVAILABLE('{path}') } }
      : {}),
  };
  const result = execute(
    asking ? asking.line : line,
    host,
    { curl, dmesg, df: dfSynced, git: gitCommand, ...tools, ...externals, docker: dockerCommand },
    // Without a terminal (`ssh host cmd`) the commands learn it from `env.tty`: the shell's own
    // context keeps telling a pipe from the screen.
    asking ? { resume: { item: asking.item, answer: line } } : {},
  );
  sync(result.state);
  const hostFs = withoutKernLog(withoutDockerTree(result.state.fs, world), world);
  world = withHostFiles(world, hostFs);
  events.push(...measuredLogs(world, result.output ?? [], result.measured));
  events.push(...diskWaitStarted(machine.world, world));
  const after: ShellState = { ...result.state, fs: hostFs, now: world.now };
  // The paths the simulator does not model are this line's: the shell's state does not keep them.
  if (!machine.host.unmodeled) delete after.unmodeled;
  let next: Machine = {
    ...machine,
    host: after,
    world,
  };
  delete next.pending;
  if (stream) next.stream = stream;
  let output = result.output ?? [];
  let exitCode = result.exitCode;
  if (result.pending) {
    if (tty) next.pending = { line: asking ? asking.line : line, ...result.pending };
    else {
      // A one-shot `ssh host docker volume prune`: answering through it is not simulated.
      output = [
        ...output,
        {
          stream: 'stderr',
          text: simulatorMessage(
            'contestar una pregunta [y/N] por ssh de una sola vez todavía no está disponible: conectate con ssh y corré el comando ahí',
          ),
        },
      ];
      exitCode = 1;
      next.host = { ...next.host, lastExit: 1 };
    }
  }
  if (next.stream?.wait && options.tty === false) {
    // Without a terminal (a one-shot `ssh host docker compose up --wait`) the command just takes
    // its time: the wait runs to its end here, and its lines come at their moments.
    const drained = drainWait(next);
    next = drained.machine;
    output = [...output, ...drained.output];
    exitCode = drained.exitCode;
    events.push(...drained.events);
  }
  if (session) {
    const state = containerShell(world, session, next.host.fs);
    if (state) next.sessions = [...machine.sessions, { session, state }];
  }
  return {
    machine: next,
    output: onScreen(output),
    exitCode,
    clear: result.clear ?? false,
    events,
  };
}

/**
 * Lines of `du` or `ls -l` that reached the screen showing the size of a container's folder
 * under `/var/lib/docker/containers` (`seen: 'folder'`) or of its `-json.log` (`seen: 'log'`):
 * the log was measured (the Map's gauges). The tools say which path each line is of, so it
 * does not matter how the user wrote it (relative to the current folder, `.`, through `sh -c`)
 * or what unit or depth they asked for; a line sent to a file was not seen.
 */
function measuredLogs(
  world: DockerWorld,
  output: OutputChunk[],
  measured: MeasuredLine[] = [],
): SimEvent[] {
  const screen = new Set(
    output
      .filter((c) => c.stream === 'stdout')
      .map((c) => c.text)
      .join('')
      .split('\n'),
  );
  const events: SimEvent[] = [];
  const seen = new Set<string>();
  for (const note of measured) {
    if (!screen.has(note.line)) continue;
    const match =
      /^\/var\/lib\/docker\/containers\/([0-9a-f]{64})(?:\/([0-9a-f]{64})-json\.log)?$/.exec(
        note.path,
      );
    if (!match || (match[2] !== undefined && match[2] !== match[1])) continue;
    const c = world.containers.find((x) => x.id === match[1]);
    const part = match[2] === undefined ? 'folder' : 'log';
    if (!c || seen.has(`${c.id}/${part}`)) continue;
    seen.add(`${c.id}/${part}`);
    events.push({
      type: 'disk.log-measured',
      id: c.id,
      name: c.name,
      bytes: logDiskBytes(c),
      seen: part,
    });
  }
  return events;
}

function runNested(machine: Machine, top: Machine['sessions'][number], line: string): RunResult {
  const result = runInContainer(machine.world, machine.behaviors, top.session, top.state, line, {
    host: machine.host.fs,
  });
  const sessions = machine.sessions.slice(0, -1);
  if (!result.exited) sessions.push({ session: top.session, state: result.state });
  const clear = result.clear ?? false;
  let world = result.world;
  const events = [...result.events];
  if (result.exited && top.session.main) {
    // The shell was the container's process: the container exits with it.
    const exited = exitContainer(world, top.session.containerId, result.exitCode);
    world = exited.world;
    events.push(...exited.events);
  }
  return {
    machine: {
      ...machine,
      world,
      sessions,
      ...(result.host ? { host: { ...machine.host, fs: result.host } } : {}),
    },
    output: onScreen(result.output),
    exitCode: result.exitCode,
    clear,
    events,
  };
}

/** Lines of a stand-in output a screen shows before and after the simulator's note (D241). */
const SCREEN_HEAD = 12;
const SCREEN_TAIL = 3;

/**
 * What reaches the screen of a stand-in output (a 46 MB dump printed without `>`): its first and
 * last lines, with a `simulador:` note between them that says how much scrolled by. A real
 * terminal would print it all (docs/architecture/simplifications.md).
 */
function onScreen(output: OutputChunk[]): OutputChunk[] {
  return output.map((chunk) => {
    // A stand-in is a chunk whose real size is more than its text (a dump's rows).
    if (chunk.stream !== 'stdout' || chunk.bytes === undefined) return chunk;
    if (chunk.bytes <= byteLength(chunk.text)) return chunk;
    const lines = chunk.text.replace(/\r?\n$/, '').split(/\r?\n/);
    if (lines.length <= SCREEN_HEAD + SCREEN_TAIL) return chunk;
    const size = Math.max(1, Math.round(chunk.bytes / 1024 ** 2));
    const what = chunk.text.includes('-- MySQL dump') ? 'SQL' : 'datos';
    const text =
      [...lines.slice(0, SCREEN_HEAD), ''].join('\n') +
      simulatorMessage(
        `(…${size} MB de ${what} en pantalla: se muestran el principio y el final…)`,
      ) +
      [...lines.slice(-SCREEN_TAIL), ''].join('\n');
    const shown: OutputChunk = { stream: 'stdout', text };
    if (chunk.at !== undefined) shown.at = chunk.at;
    return shown;
  });
}

/**
 * Ctrl+C on what holds the terminal. A `logs -f` just stops. A `docker run` without `-d`
 * passes SIGINT to its container's process (the app exits as it does on a stop signal) and
 * keeps the terminal until the container stops. A `docker compose up` without `-d` stops the
 * project's containers; its lines come at the next poll.
 */
export function interrupt(machine: Machine): Machine {
  if (machine.pending) return cancelQuestion(machine);
  const { stream } = machine;
  if (!stream) return machine;
  if (stream.closing) return machine;
  if (stream.wait) {
    // Compose stops waiting and exits 130; the containers stay as they are (act4-41).
    const ended = endStream(machine);
    return { ...ended, host: { ...ended.host, lastExit: 130 } };
  }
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
  if (stream.wait) {
    const step = stepWait(machine.world, stream.wait);
    const output = step.output.map(({ stream: s, text }) => ({ stream: s, text }));
    if (step.state.exitCode === undefined) {
      return { machine: { ...machine, stream: { ...stream, wait: step.state } }, output };
    }
    // The command ends: `$?` is its exit code.
    const ended = endStream(machine);
    return {
      machine: { ...ended, host: { ...ended.host, lastExit: step.state.exitCode } },
      output,
    };
  }
  const fresh: { line: LogLine; prefix: string }[] = [];
  const sources: LogStream['sources'] = [];
  const exited: string[] = [];
  for (const source of stream.sources) {
    const container = machine.world.containers.find((c) => c.id === source.containerId);
    if (!container) continue;
    const written = writtenBy(container, machine.world.now);
    for (const line of written.slice(source.printed)) fresh.push({ line, prefix: source.prefix });
    const status = container.state.status;
    if (status === 'running' || (stream.compose && status === 'restarting'))
      sources.push({ ...source, printed: written.length });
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
  return {
    world: result.world,
    response: result.response,
    events: [...result.events, ...diskWaitStarted(world, result.world)],
  };
}

/** Longest a wait without a terminal is followed (Compose would wait forever). */
const DRAIN_LIMIT = 15 * 60 * 1000;
const DRAIN_STEP = 250;

/** Runs a `compose up --wait` stream to its end, advancing the world. */
function drainWait(machine: Machine): {
  machine: Machine;
  output: OutputChunk[];
  exitCode: number;
  events: SimEvent[];
} {
  let current = machine;
  const output: OutputChunk[] = [];
  const events: SimEvent[] = [];
  const start = machine.world.now;
  while (current.stream?.wait && current.world.now - start < DRAIN_LIMIT) {
    const advanced = advanceWorldEvents(current.world, current.behaviors, DRAIN_STEP);
    events.push(...advanced.events);
    const polled = poll({ ...current, world: advanced.world });
    for (const chunk of polled.output) output.push({ ...chunk, at: advanced.world.now });
    current = polled.machine;
  }
  return { machine: current, output, exitCode: current.host.lastExit ?? 0, events };
}

/** What a Compose command would do to one service's container (see `composePlan`). */
export interface ComposePlanStep {
  project: string;
  service: string;
  /** The container's name after the command. */
  name: string;
  action: 'create' | 'recreate' | 'start' | 'restart' | 'remove';
  /** The image the container has after the command (a removed one: the one it had). */
  image: string;
}

const PROJECT_LABEL = 'com.docker.compose.project';
const SERVICE_LABEL = 'com.docker.compose.service';

/**
 * What `line` would do to the Compose services' containers, without doing it: the line runs on a
 * copy of the machine (`run` is pure) and the containers before and after are compared. A
 * container kept as it was is not listed. For guards that must stop a command before it runs
 * (M8.2: an `up` whose plan would recreate `db` or `redis` with a `logging` block).
 */
export function composePlan(machine: Machine, line: string): ComposePlanStep[] {
  const after = run(machine, line, {}, { tty: false }).machine.world;
  const before = machine.world.containers.filter((c) => c.config.labels[PROJECT_LABEL]);
  const steps: ComposePlanStep[] = [];
  const key = (c: { config: { labels: Record<string, string> } }) =>
    `${c.config.labels[PROJECT_LABEL] ?? ''}/${c.config.labels[SERVICE_LABEL] ?? ''}`;
  const live = (status: string) => status === 'running' || status === 'restarting';
  for (const c of after.containers) {
    const project = c.config.labels[PROJECT_LABEL];
    const service = c.config.labels[SERVICE_LABEL];
    if (!project || !service) continue;
    const same = before.find((b) => b.id === c.id);
    const step = { project, service, name: c.name, image: c.image };
    if (same) {
      // A job that ends on its own while the command runs is not the command's doing.
      if (!live(same.state.status) && live(c.state.status))
        steps.push({ ...step, action: 'start' });
      // A policy restart on the way (its RestartCount went up) is not the command's either.
      else if (
        live(same.state.status) &&
        c.state.startedAt !== same.state.startedAt &&
        c.state.restartCount <= same.state.restartCount
      )
        steps.push({ ...step, action: 'restart' });
      continue;
    }
    const replaced = before.some(
      (b) => key(b) === key(c) && !after.containers.some((a) => a.id === b.id),
    );
    steps.push({ ...step, action: replaced ? 'recreate' : 'create' });
  }
  for (const b of before) {
    if (after.containers.some((a) => a.id === b.id)) continue;
    if (after.containers.some((a) => key(a) === key(b))) continue;
    steps.push({
      project: b.config.labels[PROJECT_LABEL] ?? '',
      service: b.config.labels[SERVICE_LABEL] ?? '',
      name: b.name,
      image: b.image,
      action: 'remove',
    });
  }
  return steps;
}
