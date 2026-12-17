/**
 * Pieces shared by the builtins: interleaved output, execution context and GNU getopt-style
 * option parsing.
 */
import type { ExternalCommand, MeasuredLine, OutputChunk, ShellState } from './types';

/** Collects stdout and stderr in the order they are written. */
export class Io {
  readonly chunks: OutputChunk[] = [];

  out(text: string): void {
    this.write('stdout', text);
  }

  err(text: string): void {
    this.write('stderr', text);
  }

  /**
   * `at`: simulated time the text appears (see `OutputChunk.at`). `bytes`: what the text stands
   * for, if it is a shorter stand-in (see `OutputChunk.bytes`).
   */
  write(stream: OutputChunk['stream'], text: string, at?: number, bytes?: number): void {
    if (text === '') return;
    const last = this.chunks[this.chunks.length - 1];
    if (
      last?.stream === stream &&
      last.at === at &&
      bytes === undefined &&
      last.bytes === undefined
    ) {
      last.text += text;
      return;
    }
    const chunk: OutputChunk = { stream, text };
    if (at !== undefined) chunk.at = at;
    if (bytes !== undefined) chunk.bytes = bytes;
    this.chunks.push(chunk);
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
  /** What comes through a pipe; `null` if stdin is the terminal. */
  stdin: string | null;
  /** false if output goes to a pipe (for example, `ls` switches to one entry per line). */
  stdoutIsTTY: boolean;
  /** false if stderr goes into a pipe (`2>&1 |`). */
  stderrIsTTY: boolean;
  externals: Readonly<Record<string, ExternalCommand>>;
  /** The line runs without any terminal (`ssh host cmd`, `docker exec` without `-t`). */
  noTerminal?: boolean;
  /** The answer typed to a question the command asked before (see `ExternalContext.answer`). */
  answer?: string;
  /** Where `du` and `ls -l` note the sizes they print (see `MeasuredLine`). */
  measured?: MeasuredLine[];
}

export interface CommandOutcome {
  exitCode: number;
  /** New state, if the command changes it (cd, history -c). */
  state?: ShellState;
  clear?: boolean;
}

/** A builtin writes to `io` and returns the exit code (and the new state, if it changed). */
export type Builtin = (args: string[], ctx: CommandContext, io: Io) => CommandOutcome;

/** The simulator's own message for something real that is not simulated yet. */
export function simulatorMessage(text: string): string {
  return `simulador: ${text}\n`;
}

export interface OptSpec {
  /** Command name, for messages. */
  name: string;
  /** Supported options without an argument. */
  flags: string;
  /** Supported options that take an argument. */
  withArg?: string;
  /** All short options valid in the real tool (including the supported ones). */
  known: string;
  /** Lines GNU prints after an option error. */
  usage: string;
  /** Exit code of a usage error. */
  usageExit: number;
}

export interface ParsedOpts {
  /** Options in the order they appeared. */
  opts: { flag: string; value?: string }[];
  operands: string[];
}

export type OptResult = { ok: true; parsed: ParsedOpts } | { ok: false; exitCode: number };

/**
 * GNU getopt: permutes (options can come after operands), `--` ends options, `-` is an
 * operand and options can be grouped (`-la`). Valid options the simulator does not implement
 * answer with a simulator message, never with a fake success.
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

/** Last value of an option with an argument. */
export function lastValue(parsed: ParsedOpts, flag: string): string | undefined {
  return parsed.opts.filter((o) => o.flag === flag).pop()?.value;
}

/**
 * Quoting like coreutils `quotef` (cat, grep…): only if the name has characters the shell
 * would interpret.
 */
export function quoteIfNeeded(name: string): string {
  if (name !== '' && /^[A-Za-z0-9_./,:@%+=^-]+$/.test(name)) return name;
  return quoteAlways(name);
}

/** Quoting like coreutils `quoteaf` (ls, head, tail): always. */
export function quoteAlways(name: string): string {
  return name.includes("'") ? `"${name}"` : `'${name}'`;
}

/** Splits into lines keeping each '\n'. The last one may lack it. */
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
