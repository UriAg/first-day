/** A compose file's variables: the `.env` and the shell's, and how they fill the file. */
import { lookup } from '../shell';
import type { CommandEnv } from './output';
import { unquote, type Yaml } from './yaml';

/**
 * Variables for interpolation: the project directory's `.env` (or the `--env-file` files, read
 * from the current folder), overridden by the shell's environment.
 */
export function projectVars(
  env: CommandEnv,
  dir: string,
  envFiles?: string[],
): Record<string, string> {
  const { shell } = env;
  const paths = envFiles?.length ? envFiles : [`${dir === '/' ? '' : dir}/.env`];
  const vars: Record<string, string> = {};
  for (const path of paths) {
    const found = lookup(shell.fs, shell.cwd, path, shell.user);
    if (found.ok && found.node.kind === 'file')
      Object.assign(vars, parseDotenv(found.node.content));
  }
  return { ...vars, ...shell.env };
}

/** `KEY=VALUE` lines of a `.env`, as Compose reads them. */
export function parseDotenv(text: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const at = line.indexOf('=');
    if (at <= 0) continue;
    // A comment may follow the value: after a space, or after its closing quote.
    const value = line
      .slice(at + 1)
      .replace(/^(\s*(?:"(?:\\.|[^"\\])*"|'[^']*'))\s*#.*$/, '$1')
      .replace(/^(?!\s*["'])(|.*?\s)#.*$/, '$1');
    vars[
      line
        .slice(0, at)
        .replace(/^export\s+/, '')
        .trim()
    ] = unquote(value);
  }
  return vars;
}

/** `${VAR}`, `${VAR:-default}`, `${VAR-default}`, `$VAR` and `$$`, as Compose interpolates. */
function interpolate(text: string, vars: Record<string, string>, missing: Set<string>): string {
  return text.replace(
    /\$\$|\$\{([A-Za-z_][A-Za-z0-9_]*)(?:(:?-)([^}]*))?\}|\$([A-Za-z_][A-Za-z0-9_]*)/g,
    (match, braced?: string, op?: string, fallback?: string, bare?: string) => {
      if (match === '$$') return '$';
      const name = braced ?? bare ?? '';
      const value = vars[name];
      if (op === ':-') return value ? value : (fallback ?? '');
      if (op === '-') return value ?? fallback ?? '';
      if (value === undefined) missing.add(name);
      return value ?? '';
    },
  );
}

export function interpolateAll(
  value: Yaml,
  vars: Record<string, string>,
  missing: Set<string>,
): Yaml {
  if (typeof value === 'string') return interpolate(value, vars, missing);
  if (Array.isArray(value)) return value.map((v) => interpolateAll(v, vars, missing));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, interpolateAll(v, vars, missing)]),
    );
  return value;
}
