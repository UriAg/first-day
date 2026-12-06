/**
 * Dockerfile parsing: the instructions Lumen's Dockerfiles use (FROM, RUN, COPY, WORKDIR, ENV,
 * USER, EXPOSE, CMD, ENTRYPOINT), comments and `\` line continuations. Other real instructions
 * (ARG, LABEL, ADD…) are reported as not simulated; unknown ones get BuildKit's parse error.
 */

export type Instruction =
  | { kind: 'FROM'; line: number; image: string; as?: string }
  | { kind: 'RUN'; line: number; command: string }
  | { kind: 'COPY'; line: number; from?: string; sources: string[]; dest: string; text: string }
  | { kind: 'WORKDIR'; line: number; path: string }
  | { kind: 'ENV'; line: number; pairs: [string, string][] }
  | { kind: 'USER'; line: number; user: string }
  | { kind: 'EXPOSE'; line: number; ports: string[] }
  | { kind: 'CMD' | 'ENTRYPOINT'; line: number; argv: string[]; shellForm: boolean };

export type ParsedDockerfile =
  | { ok: true; instructions: Instruction[] }
  /** `error` is BuildKit's text after `ERROR: failed to build: failed to solve: `. */
  | { ok: false; error: string }
  /** A real instruction the simulator does not build: the simulator's own message. */
  | { ok: false; unsupported: string };

const REAL = new Set([
  'ADD',
  'ARG',
  'HEALTHCHECK',
  'LABEL',
  'MAINTAINER',
  'ONBUILD',
  'SHELL',
  'STOPSIGNAL',
  'VOLUME',
]);

/** Logical lines with the number of the line where each starts. */
function logicalLines(text: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  let current: { line: number; text: string } | undefined;
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    const trimmed = line.trim();
    if (!current && (trimmed === '' || trimmed.startsWith('#'))) return;
    if (current && trimmed.startsWith('#')) return;
    const continued = /\\\s*$/.test(line);
    const body = continued ? line.replace(/\\\s*$/, '') : line;
    if (current) current.text += body;
    else current = { line: i + 1, text: body };
    if (!continued) {
      out.push({ line: current.line, text: current.text.trim() });
      current = undefined;
    }
  });
  if (current) out.push({ line: current.line, text: current.text.trim() });
  return out;
}

/** JSON exec form (`["node", "dist/main.js"]`) or undefined if it is not one. */
function execForm(text: string): string[] | undefined {
  if (!text.startsWith('[')) return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed) && parsed.every((x) => typeof x === 'string')) return parsed;
  } catch {
    return undefined;
  }
  return undefined;
}

function parseEnv(rest: string): [string, string][] | undefined {
  if (!rest.includes('=')) {
    const [name, ...value] = rest.split(/\s+/);
    return name ? [[name, value.join(' ')]] : undefined;
  }
  const pairs: [string, string][] = [];
  const re = /([A-Za-z_][A-Za-z0-9_]*)=("([^"]*)"|'([^']*)'|(\S*))/g;
  for (const m of rest.matchAll(re)) {
    pairs.push([m[1] ?? '', m[3] ?? m[4] ?? m[5] ?? '']);
  }
  return pairs.length ? pairs : undefined;
}

export function parseDockerfile(text: string): ParsedDockerfile {
  const instructions: Instruction[] = [];
  for (const { line, text: body } of logicalLines(text)) {
    const match = /^(\S+)\s*(.*)$/s.exec(body);
    const keyword = (match?.[1] ?? '').toUpperCase();
    const rest = (match?.[2] ?? '').trim();
    switch (keyword) {
      case 'FROM': {
        const m = /^(\S+)(?:\s+AS\s+(\S+))?$/i.exec(rest);
        if (!m) return { ok: false, unsupported: `FROM ${rest}` };
        instructions.push({
          kind: 'FROM',
          line,
          image: m[1] ?? '',
          ...(m[2] ? { as: m[2].toLowerCase() } : {}),
        });
        break;
      }
      case 'RUN':
        if (rest.startsWith('[') || rest.startsWith('--'))
          return { ok: false, unsupported: `RUN ${rest}` };
        instructions.push({ kind: 'RUN', line, command: rest });
        break;
      case 'COPY': {
        const words = rest.split(/\s+/).filter(Boolean);
        let from: string | undefined;
        while (words[0]?.startsWith('--')) {
          const flag = words.shift() ?? '';
          if (flag.startsWith('--from=')) from = flag.slice(7);
          else return { ok: false, unsupported: `COPY ${flag}` };
        }
        if (rest.includes('[') || words.length < 2)
          return { ok: false, unsupported: `COPY ${rest}` };
        const dest = words.pop() ?? '';
        instructions.push({
          kind: 'COPY',
          line,
          ...(from !== undefined ? { from } : {}),
          sources: words,
          dest,
          text: rest,
        });
        break;
      }
      case 'WORKDIR':
        instructions.push({ kind: 'WORKDIR', line, path: rest });
        break;
      case 'ENV': {
        const pairs = parseEnv(rest);
        if (!pairs) return { ok: false, unsupported: `ENV ${rest}` };
        instructions.push({ kind: 'ENV', line, pairs });
        break;
      }
      case 'USER':
        instructions.push({ kind: 'USER', line, user: rest });
        break;
      case 'EXPOSE':
        instructions.push({
          kind: 'EXPOSE',
          line,
          ports: rest
            .split(/\s+/)
            .filter(Boolean)
            .map((p) => (p.includes('/') ? p : `${p}/tcp`)),
        });
        break;
      case 'CMD':
      case 'ENTRYPOINT': {
        const argv = execForm(rest);
        instructions.push({
          kind: keyword,
          line,
          argv: argv ?? ['/bin/sh', '-c', rest],
          shellForm: argv === undefined,
        });
        break;
      }
      default:
        if (REAL.has(keyword)) return { ok: false, unsupported: keyword };
        return {
          ok: false,
          error: `dockerfile parse error on line ${line}: unknown instruction: ${match?.[1] ?? ''}`,
        };
    }
  }
  if (instructions[0]?.kind !== 'FROM') {
    return {
      ok: false,
      error:
        instructions.length === 0
          ? 'the Dockerfile cannot be empty'
          : `dockerfile parse error on line ${instructions[0]?.line ?? 1}: no build stage in current context`,
    };
  }
  return { ok: true, instructions };
}

/** `.dockerignore` patterns: one per line, `#` comments, `!` exceptions. */
export function parseDockerignore(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#'))
    .map((l) => l.replace(/^\/+/, '').replace(/\/+$/, ''));
}

function globToRegExp(pattern: string): RegExp {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i] ?? '';
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        re += '.*';
        i++;
        if (pattern[i + 1] === '/') i++;
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/**
 * Whether `path` (relative to the context) is excluded. A pattern that matches a directory
 * excludes everything under it; the last matching pattern wins (`!` re-includes).
 */
export function ignored(path: string, patterns: string[]): boolean {
  let excluded = false;
  for (const raw of patterns) {
    const negate = raw.startsWith('!');
    const pattern = negate ? raw.slice(1) : raw;
    const re = globToRegExp(pattern);
    const parts = path.split('/');
    const hit = parts.some((_, i) => re.test(parts.slice(0, i + 1).join('/')));
    if (hit) excluded = !negate;
  }
  return excluded;
}
