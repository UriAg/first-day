import {
  lastValue,
  parseOpts,
  quoteAlways,
  simulatorMessage,
  splitLines,
  type Builtin,
  type Io,
} from '../command';
import { keyboardStdinMessage } from './cat';
import { READ_ERROR_TEXT, readFile } from './read';

type Which = 'head' | 'tail';

const DIGITS = '0123456789';

interface LineCount {
  n: number;
  /** head: `-n -K` (todo menos las últimas K). tail: `-n +K` (desde la línea K). */
  fromOtherEnd: boolean;
}

// TODO(referencia): las comillas ‘’ salen de quote() de coreutils con un locale UTF-8; con LANG=C
// serían ''. Capturar en el servidor de referencia.
function parseCount(which: Which, raw: string, io: Io): LineCount | null {
  const match = /^([+-]?)(\d+)$/.exec(raw);
  if (match === null) {
    if (/^[+-]?\d+[A-Za-z]+$/.test(raw)) {
      io.err(simulatorMessage(`${which} todavía no acepta sufijos de unidad en -n (${raw})`));
    } else {
      io.err(`${which}: invalid number of lines: ‘${raw}’\n`);
    }
    return null;
  }
  const sign = match[1] ?? '';
  const n = Number(match[2]);
  return { n, fromOtherEnd: which === 'head' ? sign === '-' : sign === '+' };
}

function select(which: Which, content: string, count: LineCount): string {
  const lines = splitLines(content);
  if (which === 'head') {
    return (
      count.fromOtherEnd
        ? lines.slice(0, Math.max(0, lines.length - count.n))
        : lines.slice(0, count.n)
    ).join('');
  }
  if (count.fromOtherEnd) return lines.slice(Math.max(0, count.n - 1)).join('');
  return count.n === 0 ? '' : lines.slice(-count.n).join('');
}

function headOrTail(which: Which): Builtin {
  return (rawArgs, ctx, io) => {
    // Sintaxis obsoleta `head -5`: solo vale como primer argumento.
    const first = rawArgs[0];
    const args =
      first !== undefined && /^-\d+$/.test(first)
        ? ['-n', first.slice(1), ...rawArgs.slice(1)]
        : rawArgs;

    const opts = parseOpts(
      args,
      {
        name: which,
        flags: 'qv' + DIGITS,
        withArg: 'n',
        known: which === 'head' ? 'cnqvz' : 'cfFnqsvz',
        usage: `Try '${which} --help' for more information.\n`,
        usageExit: 1,
      },
      io,
    );
    if (!opts.ok) return { exitCode: opts.exitCode };
    const { parsed } = opts;

    const digit = parsed.opts.find((o) => DIGITS.includes(o.flag));
    if (digit !== undefined) {
      io.err(
        which === 'head'
          ? `head: invalid trailing option -- ${digit.flag}\nTry 'head --help' for more information.\n`
          : `tail: option used in invalid context -- ${digit.flag}\n`,
      );
      return { exitCode: 1 };
    }

    const rawCount = lastValue(parsed, 'n');
    const count =
      rawCount === undefined ? { n: 10, fromOtherEnd: false } : parseCount(which, rawCount, io);
    if (count === null) return { exitCode: 1 };

    const files = parsed.operands.length > 0 ? parsed.operands : ['-'];
    let headers = files.length > 1;
    for (const { flag } of parsed.opts) {
      if (flag === 'q') headers = false;
      if (flag === 'v') headers = true;
    }

    let exitCode = 0;
    let firstHeader = true;
    for (const file of files) {
      let content: string;
      let label = file;
      if (file === '-') {
        if (ctx.stdin === null) {
          io.err(keyboardStdinMessage(which, `${which} archivo`));
          return { exitCode: 2 };
        }
        content = ctx.stdin;
        label = 'standard input';
      } else {
        const read = readFile(ctx.state, file);
        if (!read.ok) {
          io.err(
            read.error === 'EISDIR'
              ? `${which}: error reading ${quoteAlways(file)}: Is a directory\n`
              : `${which}: cannot open ${quoteAlways(file)} for reading: ${READ_ERROR_TEXT[read.error]}\n`,
          );
          exitCode = 1;
          continue;
        }
        content = read.content;
      }
      if (headers) {
        io.out(`${firstHeader ? '' : '\n'}==> ${label} <==\n`);
        firstHeader = false;
      }
      io.out(select(which, content, count));
    }
    return { exitCode };
  };
}

export const head = headOrTail('head');
export const tail = headOrTail('tail');
