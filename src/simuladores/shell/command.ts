/**
 * Piezas comunes a los builtins: salida intercalada, contexto de ejecución y parseo de opciones
 * al estilo getopt de GNU.
 */
import type { ExternalCommand, OutputChunk, ShellState } from './types';

/** Acumula stdout y stderr en el orden en que se escriben. */
export class Io {
  readonly chunks: OutputChunk[] = [];

  out(text: string): void {
    this.write('stdout', text);
  }

  err(text: string): void {
    this.write('stderr', text);
  }

  write(stream: OutputChunk['stream'], text: string): void {
    if (text === '') return;
    const last = this.chunks[this.chunks.length - 1];
    if (last?.stream === stream) last.text += text;
    else this.chunks.push({ stream, text });
  }

  text(stream: OutputChunk['stream']): string {
    return this.chunks
      .filter((c) => c.stream === stream)
      .map((c) => c.text)
      .join('');
  }
}

export interface CommandContext {
  state: ShellState;
  /** Lo que llega por un pipe; `null` si stdin es la terminal. */
  stdin: string | null;
  /** false si la salida va a un pipe (por ejemplo, `ls` pasa a una entrada por línea). */
  stdoutIsTTY: boolean;
  externals: Readonly<Record<string, ExternalCommand>>;
}

export interface CommandOutcome {
  exitCode: number;
  /** Estado nuevo, si el comando lo cambia (cd, history -c). */
  state?: ShellState;
  clear?: boolean;
}

/** Un builtin escribe en `io` y devuelve el exit code (y el estado nuevo, si cambió). */
export type Builtin = (args: string[], ctx: CommandContext, io: Io) => CommandOutcome;

/** Mensaje propio del simulador para algo real que todavía no se simula. */
export function simulatorMessage(text: string): string {
  return `simulador: ${text}\n`;
}

export interface OptSpec {
  /** Nombre del comando, para los mensajes. */
  name: string;
  /** Opciones soportadas sin argumento. */
  flags: string;
  /** Opciones soportadas que llevan argumento. */
  withArg?: string;
  /** Todas las opciones cortas válidas en la herramienta real (incluye las soportadas). */
  known: string;
  /** Líneas que GNU imprime después de un error de opción. */
  usage: string;
  /** Exit code de un error de uso. */
  usageExit: number;
}

export interface ParsedOpts {
  /** Opciones en el orden en que aparecieron. */
  opts: { flag: string; value?: string }[];
  operands: string[];
}

export type OptResult = { ok: true; parsed: ParsedOpts } | { ok: false; exitCode: number };

/**
 * getopt de GNU: permuta (las opciones pueden ir después de los operandos), `--` corta, `-` es un
 * operando y las opciones se pueden agrupar (`-la`). Las opciones válidas que el simulador no
 * implementa responden con un mensaje del simulador, nunca con un éxito falso.
 */
export function parseOpts(args: string[], spec: OptSpec, io: Io): OptResult {
  const parsed: ParsedOpts = { opts: [], operands: [] };
  const withArg = spec.withArg ?? '';
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--') {
      parsed.operands.push(...args.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      io.err(
        simulatorMessage(
          `las opciones largas como ${arg.split('=')[0] ?? arg} todavía no están disponibles en ${spec.name}`,
        ),
      );
      return { ok: false, exitCode: 2 };
    }
    if (!arg.startsWith('-') || arg === '-') {
      parsed.operands.push(arg);
      continue;
    }
    for (let j = 1; j < arg.length; j++) {
      const flag = arg[j] ?? '';
      if (withArg.includes(flag)) {
        let value = arg.slice(j + 1);
        if (value === '') {
          const next = args[i + 1];
          if (next === undefined) {
            io.err(`${spec.name}: option requires an argument -- '${flag}'\n${spec.usage}`);
            return { ok: false, exitCode: spec.usageExit };
          }
          value = next;
          i++;
        }
        parsed.opts.push({ flag, value });
        break;
      }
      if (spec.flags.includes(flag)) {
        parsed.opts.push({ flag });
        continue;
      }
      if (spec.known.includes(flag)) {
        io.err(simulatorMessage(`${spec.name} -${flag} todavía no está disponible`));
        return { ok: false, exitCode: 2 };
      }
      io.err(`${spec.name}: invalid option -- '${flag}'\n${spec.usage}`);
      return { ok: false, exitCode: spec.usageExit };
    }
  }
  return { ok: true, parsed };
}

export function has(parsed: ParsedOpts, flag: string): boolean {
  return parsed.opts.some((o) => o.flag === flag);
}

/** Último valor de una opción con argumento. */
export function lastValue(parsed: ParsedOpts, flag: string): string | undefined {
  return parsed.opts.filter((o) => o.flag === flag).pop()?.value;
}

/**
 * Comillas como `quotef` de coreutils (cat, grep…): solo si el nombre tiene caracteres que el
 * shell interpretaría.
 */
export function quoteIfNeeded(name: string): string {
  if (name !== '' && /^[A-Za-z0-9_./,:@%+=^-]+$/.test(name)) return name;
  return quoteAlways(name);
}

/** Comillas como `quoteaf` de coreutils (ls, head, tail): siempre. */
export function quoteAlways(name: string): string {
  return name.includes("'") ? `"${name}"` : `'${name}'`;
}

/** Divide en líneas conservando el '\n' de cada una. La última puede no tenerlo. */
export function splitLines(text: string): string[] {
  const lines: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') {
      lines.push(text.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}
