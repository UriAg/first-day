/**
 * Ejecución de líneas: pipes, `&&`, `;`, builtins y comandos externos. Todo puro: `execute`
 * nunca muta el estado recibido; devuelve uno nuevo.
 */
import { cat } from './builtins/cat';
import { cd, clear, echo, help, history, hostname, pwd, whoami } from './builtins/basic';
import { grep } from './builtins/grep';
import { head, tail } from './builtins/headtail';
import { ls } from './builtins/ls';
import { Io, simulatorMessage, type Builtin, type CommandContext } from './command';
import { expandWords } from './expand';
import { FS_ERROR_TEXT, canAccess, lookup, normalizePath } from './fs';
import { parse, type Pipeline } from './tokenizer';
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
  ['hostname', hostname],
  ['clear', clear],
  ['history', history],
  ['help', help],
]);

/**
 * Comandos que existen en un servidor real pero que el simulador no implementa. Responder
 * "command not found" enseñaría algo falso; por eso tienen su propio mensaje.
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
  'env',
  'exit',
  'export',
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
  'printenv',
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
  'unset',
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
}

/** Arma el estado inicial de una sesión, como un login: arranca en el home salvo que se pida otro cwd. */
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
  };
}

/** Prompt de bash por defecto en Debian/Ubuntu (`\u@\h:\w\$ `), sin colores. */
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
  } else {
    for (const item of parsed.items) {
      if (item.connector === '&&' && exitCode !== 0) continue;
      const outcome = runPipeline(item.pipeline, current, externals, io);
      current = outcome.state;
      exitCode = outcome.exitCode;
      if (outcome.clear) {
        // La pantalla se limpia: lo que se imprimió antes ya no se ve.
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
    // Lo que va a stdout se acumula para el próximo comando; stderr sale directo a la terminal.
    const cmdIo = new Io();
    const ctx: CommandContext = { state, stdin, stdoutIsTTY: isLast, externals };

    const expanded = expandWords(command.words, state);
    let outcome: PipelineOutcome;
    if (!expanded.ok) {
      cmdIo.err(expanded.error.message + '\n');
      outcome = { state, exitCode: expanded.error.exitCode, clear: false };
    } else {
      outcome = runCommand(expanded.fields, ctx, cmdIo);
    }

    let piped = '';
    for (const chunk of cmdIo.chunks) {
      if (chunk.stream === 'stdout' && !isLast) piped += chunk.text;
      else io.write(chunk.stream, chunk.text);
    }
    stdin = isLast ? null : piped;
    last = {
      // En bash, cada comando de un pipe corre en una subshell: sus cambios (cd) no sobreviven.
      state: single ? outcome.state : state,
      exitCode: outcome.exitCode,
      clear: outcome.clear && isLast,
    };
  });

  return last;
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
      const result = external(args, ctx.stdin ?? '', state);
      if (result.output !== undefined) {
        for (const chunk of result.output) io.write(chunk.stream, chunk.text);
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

  io.err(`${name}: command not found\n`);
  return done(127);
}

/** `./algo` o `/ruta/algo`: bash busca el archivo y lo ejecuta. Ejecutar no está simulado. */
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
