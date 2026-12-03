import { has, parseOpts, simulatorMessage, splitLines, type Builtin } from '../command';
import { keyboardStdinMessage } from './cat';
import { READ_ERROR_TEXT, readFile } from './read';
import { toJsSource, type RegexSyntax } from './regex';

const USAGE =
  "Usage: grep [OPTION]... PATTERNS [FILE]...\nTry 'grep --help' for more information.\n";

export const grep: Builtin = (args, ctx, io) => {
  const opts = parseOpts(
    args,
    {
      name: 'grep',
      flags: 'icvnyEFGHhqs',
      known: 'ABCDEFGHILPRTUVZabcdefhilmnoqrsuvwxyz0123456789',
      usage: USAGE,
      usageExit: 2,
    },
    io,
  );
  if (!opts.ok) return { exitCode: opts.exitCode };
  const { parsed } = opts;

  const [pattern, ...fileArgs] = parsed.operands;
  if (pattern === undefined) {
    io.err(USAGE);
    return { exitCode: 2 };
  }

  let syntax: RegexSyntax = 'basic';
  let forceFilename: boolean | null = null;
  for (const { flag } of parsed.opts) {
    if (flag === 'E') syntax = 'extended';
    if (flag === 'F') syntax = 'fixed';
    if (flag === 'G') syntax = 'basic';
    if (flag === 'H') forceFilename = true;
    if (flag === 'h') forceFilename = false;
  }
  const ignoreCase = has(parsed, 'i') || has(parsed, 'y');
  const invert = has(parsed, 'v');
  const count = has(parsed, 'c');
  const lineNumbers = has(parsed, 'n');
  const quiet = has(parsed, 'q');
  const silent = has(parsed, 's');

  const converted = toJsSource(pattern, syntax);
  if (!converted.ok) {
    io.err(
      'grepError' in converted
        ? `grep: ${converted.grepError}\n`
        : simulatorMessage(converted.unsupported),
    );
    return { exitCode: 2 };
  }
  let regex: RegExp;
  try {
    regex = new RegExp(converted.source, ignoreCase ? 'i' : '');
  } catch {
    io.err(simulatorMessage(`grep no pudo interpretar la expresión regular '${pattern}'`));
    return { exitCode: 2 };
  }

  const files = fileArgs.length > 0 ? fileArgs : ['-'];
  const withFilename = forceFilename ?? files.length > 1;
  let matchedAny = false;
  let errored = false;

  // TODO(referencia): `grep: X: Is a directory` es el mensaje de grep >= 3.4; confirmar la versión del
  // servidor de referencia.
  for (const file of files) {
    let content: string;
    let name = file;
    if (file === '-') {
      if (ctx.stdin === null) {
        io.err(keyboardStdinMessage('grep', 'grep patrón archivo'));
        return { exitCode: 2 };
      }
      content = ctx.stdin;
      name = '(standard input)';
    } else {
      const read = readFile(ctx.state, file);
      if (!read.ok) {
        if (!silent) io.err(`grep: ${file}: ${READ_ERROR_TEXT[read.error]}\n`);
        errored = true;
        continue;
      }
      content = read.content;
    }

    let matches = 0;
    splitLines(content).forEach((rawLine, index) => {
      const line = rawLine.endsWith('\n') ? rawLine.slice(0, -1) : rawLine;
      if (regex.test(line) === invert) return;
      matches++;
      if (quiet || count) return;
      const prefix = (withFilename ? `${name}:` : '') + (lineNumbers ? `${index + 1}:` : '');
      io.out(`${prefix}${line}\n`);
    });
    if (count && !quiet) io.out(`${withFilename ? `${name}:` : ''}${matches}\n`);
    if (matches > 0) {
      matchedAny = true;
      if (quiet) return { exitCode: 0 };
    }
  }

  if (errored) return { exitCode: 2 };
  return { exitCode: matchedAny ? 0 : 1 };
};
