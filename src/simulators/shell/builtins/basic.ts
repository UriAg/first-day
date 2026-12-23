/**
 * Small builtins: cd, pwd, echo, whoami, hostname, clear, history and help.
 */
import { parseOpts, simulatorMessage, type Builtin, type Io } from '../command';
import { FS_ERROR_TEXT, canAccess, lookup } from '../fs';

type BashOpts = { ok: true; flags: string[]; rest: string[] } | { ok: false; exitCode: number };

/**
 * Bash builtin options: only at the start, `--` ends options and a lone `-` is an operand.
 * `supported` are the ones the simulator implements; `known`, all the ones bash accepts.
 */
function bashOpts(
  name: string,
  args: string[],
  supported: string,
  known: string,
  usage: string,
  io: Io,
): BashOpts {
  const flags: string[] = [];
  let i = 0;
  for (; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--') {
      i++;
      break;
    }
    if (!arg.startsWith('-') || arg === '-') break;
    for (const flag of arg.slice(1)) {
      if (supported.includes(flag)) flags.push(flag);
      else if (known.includes(flag)) {
        io.err(simulatorMessage(`${name} -${flag} todavía no está disponible`));
        return { ok: false, exitCode: 2 };
      } else {
        io.err(`bash: ${name}: -${flag}: invalid option\n${name}: usage: ${usage}\n`);
        return { ok: false, exitCode: 2 };
      }
    }
  }
  return { ok: true, flags, rest: args.slice(i) };
}

export const cd: Builtin = (args, ctx, io) => {
  const opts = bashOpts('cd', args, 'LP', 'LPe@', 'cd [-L|[-P [-e]] [-@]] [dir]', io);
  if (!opts.ok) return { exitCode: opts.exitCode };
  const { state } = ctx;
  if (opts.rest.length > 1) {
    io.err('bash: cd: too many arguments\n');
    return { exitCode: 1 };
  }

  let target = opts.rest[0];
  let printTarget = false;
  if (target === undefined) {
    target = state.env['HOME'];
    if (target === undefined) {
      io.err('bash: cd: HOME not set\n');
      return { exitCode: 1 };
    }
  } else if (target === '-') {
    target = state.env['OLDPWD'];
    if (target === undefined) {
      io.err('bash: cd: OLDPWD not set\n');
      return { exitCode: 1 };
    }
    printTarget = true;
  }
  if (target === '') return { exitCode: 0 };

  const found = lookup(state.fs, state.cwd, target, state.user);
  const error = !found.ok
    ? FS_ERROR_TEXT[found.error]
    : found.node.kind !== 'dir'
      ? FS_ERROR_TEXT.ENOTDIR
      : !canAccess(found.node, state.user, 'x')
        ? FS_ERROR_TEXT.EACCES
        : null;
  if (!found.ok || error !== null) {
    io.err(`bash: cd: ${target}: ${error ?? ''}\n`);
    return { exitCode: 1 };
  }

  if (printTarget) io.out(found.path + '\n');
  return {
    exitCode: 0,
    state: {
      ...state,
      cwd: found.path,
      env: { ...state.env, OLDPWD: state.cwd, PWD: found.path },
    },
  };
};

export const pwd: Builtin = (args, ctx, io) => {
  const opts = bashOpts('pwd', args, 'LP', 'LP', 'pwd [-LP]', io);
  if (!opts.ok) return { exitCode: opts.exitCode };
  io.out(ctx.state.cwd + '\n');
  return { exitCode: 0 };
};

const ECHO_ESCAPES: Record<string, string> = {
  a: '\x07',
  b: '\b',
  e: '\x1b',
  E: '\x1b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v',
  '\\': '\\',
};

/** Interprets `echo -e` escapes. Returns `stop: true` if it found `\c`. */
function echoEscapes(text: string): { text: string; stop: boolean } {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? '';
    const n = text[i + 1];
    if (c !== '\\' || n === undefined) {
      out += c;
      continue;
    }
    if (n === 'c') return { text: out, stop: true };
    const simple = ECHO_ESCAPES[n];
    if (simple !== undefined) {
      out += simple;
      i++;
      continue;
    }
    if (n === '0') {
      const digits = /^[0-7]{0,3}/.exec(text.slice(i + 2))?.[0] ?? '';
      out += String.fromCharCode(parseInt(digits || '0', 8));
      i += 1 + digits.length;
      continue;
    }
    if (n === 'x') {
      const digits = /^[0-9A-Fa-f]{1,2}/.exec(text.slice(i + 2))?.[0];
      if (digits !== undefined) {
        out += String.fromCharCode(parseInt(digits, 16));
        i += 1 + digits.length;
        continue;
      }
    }
    out += c;
  }
  return { text: out, stop: false };
}

export const echo: Builtin = (args, _ctx, io) => {
  let newline = true;
  let escapes = false;
  let i = 0;
  for (; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (!/^-[neE]+$/.test(arg)) break;
    for (const flag of arg.slice(1)) {
      if (flag === 'n') newline = false;
      if (flag === 'e') escapes = true;
      if (flag === 'E') escapes = false;
    }
  }
  const text = args.slice(i).join(' ');
  if (!escapes) {
    io.out(text + (newline ? '\n' : ''));
    return { exitCode: 0 };
  }
  const result = echoEscapes(text);
  io.out(result.text + (newline && !result.stop ? '\n' : ''));
  return { exitCode: 0 };
};

export const whoami: Builtin = (args, ctx, io) => {
  const opts = parseOpts(
    args,
    {
      name: 'whoami',
      flags: '',
      known: '',
      usage: "Try 'whoami --help' for more information.\n",
      usageExit: 1,
    },
    io,
  );
  if (!opts.ok) return { exitCode: opts.exitCode };
  const extra = opts.parsed.operands[0];
  if (extra !== undefined) {
    io.err(`whoami: extra operand ‘${extra}’\nTry 'whoami --help' for more information.\n`);
    return { exitCode: 1 };
  }
  io.out(ctx.state.user + '\n');
  return { exitCode: 0 };
};

// Message checked on Ubuntu 24.04 (reference/outputs/shell-hostname-set.txt).
export const hostname: Builtin = (args, ctx, io) => {
  const option = args.find((a) => a.startsWith('-'));
  if (option !== undefined) {
    io.err(simulatorMessage(`hostname ${option} todavía no está disponible`));
    return { exitCode: 2 };
  }
  if (args.length > 0) {
    if (ctx.state.user === 'root') {
      io.err(simulatorMessage('cambiar el nombre del host todavía no está disponible'));
      return { exitCode: 2 };
    }
    io.err('hostname: you must be root to change the host name\n');
    return { exitCode: 1 };
  }
  io.out(ctx.state.host + '\n');
  return { exitCode: 0 };
};

export const clear: Builtin = (args, _ctx, io) => {
  if (args.length > 0) {
    io.err(simulatorMessage('clear con argumentos todavía no está disponible; usá clear solo'));
    return { exitCode: 2 };
  }
  return { exitCode: 0, clear: true };
};

const HISTORY_USAGE =
  'history [-c] [-d offset] [n] or history -anrw [filename] or history -ps arg [arg...]';

export const history: Builtin = (args, ctx, io) => {
  const opts = bashOpts('history', args, 'c', 'cdanrwps', HISTORY_USAGE, io);
  if (!opts.ok) return { exitCode: opts.exitCode };
  const { state } = ctx;
  if (opts.flags.includes('c')) {
    return { exitCode: 0, state: { ...state, history: [] } };
  }
  if (opts.rest.length > 1) {
    io.err('bash: history: too many arguments\n');
    return { exitCode: 1 };
  }
  let entries = state.history.map((line, i) => ({ n: i + 1, line }));
  const count = opts.rest[0];
  if (count !== undefined) {
    if (!/^\d+$/.test(count)) {
      io.err(`bash: history: ${count}: numeric argument required\n`);
      return { exitCode: 1 };
    }
    const n = Number(count);
    entries = n === 0 ? [] : entries.slice(-n);
  }
  io.out(entries.map(({ n, line }) => `${String(n).padStart(5)}  ${line}\n`).join(''));
  return { exitCode: 0 };
};

const HELP_LINES: [string, string][] = [
  ['cd [dir]', 'cambiar de directorio (cd -, cd .., cd ~)'],
  ['pwd', 'mostrar el directorio actual'],
  ['ls [-alh1rtS] [ruta...]', 'listar archivos (-a ocultos, -l detalle)'],
  ['cat [-n] [archivo...]', 'mostrar el contenido de archivos'],
  ['grep [-ivncABC] patrón [archivo...]', 'buscar las líneas con un patrón'],
  ['head [-n N] [archivo...]', 'primeras líneas (10 por defecto)'],
  ['tail [-n N] [archivo...]', 'últimas líneas (10 por defecto)'],
  ['du [-ashxc] [-d N] [ruta...]', 'cuánto ocupa (-a: también cada archivo)'],
  ['truncate -s TAMAÑO archivo...', 'cambiar el tamaño (-s 0 lo vacía)'],
  ['rm [-f] archivo...', 'borrar archivos'],
  ['nano archivo', 'editar (Ctrl+O guarda, Ctrl+X sale)'],
  ['sudo comando...', 'correr un comando como root'],
  ['echo [texto...]', 'imprimir texto (expande $VARIABLES)'],
  ['whoami, hostname', 'tu usuario y el nombre del servidor'],
  ['printenv [VAR...], env', 'ver las variables de entorno'],
  ['history', 'los comandos que ejecutaste'],
  ['clear', 'limpiar la pantalla (o Ctrl+L)'],
  ['help [comando]', 'esta ayuda'],
];

export const help: Builtin = (args, ctx, io) => {
  // `sudo` only where the user has it.
  const lines = HELP_LINES.filter(
    ([usage]) => ctx.state.sudoer === true || !usage.startsWith('sudo '),
  );
  const externals = Object.keys(ctx.externals).sort();
  if (args.length > 0) {
    const topic = args[0] ?? '';
    const line = lines.find(([usage]) => usage.split(/[ ,]+/).some((word) => word === topic));
    if (line === undefined) {
      io.err(`help: no hay ayuda para '${topic}'. Escribí help para ver la lista.\n`);
      return { exitCode: 1 };
    }
    io.out(`${line[0]}\n    ${line[1]}\n`);
    return { exitCode: 0 };
  }
  const width = Math.max(...lines.map(([usage]) => usage.length)) + 2;
  let text =
    'Esta es una terminal simulada: se comporta como bash,\n' +
    'pero solo conoce estos comandos:\n\n';
  text += lines.map(([usage, desc]) => `  ${usage.padEnd(width)}${desc}\n`).join('');
  if (externals.length > 0) {
    text += `\nTambién podés usar: ${externals.join(', ')}.\n`;
  }
  text +=
    '\nPodés encadenar comandos con | (pipe), && y ;.\n' +
    'Con 2>&1 antes del |, los errores también pasan por el pipe.\n' +
    'También andan las redirecciones (>, >>, <, 2>) y los comodines (*, ?, [...]).\n' +
    'Todavía no hay subshells ni llaves ({a,b}).\n';
  io.out(text);
  return { exitCode: 0 };
};
