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
      withArg: 'ABC',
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
  // Context: -A and -B win over -C, whatever the order (GNU grep).
  let after: number | null = null;
  let before: number | null = null;
  let around = 0;
  for (const { flag, value } of parsed.opts) {
    if (flag === 'A' || flag === 'B' || flag === 'C') {
      if (!/^\d+$/.test(value ?? '')) {
        io.err(`grep: ${value ?? ''}: invalid context length argument\n`);
        return { exitCode: 2 };
      }
      const n = Number(value);
      if (flag === 'A') after = n;
      if (flag === 'B') before = n;
      if (flag === 'C') around = n;
    }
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
  const linesAfter = after ?? around;
  const linesBefore = before ?? around;
  const withContext = linesAfter > 0 || linesBefore > 0;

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
  // Groups of lines that are not next to each other are separated by `--`, across files too.
  let printedAny = false;

  // `grep: X: Is a directory`, as grep 3.11 on Ubuntu 24.04 (reference/outputs).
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

    const lines = splitLines(content).map((raw) => (raw.endsWith('\n') ? raw.slice(0, -1) : raw));
    // A selected line is printed with `:` after the name and number; a context line with `-`.
    const print = (index: number, mark: ':' | '-') => {
      const prefix =
        (withFilename ? `${name}${mark}` : '') + (lineNumbers ? `${index + 1}${mark}` : '');
      io.out(`${prefix}${lines[index] ?? ''}\n`);
    };
    let matches = 0;
    let lastPrinted = -1;
    let afterLeft = 0;
    lines.forEach((line, index) => {
      if (regex.test(line) === invert) {
        if (afterLeft > 0 && !quiet && !count) {
          print(index, '-');
          lastPrinted = index;
          afterLeft--;
        }
        return;
      }
      matches++;
      if (quiet || count) return;
      const first = Math.max(lastPrinted + 1, index - linesBefore);
      const gap = lastPrinted === -1 || first > lastPrinted + 1;
      if (withContext && printedAny && gap) io.out('--\n');
      for (let i = first; i < index; i++) print(i, '-');
      print(index, ':');
      printedAny = true;
      lastPrinted = index;
      afterLeft = linesAfter;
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
