/**
 * Lines read by meaning, for the guards and reactions that look at what a line does: its
 * pipelines (with `2>&1`), the `docker` calls in it (also through `ssh prod-01 …`), and
 * `docker compose` calls with their global options, subcommand, flags and services.
 */
import { parse, tokenize } from '../../../simulators/shell';

type Token = Extract<ReturnType<typeof tokenize>, { ok: true }>['tokens'][number];
type Word = Extract<Token, { type: 'word' }>['word'];

/** A command of a pipeline: its words as typed (variables as `$NAME`), and `2>&1`. */
export interface Command {
  words: string[];
  mergeStderr: boolean;
}

/** A word as typed (variables as `$NAME`). */
export const wordText = (word: Word): string =>
  word.segments
    .map((s) =>
      s.kind === 'text'
        ? s.text
        : s.kind === 'var'
          ? `$${s.name}`
          : s.kind === 'subst'
            ? `$(${s.line})`
            : `~${s.user}`,
    )
    .join('');

/** `ssh prod-01 docker ps` runs `docker ps` on the server: the words after the host. */
export function unwrapSsh(words: string[]): string[] {
  if (words[0] !== 'ssh') return words;
  const host = words.findIndex((w, i) => i > 0 && !w.startsWith('-'));
  return host === -1 ? [] : words.slice(host + 1);
}

/**
 * The pipelines of a line (`a | b && c`), or [] if the simulated shell cannot parse it. A
 * one-shot `ssh host cmd | grep x` is read as `cmd | grep x`: the output is the same.
 */
export function pipelines(line: string): Command[][] {
  const parsed = parse(line);
  if (!parsed.ok) return [];
  return parsed.items.map((item) =>
    item.pipeline.commands.map((c, i) => {
      const words = c.words.map(wordText);
      return { words: i === 0 ? unwrapSsh(words) : words, mergeStderr: c.mergeStderr ?? false };
    }),
  );
}

/** The words of a line split naively (also for lines the shell cannot parse, like `> .env`). */
export function rawWords(line: string): string[][] {
  const tokens = tokenize(line);
  if (tokens.ok) {
    const parts: string[][] = [[]];
    for (const t of tokens.tokens) {
      if (t.type === 'op') parts.push([]);
      else if (t.type === 'word') parts.at(-1)?.push(wordText(t.word));
    }
    return parts.map(unwrapSsh).filter((p) => p.length > 0);
  }
  return line
    .split(/&&|\|\||;|\|/)
    .map((part) => unwrapSsh(part.trim().split(/\s+/).filter(Boolean)))
    .filter((p) => p.length > 0);
}

/** A command's words without the `NAME=value` assignments in front (`API_TAG=x docker …`). */
export function withoutAssignments(words: string[]): string[] {
  const at = words.findIndex((w) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w));
  return at === -1 ? [] : words.slice(at);
}

/** Options of `sudo` that take a value (`-u root`). */
const SUDO_VALUE_FLAGS = new Set([
  '-u',
  '--user',
  '-g',
  '--group',
  '-C',
  '-D',
  '-h',
  '-p',
  '-r',
  '-t',
]);

/** A command's words without a `sudo` (and its options) in front (Act 8: `sudo docker …`). */
export function withoutSudo(words: string[]): string[] {
  if (words[0] !== 'sudo') return words;
  let i = 1;
  for (; i < words.length; i++) {
    const w = words[i] ?? '';
    if (w === '--') {
      i++;
      break;
    }
    if (!w.startsWith('-')) break;
    if (SUDO_VALUE_FLAGS.has(w)) i++;
  }
  return words.slice(i);
}

/** Every `docker …` call of the line, as words starting with `docker` (a `sudo` in front, too). */
export const dockerCalls = (line: string): string[][] =>
  rawWords(line)
    .map((w) => withoutSudo(withoutAssignments(w)))
    .filter((w) => w[0] === 'docker');

// --- docker ---

const CONTAINER_ALIASES: Record<string, string> = {
  ls: 'ps',
  list: 'ps',
  remove: 'rm',
};

/** Flags that take a value, for the commands the guards and reactions read. */
const DOCKER_VALUE_FLAGS = new Set(['-t', '--time', '--timeout', '-s', '--signal']);

export interface DockerCall {
  /** `rm`, `stop`, `prune`…: `docker container rm` gives `rm`, `docker image rm` gives `rmi`. */
  sub: string;
  /** `image`, `volume`, `network`, `system`, `builder`, `container`, or '' for top-level. */
  group: string;
  args: string[];
  /** Arguments that are not flags (nor values of the flags above). */
  operands: string[];
}

function operandsOf(args: string[], withValue: Set<string>): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (withValue.has(a)) i++;
    else if (!a.startsWith('-')) out.push(a);
  }
  return out;
}

/** A `docker …` call read by meaning (not for `docker compose`: see `composeCall`). */
export function dockerCall(words: string[]): DockerCall | null {
  if (words[0] !== 'docker') return null;
  const [first = '', second = '', ...rest] = words.slice(1);
  if (first === 'compose' || first === '') return null;
  const groups = ['container', 'image', 'volume', 'network', 'system', 'builder'];
  if (groups.includes(first)) {
    let sub = CONTAINER_ALIASES[second] ?? second;
    if (first === 'image' && sub === 'rm') sub = 'rmi';
    const group = first === 'container' ? '' : first;
    return { sub, group, args: rest, operands: operandsOf(rest, DOCKER_VALUE_FLAGS) };
  }
  const args = words.slice(2);
  return { sub: first, group: '', args, operands: operandsOf(args, DOCKER_VALUE_FLAGS) };
}

// --- docker compose ---

/** Global `docker compose` options that take a value. */
const COMPOSE_GLOBALS = new Set([
  'p',
  'project-name',
  'f',
  'file',
  'project-directory',
  'env-file',
  'profile',
  'ansi',
  'progress',
  'parallel',
]);

/** Subcommand flags that take a value (so their value is not read as a service). */
const COMPOSE_VALUE_FLAGS = new Set([
  '-t',
  '--timeout',
  '--scale',
  '--wait-timeout',
  '--pull',
  '--exit-code-from',
  '--attach',
  '--no-attach',
  '--tail',
  '-n',
  '--since',
  '--until',
  '--index',
  '-s',
  '--signal',
  '-e',
  '--env',
  '-u',
  '--user',
  '-w',
  '--workdir',
]);

export interface ComposeCall {
  /** Global options by name without dashes (`p`, `file`…), each with its values. */
  globals: Map<string, string[]>;
  sub: string;
  args: string[];
  /** The services it names (for `exec` and `run`, only the first operand). */
  services: string[];
}

export function composeCall(words: string[]): ComposeCall | null {
  if (words[0] !== 'docker' || words[1] !== 'compose') return null;
  const rest = words.slice(2);
  const globals = new Map<string, string[]>();
  let i = 0;
  for (; i < rest.length; i++) {
    const arg = rest[i] ?? '';
    if (!arg.startsWith('-')) break;
    const [name = '', inline] = arg.replace(/^--?/, '').split(/=(.*)/s);
    if (COMPOSE_GLOBALS.has(name)) {
      const value = inline ?? rest[++i] ?? '';
      globals.set(name, [...(globals.get(name) ?? []), value]);
    }
  }
  const [sub = '', ...args] = rest.slice(i);
  const operands = operandsOf(args, COMPOSE_VALUE_FLAGS);
  const services = sub === 'exec' || sub === 'run' ? operands.slice(0, 1) : operands;
  return { globals, sub, args, services };
}

/** `-d`, `--detach` or a group of short flags with `d` (`-dV`). */
export const hasShort = (args: string[], short: string, long: string): boolean =>
  args.some(
    (a) =>
      a === `--${long}` ||
      a.startsWith(`--${long}=`) ||
      (/^-[a-zA-Z]+$/.test(a) && a.slice(1).includes(short)),
  );

/** The call names a file or a project directory: it does not depend on the folder. */
export const namesTheFile = (call: ComposeCall): boolean =>
  ['f', 'file', 'project-directory'].some((g) => call.globals.has(g));
