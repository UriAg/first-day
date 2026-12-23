/**
 * Line execution: pipes, `&&`, `;`, builtins and external commands. All pure: `execute`
 * never mutates the given state; it returns a new one.
 */
import { cat } from './builtins/cat';
import { cd, clear, echo, help, history, hostname, pwd, whoami } from './builtins/basic';
import { env, exportBuiltin, printenv, unset } from './builtins/env';
import { grep } from './builtins/grep';
import { head, tail } from './builtins/headtail';
import { date, rm, wc } from './builtins/files';
import { du } from './builtins/du';
import { ls } from './builtins/ls';
import { truncate } from './builtins/truncate';
import { Io, simulatorMessage, type Builtin, type CommandContext } from './command';
import { expandWord, expandWords, type Substitute } from './expand';
import {
  FS_ERROR_TEXT,
  byteLength,
  canAccess,
  lookup,
  nodeAt,
  normalizePath,
  parentPath,
  sizeOf,
  without,
  writeFile,
} from './fs';
import { parse, type Pipeline, type SimpleCommand, type Word } from './tokenizer';
import type {
  EditRequest,
  AskInfo,
  ExternalCommand,
  FsNode,
  MeasuredLine,
  NodeMeta,
  PendingInput,
  ShellResult,
  ShellState,
  VirtualFS,
} from './types';

const BUILTINS = new Map<string, Builtin>([
  ['cd', cd],
  ['pwd', pwd],
  ['ls', ls],
  ['cat', cat],
  ['grep', grep],
  ['head', head],
  ['tail', tail],
  ['echo', echo],
  ['whoami', whoami],
  ['printenv', printenv],
  ['env', env],
  ['hostname', hostname],
  ['clear', clear],
  ['history', history],
  ['help', help],
  ['export', exportBuiltin],
  ['unset', unset],
  ['rm', rm],
  ['wc', wc],
  ['date', date],
  ['du', du],
  ['truncate', truncate],
]);

/** Text editors: all open the terminal's nano-like editor. */
const EDITORS = new Set(['nano', 'vi', 'vim']);

/** Names of the builtins, for Tab completion. */
export const BUILTIN_NAMES: readonly string[] = [...BUILTINS.keys()];

/**
 * Commands that exist on a real server but the simulator does not implement. Answering
 * "command not found" would teach something false, so they get their own message.
 */
const NOT_SIMULATED = new Set([
  'alias',
  'apt',
  'apt-get',
  'awk',
  'bash',
  'chmod',
  'chown',
  'cp',
  'curl',
  'cut',
  'df',
  'diff',
  'exit',
  'file',
  'find',
  'free',
  'git',
  'id',
  'journalctl',
  'kill',
  'less',
  'ln',
  'logout',
  'man',
  'mkdir',
  'more',
  'mv',
  'nano',
  'ping',
  'ps',
  'rmdir',
  'sed',
  'sh',
  'sleep',
  'sort',
  'source',
  'ssh',
  'stat',
  'su',
  'sudo',
  'systemctl',
  'tee',
  'top',
  'touch',
  'tr',
  'type',
  'uname',
  'uniq',
  'vi',
  'vim',
  'wget',
  'which',
  'xargs',
]);

export interface CreateShellOptions {
  user: string;
  host: string;
  home: string;
  cwd?: string;
  fs: VirtualFS;
  env?: Record<string, string>;
  notFound?: ShellState['notFound'];
}

/** Builds the initial state of a session, like a login: starts in home unless another cwd is given. */
export function createShell(opts: CreateShellOptions): ShellState {
  const cwd = normalizePath(opts.cwd ?? opts.home);
  return {
    user: opts.user,
    host: opts.host,
    home: opts.home,
    cwd,
    fs: opts.fs,
    history: [],
    env: {
      HOME: opts.home,
      USER: opts.user,
      LOGNAME: opts.user,
      SHELL: '/bin/bash',
      PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
      PWD: cwd,
      ...opts.env,
    },
    ...(opts.notFound ? { notFound: opts.notFound } : {}),
  };
}

/** Default bash prompt on Debian/Ubuntu (`\u@\h:\w\$ `), without colors. */
export function promptText(state: ShellState): string {
  const { cwd, home } = state;
  let dir = cwd;
  if (home !== '/' && (cwd === home || cwd.startsWith(home + '/'))) {
    dir = '~' + cwd.slice(home.length);
  }
  return `${state.user}@${state.host}:${dir}${state.user === 'root' ? '#' : '$'} `;
}

interface PipelineOutcome {
  state: ShellState;
  exitCode: number;
  clear: boolean;
  /** An external asked on the terminal: the line waits for the next one typed. */
  asked?: AskInfo;
}

export interface ExecuteOptions {
  /**
   * What the line's stdin is: `null` (default) the terminal, or a text (a file or a pipe fed
   * from outside, as `docker exec -i … < dump.sql` gives the container's shell). Every pipeline
   * of the line starts reading it.
   */
  stdin?: string | null;
  /**
   * false when the line has no terminal at all (`docker exec` without `-t`, `ssh host cmd`):
   * nothing it runs sees a TTY. Default true.
   */
  tty?: boolean;
  /** Continue a line that stopped on a question (`ShellResult.pending`) with this answer. */
  resume?: { item: number; answer: string };
}

export function execute(
  line: string,
  state: ShellState,
  externals: Record<string, ExternalCommand> = {},
  options: ExecuteOptions = {},
): ShellResult {
  const resuming = options.resume !== undefined;
  let current: ShellState =
    line.trim() === '' || resuming ? state : { ...state, history: [...state.history, line] };
  let io = new Io();
  let clearScreen = false;
  let exitCode = resuming ? (state.lastExit ?? 0) : 0;
  let pending: PendingInput | undefined;
  const measured: MeasuredLine[] = [];

  const parsed = parse(line);
  if (!parsed.ok) {
    io.err(parsed.error.message + '\n');
    exitCode = parsed.error.exitCode;
    current = { ...current, lastExit: exitCode };
  } else {
    for (const [index, item] of parsed.items.entries()) {
      if (options.resume && index < options.resume.item) continue;
      const resumed = options.resume?.item === index;
      if (!resumed && item.connector === '&&' && exitCode !== 0) continue;
      const outcome = runPipeline(item.pipeline, current, externals, io, {
        stdin: options.stdin ?? null,
        tty: options.tty ?? true,
        measured,
        ...(resumed && options.resume ? { answer: options.resume.answer } : {}),
      });
      exitCode = outcome.exitCode;
      current = { ...outcome.state, lastExit: exitCode };
      if (outcome.clear) {
        // The screen is cleared: what was printed before is no longer visible.
        clearScreen = true;
        io = new Io();
      }
      if (outcome.asked) {
        pending = { item: index, ask: outcome.asked };
        break;
      }
    }
  }

  const result: ShellResult = {
    state: current,
    stdout: io.text('stdout'),
    stderr: io.text('stderr'),
    exitCode,
    output: io.chunks,
  };
  if (clearScreen) result.clear = true;
  if (pending) result.pending = pending;
  if (measured.length) result.measured = measured;
  return result;
}

/** Where a command's stdout or stderr goes. */
type Dest =
  | { kind: 'tty'; stream: 'stdout' | 'stderr' }
  | { kind: 'pipe' }
  | { kind: 'file'; path: string }
  | { kind: 'null' };

interface PipelineInput {
  /** The line's stdin (`null`: the terminal). */
  stdin: string | null;
  tty: boolean;
  answer?: string;
  measured?: MeasuredLine[];
}

function runPipeline(
  pipeline: Pipeline,
  state: ShellState,
  externals: Record<string, ExternalCommand>,
  io: Io,
  input: PipelineInput,
): PipelineOutcome {
  const single = pipeline.commands.length === 1;
  let stdin: string | null = input.stdin;
  let last: PipelineOutcome = { state, exitCode: 0, clear: false };
  // A command's file writes are seen by the next ones (`> f` truncates it before they run).
  let fs = state.fs;

  pipeline.commands.forEach((command, index) => {
    if (last.asked) return;
    const isLast = index === pipeline.commands.length - 1;
    const ctx: CommandContext = {
      state: { ...state, fs },
      stdin,
      stdoutIsTTY: isLast,
      stderrIsTTY: true,
      externals,
      ...(input.measured ? { measured: input.measured } : {}),
    };
    const defaults = {
      stdout: isLast ? ({ kind: 'tty', stream: 'stdout' } as const) : ({ kind: 'pipe' } as const),
      stderr: { kind: 'tty', stream: 'stderr' } as const,
    };
    const result = runSimple(command, ctx, io, defaults, input);
    fs = result.outcome.state.fs;
    stdin = isLast ? null : result.piped;
    last = {
      // In bash, each command of a pipe runs in a subshell: its changes (cd) do not survive,
      // but what it wrote to files does.
      state: single ? result.outcome.state : { ...state, fs },
      exitCode: result.outcome.exitCode,
      clear: result.outcome.clear && isLast,
      ...(result.outcome.asked ? { asked: result.outcome.asked } : {}),
    };
  });

  return last;
}

/** A `$(…)` runs the line in a copy of the shell: its stdout is the value, stderr goes out. */
function substitution(ctx: CommandContext, io: Io): Substitute {
  return (line) => {
    const result = execute(line, { ...ctx.state, history: ctx.state.history }, ctx.externals);
    for (const chunk of result.output ?? []) {
      if (chunk.stream === 'stderr') io.write('stderr', chunk.text, chunk.at);
    }
    return result.stdout;
  };
}

/** An assignment's value: expanded without word splitting. */
function expandValue(word: Word, state: ShellState, substitute: Substitute) {
  const quoted: Word = {
    segments: word.segments.map((s) => (s.kind === 'tilde' ? s : { ...s, quoted: true })),
  };
  const result = expandWord(quoted, state, substitute);
  return result.ok ? { ok: true as const, value: result.fields.join(' ') } : result;
}

/** Sets a shell variable: in the environment if it is exported, as a local if not. */
export function setVariable(state: ShellState, name: string, value: string): ShellState {
  if (Object.hasOwn(state.env, name)) return { ...state, env: { ...state.env, [name]: value } };
  return { ...state, locals: { ...state.locals, [name]: value } };
}

/** `name` is under one of the read-only mounts. */
function underReadOnly(state: ShellState, path: string): boolean {
  return (state.readOnly ?? []).some((root) => path === root || path.startsWith(root + '/'));
}

/** A file the simulator models by meaning (see `ShellState.managed`): it cannot be written. */
export function isManaged(state: ShellState, path: string): boolean {
  return (state.managed ?? []).some((root) => path === root || path.startsWith(root + '/'));
}

export const MANAGED_MESSAGE =
  'los archivos de datos de MySQL los maneja el servidor: el simulador no deja escribirlos ni borrarlos a mano';

/**
 * How the shell starts its own errors: its name, and the script's line for a non-interactive bash
 * (`sh: line 1`, see `ShellState.lineNumber`).
 */
function shellPrefix(state: ShellState): string {
  const name = state.name ?? 'bash';
  return state.lineNumber === undefined ? name : `${name}: line ${state.lineNumber}`;
}

/** Mode of a file a redirection creates: 666 without the umask's bits. */
function newFileMode(state: ShellState): string {
  const mask = Number.parseInt(state.umask ?? '022', 8);
  return ((0o666 & ~mask) >>> 0).toString(8).padStart(3, '0');
}

/**
 * Opens `name` for writing as bash does before running the command: created (or truncated with
 * `truncate`) now. Returns the absolute path, or the error text.
 */
function openForWrite(
  state: ShellState,
  name: string,
  truncate: boolean,
): { ok: true; path: string; state: ShellState } | { ok: false; error: string } {
  const shell = shellPrefix(state);
  const fail = (text: string) => ({ ok: false as const, error: `${shell}: ${name}: ${text}\n` });
  const found = lookup(state.fs, state.cwd, name, state.user);
  const path = normalizePath(name, state.cwd);
  const meta = (node?: FsNode): NodeMeta =>
    node
      ? { ...(state.now !== undefined ? { mtime: state.now } : {}) }
      : {
          mode: newFileMode(state),
          owner: state.user,
          group: state.user,
          ...(state.now !== undefined ? { mtime: state.now } : {}),
        };
  if (found.ok) {
    if (found.node.kind === 'dir') return fail('Is a directory');
    if (underReadOnly(state, found.path)) return fail('Read-only file system');
    if (isManaged(state, found.path))
      return { ok: false, error: simulatorMessage(MANAGED_MESSAGE) };
    if (found.node.managed !== undefined)
      return { ok: false, error: simulatorMessage(found.node.managed) };
    if (!canAccess(found.node, state.user, 'w')) return fail('Permission denied');
    if (!truncate) return { ok: true, path: found.path, state };
    return {
      ok: true,
      path: found.path,
      state: { ...state, fs: writeFile(state.fs, found.path, '', meta(found.node)) },
    };
  }
  if (found.error !== 'ENOENT') return fail(FS_ERROR_TEXT[found.error]);
  const parent = lookup(state.fs, state.cwd, parentPath(path), state.user);
  if (!parent.ok) return fail(FS_ERROR_TEXT[parent.error]);
  if (parent.node.kind !== 'dir') return fail('Not a directory');
  if (underReadOnly(state, path)) return fail('Read-only file system');
  if (parent.node.managed !== undefined)
    return { ok: false, error: simulatorMessage(parent.node.managed) };
  if (!canAccess(parent.node, state.user, 'w')) return fail('Permission denied');
  return { ok: true, path, state: { ...state, fs: writeFile(state.fs, path, '', meta()) } };
}

/** Appends what a command wrote to a file (after it ran), with its real size and the time. */
function appendToFile(
  state: ShellState,
  path: string,
  pieces: { text: string; bytes?: number }[],
): ShellState {
  const node = nodeAt(state.fs, path);
  if (node?.kind !== 'file') return state;
  const text = pieces.map((p) => p.text).join('');
  const stated = node.size !== undefined || pieces.some((p) => p.bytes !== undefined);
  const size = stated
    ? sizeOf(node) + pieces.reduce((n, p) => n + (p.bytes ?? byteLength(p.text)), 0)
    : undefined;
  const meta: NodeMeta = state.now !== undefined ? { mtime: state.now } : {};
  return { ...state, fs: writeFile(state.fs, path, node.content + text, meta, {}, size) };
}

/**
 * Assignments, redirections and expansion of one simple command, then the command. Like bash,
 * redirections are applied left to right before it runs (files are created or truncated then):
 * the first that fails stops it. Its output goes where the redirections say.
 */
function runSimple(
  command: SimpleCommand,
  ctx: CommandContext,
  io: Io,
  defaults: { stdout: Dest; stderr: Dest },
  input: PipelineInput,
): { outcome: PipelineOutcome; piped: string } {
  let state = ctx.state;
  const dests = { ...defaults };
  let piped = '';
  const writes = new Map<string, { text: string; bytes?: number }[]>();
  const route = (dest: Dest, text: string, at?: number, bytes?: number) => {
    if (text === '') return;
    if (dest.kind === 'tty') io.write(dest.stream, text, at, bytes);
    else if (dest.kind === 'pipe') piped += text;
    else if (dest.kind === 'file') {
      const list = writes.get(dest.path) ?? [];
      list.push(bytes === undefined ? { text } : { text, bytes });
      writes.set(dest.path, list);
    }
  };
  const finish = (outcome: PipelineOutcome) => {
    let next = outcome.state;
    for (const [path, pieces] of writes) next = appendToFile(next, path, pieces);
    return { outcome: { ...outcome, state: next }, piped };
  };
  const failed = (text: string, exitCode: number) => {
    route(dests.stderr, text);
    return finish({ state, exitCode, clear: false });
  };

  const substitute = substitution(ctx, io);
  const assigned: [string, string][] = [];
  for (const a of command.assignments ?? []) {
    const value = expandValue(a.value, state, substitute);
    if (!value.ok) return failed(value.error.message + '\n', value.error.exitCode);
    assigned.push([a.name, value.value]);
  }
  let stdin = ctx.stdin;
  for (const r of command.redirects ?? []) {
    if (r.op === '2>&1') {
      dests.stderr = dests.stdout;
      continue;
    }
    if (!('target' in r)) {
      dests.stdout = dests.stderr;
      continue;
    }
    const target = expandWords([r.target], state, substitute);
    if (!target.ok) return failed(target.error.message + '\n', target.error.exitCode);
    const [name = '', ...extra] = target.fields;
    const shell = shellPrefix(state);
    if (extra.length || name === '') {
      return failed(`${shell}: ${name || '""'}: ambiguous redirect\n`, 1);
    }
    if (r.op === '<') {
      if (name === '/dev/null') {
        stdin = '';
        continue;
      }
      const found = lookup(state.fs, state.cwd, name, state.user);
      if (!found.ok) return failed(`${shell}: ${name}: ${FS_ERROR_TEXT[found.error]}\n`, 1);
      if (found.node.kind === 'dir') return failed(`${shell}: ${name}: Is a directory\n`, 1);
      if (!canAccess(found.node, state.user, 'r')) {
        return failed(`${shell}: ${name}: Permission denied\n`, 1);
      }
      stdin = found.node.content;
      continue;
    }
    let dest: Dest = { kind: 'null' };
    if (name !== '/dev/null') {
      const opened = openForWrite(state, name, !r.op.endsWith('>>'));
      if (!opened.ok) return failed(opened.error, 1);
      state = opened.state;
      dest = { kind: 'file', path: opened.path };
    }
    if (r.op === '2>' || r.op === '2>>') dests.stderr = dest;
    else if (r.op === '&>' || r.op === '&>>') {
      dests.stdout = dest;
      dests.stderr = dest;
    } else dests.stdout = dest;
  }

  const expanded = expandWords(command.words, state, substitute);
  if (!expanded.ok) return failed(expanded.error.message + '\n', expanded.error.exitCode);
  if (expanded.fields.length === 0) {
    // Only assignments: they set shell variables for the rest of the session.
    let next = state;
    for (const [name, value] of assigned) next = setVariable(next, name, value);
    return finish({ state: next, exitCode: 0, clear: false });
  }
  // `NAME=value command`: the variables are in the command's environment, for that command only.
  const withEnv: ShellState = assigned.length
    ? { ...state, env: { ...state.env, ...Object.fromEntries(assigned) } }
    : state;
  const cmdIo = new Io();
  const outcome = runCommand(
    expanded.fields,
    {
      ...ctx,
      state: withEnv,
      stdin,
      stdoutIsTTY: input.tty && dests.stdout.kind === 'tty',
      stderrIsTTY: input.tty && dests.stderr.kind === 'tty',
      ...(input.tty ? {} : { noTerminal: true }),
      ...(input.answer !== undefined ? { answer: input.answer } : {}),
    },
    cmdIo,
  );
  for (const chunk of cmdIo.chunks) {
    route(
      chunk.stream === 'stdout' ? dests.stdout : dests.stderr,
      chunk.text,
      chunk.at,
      chunk.bytes,
    );
  }
  if (!assigned.length) return finish(outcome);
  let env = { ...outcome.state.env };
  for (const [name] of assigned) {
    if (Object.hasOwn(state.env, name)) env[name] = state.env[name] as string;
    else env = without(env, name);
  }
  return finish({ ...outcome, state: { ...outcome.state, env } });
}

function runCommand(fields: string[], ctx: CommandContext, io: Io): PipelineOutcome {
  const { state } = ctx;
  const [name, ...args] = fields;
  if (name === undefined) return { state, exitCode: 0, clear: false };

  const done = (exitCode: number) => ({ state, exitCode, clear: false });

  if (name === 'exec') {
    // `exec cmd`: the command replaces the shell; its output and exit code are the same.
    if (args.length === 0) return done(0);
    return runCommand(args, ctx, io);
  }

  if (name === 'sudo' && state.sudoer !== undefined) return runSudo(args, ctx, io);
  if ((name === 'sh' || name === 'bash') && args[0] === '-c') return runShellC(name, args, ctx, io);

  if (name.includes('/')) return runPath(name, ctx, io);

  const unmodeled = state.unmodeled;
  const unmodeledArg = unmodeled
    ? args.find((arg) => unmodeled.paths.some((p) => arg === p || arg.startsWith(`${p}/`)))
    : undefined;
  // Only the shell's own commands read the host's paths (`docker exec x cat /proc/…` does not).
  if (
    unmodeled &&
    unmodeledArg !== undefined &&
    BUILTINS.has(name) &&
    !['echo', 'printf', 'export', 'test', '['].includes(name)
  ) {
    io.err(simulatorMessage(unmodeled.message.replace('{path}', unmodeledArg)));
    return done(1);
  }

  const builtin = BUILTINS.get(name);
  if (builtin !== undefined) {
    const outcome = builtin(args, ctx, io);
    return {
      state: outcome.state ?? state,
      exitCode: outcome.exitCode,
      clear: outcome.clear ?? false,
    };
  }

  if (Object.hasOwn(ctx.externals, name)) {
    const external = ctx.externals[name];
    if (external !== undefined) {
      const result = external(args, ctx.stdin ?? '', state, {
        stdinIsTTY: ctx.stdin === null && ctx.noTerminal !== true,
        stdoutIsTTY: ctx.stdoutIsTTY,
        stderrIsTTY: ctx.stderrIsTTY,
        ...(ctx.answer !== undefined ? { answer: ctx.answer } : {}),
      });
      if (result.output !== undefined) {
        for (const chunk of result.output)
          io.write(chunk.stream, chunk.text, chunk.at, chunk.bytes);
      } else {
        io.out(result.stdout);
        io.err(result.stderr);
      }
      return {
        state: result.state,
        exitCode: result.exitCode,
        clear: false,
        ...(result.asked ? { asked: result.asked } : {}),
      };
    }
  }

  if (EDITORS.has(name)) return openEditor(name, args, ctx, io);

  if (NOT_SIMULATED.has(name)) {
    io.err(
      simulatorMessage(
        `${name} existe en un servidor real, pero no está disponible en esta terminal simulada. Escribí help para ver los comandos que podés usar`,
      ),
    );
    return done(127);
  }

  const prefix = state.notFound === 'bash' ? 'bash: ' : '';
  io.err(`${prefix}${name}: command not found\n`);
  return done(127);
}

/** Bash's own commands: no program by that name exists for `sudo` to run. */
const SHELL_ONLY = new Set([
  'cd',
  'export',
  'unset',
  'history',
  'help',
  'alias',
  'source',
  'exit',
  'logout',
  'type',
]);

/**
 * `sudo <command>` (sudoers `NOPASSWD`): the command runs as root, with the arguments the user's
 * shell already expanded (a glob the user cannot read arrives as typed). The session stays the
 * user's. Not in the sudoers file: sudo's refusal. A root shell is not simulated.
 */
function runSudo(args: string[], ctx: CommandContext, io: Io): PipelineOutcome {
  const { state } = ctx;
  const done = (exitCode: number) => ({ state, exitCode, clear: false });
  if (!state.sudoer && state.user !== 'root') {
    // TODO(reference): sudo's exact refusal on Ubuntu 24.04 (C8-05).
    io.err(`${state.user} is not in the sudoers file.  This incident will be reported.\n`);
    return done(1);
  }
  const [command, ...rest] = args;
  const rootShell =
    command === '-i' ||
    command === '-s' ||
    command === '--login' ||
    command === '--shell' ||
    command === 'su' ||
    ((command === 'bash' || command === 'sh') && rest[0] !== '-c');
  if (rootShell) {
    io.err(simulatorMessage('la shell de root todavía no está disponible: usá sudo <comando>'));
    return done(1);
  }
  if (command === undefined || command.startsWith('-')) {
    io.err(
      simulatorMessage(
        `${command === undefined ? 'sudo sin comando' : `sudo ${command}`} todavía no está disponible: usá sudo <comando>`,
      ),
    );
    return done(1);
  }
  if (
    SHELL_ONLY.has(command) ||
    (!BUILTINS.has(command) &&
      !Object.hasOwn(ctx.externals, command) &&
      !NOT_SIMULATED.has(command) &&
      !['sh', 'bash', 'sudo'].includes(command) &&
      !command.includes('/'))
  ) {
    io.err(`sudo: ${command}: command not found\n`);
    return done(1);
  }
  const root: ShellState = {
    ...state,
    user: 'root',
    env: {
      ...state.env,
      HOME: '/root',
      USER: 'root',
      LOGNAME: 'root',
      SUDO_USER: state.user,
    },
  };
  const outcome = runCommand(args, { ...ctx, state: root }, io);
  // The command ran as root; the session is still the user's (only its files changed, or an
  // editor opened as root, which saves as root).
  const { fs, editing } = outcome.state;
  return { ...outcome, state: { ...state, fs, ...(editing && { editing }) } };
}

/**
 * `sh -c '<line>'`: a new shell runs the line (its own globbing, as its user) and ends; what it
 * wrote to files stays, its `cd` and variables do not.
 */
function runShellC(name: string, args: string[], ctx: CommandContext, io: Io): PipelineOutcome {
  const { state } = ctx;
  const line = args[1];
  if (line === undefined) {
    io.err(`${name}: -c: option requires an argument\n`);
    return { state, exitCode: 2, clear: false };
  }
  // bash 5.1+ (Ubuntu 24.04's 5.2, the images' bash) names the line in a `-c` string's errors.
  // A nested `sh` may be dash or BusyBox ash, whose wording the simulator does not model: no line.
  const inner: ShellState = { ...state, name, history: [] };
  delete inner.lineNumber;
  if (name === 'bash' && !line.includes('\n')) inner.lineNumber = 1;
  const result = execute(line, inner, ctx.externals, {
    stdin: ctx.stdin,
    tty: ctx.noTerminal !== true,
  });
  if (result.pending) {
    io.err(
      simulatorMessage(
        `contestar una pregunta [y/N] adentro de ${name} -c todavía no está disponible: corré el comando directamente`,
      ),
    );
    return { state, exitCode: 1, clear: false };
  }
  for (const chunk of result.output ?? [])
    io.write(chunk.stream, chunk.text, chunk.at, chunk.bytes);
  ctx.measured?.push(...(result.measured ?? []));
  return { state: { ...state, fs: result.state.fs }, exitCode: result.exitCode, clear: false };
}

/** `./thing` or `/path/thing`: bash looks up the file and runs it. Running is not simulated. */
function runPath(name: string, ctx: CommandContext, io: Io): PipelineOutcome {
  const { state } = ctx;
  const found = lookup(state.fs, state.cwd, name, state.user);
  if (!found.ok) {
    io.err(`bash: ${name}: ${FS_ERROR_TEXT[found.error]}\n`);
    return { state, exitCode: found.error === 'ENOENT' ? 127 : 126, clear: false };
  }
  if (found.node.kind === 'dir') {
    io.err(`bash: ${name}: Is a directory\n`);
    return { state, exitCode: 126, clear: false };
  }
  if (!canAccess(found.node, state.user, 'x')) {
    io.err(`bash: ${name}: Permission denied\n`);
    return { state, exitCode: 126, clear: false };
  }
  io.err(simulatorMessage(`ejecutar archivos (${name}) todavía no está disponible`));
  return { state, exitCode: 126, clear: false };
}

/**
 * `nano`/`vi`/`vim <file>`: the terminal opens its editor on the file (playtest 2026-12-19, #19).
 * A container's shell has none (most images ship without an editor); without a terminal, nano
 * cannot draw its screen.
 */
function openEditor(name: string, args: string[], ctx: CommandContext, io: Io): PipelineOutcome {
  const { state } = ctx;
  const done = (exitCode: number, next: ShellState = state) => ({
    state: next,
    exitCode,
    clear: false,
  });
  if (state.name !== undefined) {
    io.err(`${state.name}: ${name}: not found\n`);
    return done(127);
  }
  if (ctx.stdin !== null || ctx.noTerminal === true) {
    io.err(
      simulatorMessage(
        `${name} necesita una terminal: corrí ${name} solo, sin pipes ni redirecciones`,
      ),
    );
    return done(1);
  }
  const files = args.filter((a) => !a.startsWith('-') && !a.startsWith('+'));
  if (files.length !== 1) {
    io.err(simulatorMessage(`abrí un archivo por vez: ${name} <archivo>`));
    return done(1);
  }
  const file = files[0] ?? '';
  const path = normalizePath(file, state.cwd, state.home);
  const found = lookup(state.fs, state.cwd, file, state.user);
  if (found.ok && found.node.kind === 'dir') {
    io.err(simulatorMessage(`${file} es una carpeta: abrí un archivo`));
    return done(1);
  }
  if (found.ok && found.node.kind === 'file') {
    if (!canAccess(found.node, state.user, 'r')) {
      io.err(simulatorMessage(`no tenés permiso para leer ${file}`));
      return done(1);
    }
    const editing = {
      path,
      name: file,
      content: found.node.content,
      writable: canAccess(found.node, state.user, 'w') && !isReadOnlyPath(state, path),
      existed: true,
      user: state.user,
    };
    return done(0, { ...state, editing });
  }
  const parent = nodeAt(state.fs, parentPath(path));
  if (!parent || parent.kind !== 'dir') {
    io.err(simulatorMessage(`no existe la carpeta de ${file}`));
    return done(1);
  }
  const editing = {
    path,
    name: file,
    content: '',
    writable: canAccess(parent, state.user, 'w') && !isReadOnlyPath(state, path),
    existed: false,
    user: state.user,
  };
  return done(0, { ...state, editing });
}

const isReadOnlyPath = (state: ShellState, path: string): boolean =>
  (state.readOnly ?? []).some((p) => path === p || path.startsWith(`${p}/`)) ||
  (state.managed ?? []).some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Saves the editor's text over the file it opened, as the user who opened it (root with `sudo`),
 * with the same checks a redirection makes. Clears `editing`.
 */
export function saveEdited(
  state: ShellState,
  edit: EditRequest,
  content: string,
): { ok: true; state: ShellState } | { ok: false; error: string } {
  const as: ShellState = { ...state, user: edit.user };
  const opened = openForWrite(as, edit.path, true);
  if (!opened.ok) return opened;
  const written = appendToFile(opened.state, opened.path, [{ text: content }]);
  return { ok: true, state: { ...written, user: state.user } };
}
