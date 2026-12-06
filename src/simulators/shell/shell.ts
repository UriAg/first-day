/**
 * Line execution: pipes, `&&`, `;`, builtins and external commands. All pure: `execute`
 * never mutates the given state; it returns a new one.
 */
import { cat } from './builtins/cat';
import { cd, clear, echo, help, history, hostname, pwd, whoami } from './builtins/basic';
import { env, exportBuiltin, printenv, unset } from './builtins/env';
import { grep } from './builtins/grep';
import { head, tail } from './builtins/headtail';
import { ls } from './builtins/ls';
import { Io, simulatorMessage, type Builtin, type CommandContext } from './command';
import { expandWord, expandWords, type Substitute } from './expand';
import { FS_ERROR_TEXT, canAccess, lookup, normalizePath, without } from './fs';
import { parse, type Pipeline, type SimpleCommand, type Word } from './tokenizer';
import type { ExternalCommand, ShellResult, ShellState, VirtualFS } from './types';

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
]);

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
  'date',
  'df',
  'diff',
  'du',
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
  'rm',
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
  'wc',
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
}

export function execute(
  line: string,
  state: ShellState,
  externals: Record<string, ExternalCommand> = {},
): ShellResult {
  let current: ShellState =
    line.trim() === '' ? state : { ...state, history: [...state.history, line] };
  let io = new Io();
  let clearScreen = false;
  let exitCode = 0;

  const parsed = parse(line);
  if (!parsed.ok) {
    io.err(parsed.error.message + '\n');
    exitCode = parsed.error.exitCode;
    current = { ...current, lastExit: exitCode };
  } else {
    for (const item of parsed.items) {
      if (item.connector === '&&' && exitCode !== 0) continue;
      const outcome = runPipeline(item.pipeline, current, externals, io);
      exitCode = outcome.exitCode;
      current = { ...outcome.state, lastExit: exitCode };
      if (outcome.clear) {
        // The screen is cleared: what was printed before is no longer visible.
        clearScreen = true;
        io = new Io();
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
  return result;
}

function runPipeline(
  pipeline: Pipeline,
  state: ShellState,
  externals: Record<string, ExternalCommand>,
  io: Io,
): PipelineOutcome {
  const single = pipeline.commands.length === 1;
  let stdin: string | null = null;
  let last: PipelineOutcome = { state, exitCode: 0, clear: false };

  pipeline.commands.forEach((command, index) => {
    const isLast = index === pipeline.commands.length - 1;
    // stdout is collected for the next command; stderr goes straight to the terminal.
    const cmdIo = new Io();
    const merge = command.mergeStderr === true;
    const ctx: CommandContext = {
      state,
      stdin,
      stdoutIsTTY: isLast,
      stderrIsTTY: isLast || !merge,
      externals,
    };

    const outcome = runSimple(command, ctx, cmdIo);

    let piped = '';
    for (const chunk of cmdIo.chunks) {
      // `2>&1`: stderr follows stdout, into the pipe or to the terminal.
      const stream = merge ? 'stdout' : chunk.stream;
      if (stream === 'stdout' && !isLast) piped += chunk.text;
      else io.write(stream, chunk.text, chunk.at);
    }
    stdin = isLast ? null : piped;
    last = {
      // In bash, each command of a pipe runs in a subshell: its changes (cd) do not survive.
      state: single ? outcome.state : state,
      exitCode: outcome.exitCode,
      clear: outcome.clear && isLast,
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

/**
 * Assignments, redirections and expansion of one simple command, then the command. Like bash,
 * redirections are applied left to right before it runs: the first that fails stops it.
 */
function runSimple(command: SimpleCommand, ctx: CommandContext, io: Io): PipelineOutcome {
  const { state } = ctx;
  const substitute = substitution(ctx, io);
  const assigned: [string, string][] = [];
  for (const a of command.assignments ?? []) {
    const value = expandValue(a.value, state, substitute);
    if (!value.ok) {
      io.err(value.error.message + '\n');
      return { state, exitCode: value.error.exitCode, clear: false };
    }
    assigned.push([a.name, value.value]);
  }
  let stdin = ctx.stdin;
  for (const r of command.redirects ?? []) {
    const target = expandWords([r.target], state, substitute);
    if (!target.ok) {
      io.err(target.error.message + '\n');
      return { state, exitCode: target.error.exitCode, clear: false };
    }
    const [name = '', ...extra] = target.fields;
    if (extra.length || name === '') {
      io.err(`bash: ${name || '""'}: ambiguous redirect\n`);
      return { state, exitCode: 1, clear: false };
    }
    const found = lookup(state.fs, state.cwd, name, state.user);
    if (r.op === '<') {
      if (!found.ok) {
        io.err(`bash: ${name}: ${FS_ERROR_TEXT[found.error]}\n`);
        return { state, exitCode: 1, clear: false };
      }
      if (found.node.kind === 'dir') {
        io.err(`bash: ${name}: Is a directory\n`);
        return { state, exitCode: 1, clear: false };
      }
      if (!canAccess(found.node, state.user, 'r')) {
        io.err(`bash: ${name}: Permission denied\n`);
        return { state, exitCode: 1, clear: false };
      }
      stdin = found.node.content;
      continue;
    }
    if (found.ok && found.node.kind === 'dir') {
      io.err(`bash: ${name}: Is a directory\n`);
      return { state, exitCode: 1, clear: false };
    }
    io.err(
      simulatorMessage(
        'escribir en archivos con > todavía no está disponible en esta terminal: no se ejecutó',
      ),
    );
    return { state, exitCode: 2, clear: false };
  }

  const expanded = expandWords(command.words, state, substitute);
  if (!expanded.ok) {
    io.err(expanded.error.message + '\n');
    return { state, exitCode: expanded.error.exitCode, clear: false };
  }
  if (expanded.fields.length === 0) {
    // Only assignments: they set shell variables for the rest of the session.
    let next = state;
    for (const [name, value] of assigned) next = setVariable(next, name, value);
    return { state: next, exitCode: 0, clear: false };
  }
  // `NAME=value command`: the variables are in the command's environment, for that command only.
  const withEnv: ShellState = assigned.length
    ? { ...state, env: { ...state.env, ...Object.fromEntries(assigned) } }
    : state;
  const outcome = runCommand(expanded.fields, { ...ctx, state: withEnv, stdin }, io);
  if (!assigned.length) return outcome;
  let env = { ...outcome.state.env };
  for (const [name] of assigned) {
    if (Object.hasOwn(state.env, name)) env[name] = state.env[name] as string;
    else env = without(env, name);
  }
  return { ...outcome, state: { ...outcome.state, env } };
}

function runCommand(fields: string[], ctx: CommandContext, io: Io): PipelineOutcome {
  const { state } = ctx;
  const [name, ...args] = fields;
  if (name === undefined) return { state, exitCode: 0, clear: false };

  const done = (exitCode: number) => ({ state, exitCode, clear: false });

  if (name.includes('/')) return runPath(name, ctx, io);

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
        stdinIsTTY: ctx.stdin === null,
        stdoutIsTTY: ctx.stdoutIsTTY,
        stderrIsTTY: ctx.stderrIsTTY,
      });
      if (result.output !== undefined) {
        for (const chunk of result.output) io.write(chunk.stream, chunk.text, chunk.at);
      } else {
        io.out(result.stdout);
        io.err(result.stderr);
      }
      return { state: result.state, exitCode: result.exitCode, clear: false };
    }
  }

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
