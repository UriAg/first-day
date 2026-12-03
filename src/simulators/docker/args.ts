/**
 * Flag parser in the style of Cobra/pflag, which the Docker CLI uses: flags in any order,
 * grouped short flags (`-it`), `--flag=value`, `--flag value`, `-n5` and `--`.
 */
import { simulatorMessage } from '../shell';

export interface FlagSpec {
  long: string;
  short?: string;
  /** true if it takes a value. */
  value?: boolean;
}

export interface CommandSpec {
  /** For messages: `docker ps`, `docker compose ps`. */
  path: string;
  flags: FlagSpec[];
  /** Real flags of the command that the simulator does not implement (long names). */
  unsupported?: string[];
  /** false for `exec`/`run`: flags end at the first operand, the rest are the command's args. */
  interspersed?: boolean;
}

export interface ParsedFlags {
  /** Values by long name, in order. Boolean flags store `'true'` or `'false'`. */
  values: Map<string, string[]>;
  operands: string[];
}

export type ParseResult =
  { ok: true; flags: ParsedFlags } | { ok: false; stderr: string; exitCode: number };

const fail = (spec: CommandSpec, message: string): ParseResult => ({
  ok: false,
  stderr: `${message}\nSee '${spec.path} --help'.\n`,
  exitCode: 125,
});

const unsupported = (spec: CommandSpec, flag: string): ParseResult => ({
  ok: false,
  stderr: simulatorMessage(`${spec.path} ${flag} todavía no está disponible en este escenario`),
  exitCode: 2,
});

export function parseFlags(args: string[], spec: CommandSpec): ParseResult {
  const values = new Map<string, string[]>();
  const operands: string[] = [];
  const interspersed = spec.interspersed ?? true;
  const add = (flag: FlagSpec, value: string) => {
    values.set(flag.long, [...(values.get(flag.long) ?? []), value]);
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--') {
      operands.push(...args.slice(i + 1));
      break;
    }
    if (!arg.startsWith('-') || arg === '-') {
      operands.push(arg);
      if (!interspersed) {
        operands.push(...args.slice(i + 1));
        break;
      }
      continue;
    }
    if (arg.startsWith('--')) {
      const [name = '', inline] = splitOnce(arg.slice(2), '=');
      const flag = spec.flags.find((f) => f.long === name);
      if (flag === undefined) {
        if (name === 'help')
          return { ok: true, flags: { values: new Map([['help', ['true']]]), operands: [] } };
        if (spec.unsupported?.includes(name)) return unsupported(spec, `--${name}`);
        return fail(spec, `unknown flag: --${name}`);
      }
      if (flag.value) {
        let value = inline;
        if (value === undefined) {
          value = args[i + 1];
          if (value === undefined) return fail(spec, `flag needs an argument: --${name}`);
          i++;
        }
        add(flag, value);
      } else {
        add(flag, inline ?? 'true');
      }
      continue;
    }
    // Short flags, possibly grouped: -it, -n5, -n 5.
    for (let j = 1; j < arg.length; j++) {
      const letter = arg[j] ?? '';
      const flag = spec.flags.find((f) => f.short === letter);
      if (flag === undefined) {
        if (letter === 'h')
          return { ok: true, flags: { values: new Map([['help', ['true']]]), operands: [] } };
        return fail(spec, `unknown shorthand flag: '${letter}' in ${arg}`);
      }
      if (flag.value) {
        let value = arg.slice(j + 1);
        if (value.startsWith('=')) value = value.slice(1);
        if (value === '') {
          const next = args[i + 1];
          if (next === undefined)
            return fail(spec, `flag needs an argument: '${letter}' in -${letter}`);
          value = next;
          i++;
        }
        add(flag, value);
        break;
      }
      add(flag, 'true');
    }
  }
  return { ok: true, flags: { values, operands } };
}

function splitOnce(text: string, sep: string): [string, string | undefined] {
  const index = text.indexOf(sep);
  return index === -1 ? [text, undefined] : [text.slice(0, index), text.slice(index + 1)];
}

export function flagBool(flags: ParsedFlags, long: string): boolean {
  const last = flags.values.get(long)?.at(-1);
  return last !== undefined && last !== 'false';
}

export function flagValue(flags: ParsedFlags, long: string): string | undefined {
  return flags.values.get(long)?.at(-1);
}

export function flagValues(flags: ParsedFlags, long: string): string[] {
  return flags.values.get(long) ?? [];
}
