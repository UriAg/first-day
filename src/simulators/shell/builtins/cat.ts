import { has, parseOpts, quoteIfNeeded, simulatorMessage, type Builtin } from '../command';
import { READ_ERROR_TEXT, readFile } from './read';

/** Message for a command that, with no files and no pipe, would really wait for the keyboard. */
export function keyboardStdinMessage(name: string, example: string): string {
  return simulatorMessage(
    `${name} sin archivos lee del teclado, y eso todavía no está disponible. Pasale un archivo (${example}) o usalo después de un pipe (comando | ${name})`,
  );
}

export const cat: Builtin = (args, ctx, io) => {
  const opts = parseOpts(
    args,
    {
      name: 'cat',
      flags: 'n',
      known: 'AbeEnstTuv',
      usage: "Try 'cat --help' for more information.\n",
      usageExit: 1,
    },
    io,
  );
  if (!opts.ok) return { exitCode: opts.exitCode };
  const number = has(opts.parsed, 'n');
  const operands = opts.parsed.operands.length > 0 ? opts.parsed.operands : ['-'];

  let lineNumber = 0;
  let atLineStart = true;
  const emit = (text: string) => {
    if (!number) {
      io.out(text);
      return;
    }
    let out = '';
    for (const ch of text) {
      if (atLineStart) {
        lineNumber++;
        out += `${String(lineNumber).padStart(6)}\t`;
      }
      out += ch;
      atLineStart = ch === '\n';
    }
    io.out(out);
  };

  let exitCode = 0;
  let stdinUsed = false;
  for (const operand of operands) {
    if (operand === '-') {
      if (ctx.stdin === null) {
        io.err(keyboardStdinMessage('cat', 'cat archivo'));
        return { exitCode: 2 };
      }
      if (!stdinUsed) emit(ctx.stdin);
      stdinUsed = true;
      continue;
    }
    const read = readFile(ctx.state, operand);
    if (read.ok) {
      // A stand-in file (a dump) copied with `cat a > b` keeps its real size.
      if (read.size !== undefined && !number)
        io.write('stdout', read.content, undefined, read.size);
      else emit(read.content);
    } else {
      io.err(`cat: ${quoteIfNeeded(operand)}: ${READ_ERROR_TEXT[read.error]}\n`);
      exitCode = 1;
    }
  }
  return { exitCode };
};
