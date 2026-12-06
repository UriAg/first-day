/**
 * `printenv` and `env`, as in coreutils. Containers need them (`docker exec c printenv`); on the
 * host they print the session environment.
 */
import { simulatorMessage, type Builtin } from '../command';
import { without } from '../fs';

function listEnv(env: Record<string, string>): string {
  return Object.entries(env)
    .map(([key, value]) => `${key}=${value}\n`)
    .join('');
}

export const printenv: Builtin = (args, ctx, io) => {
  const option = args.find((a) => a.startsWith('-') && a !== '--');
  if (option !== undefined) {
    io.err(simulatorMessage(`printenv ${option} todavía no está disponible`));
    return { exitCode: 2 };
  }
  const names = args.filter((a) => a !== '--');
  if (names.length === 0) {
    io.out(listEnv(ctx.state.env));
    return { exitCode: 0 };
  }
  // Like coreutils: prints the values it finds and exits 1 if any is missing.
  let missing = false;
  for (const name of names) {
    const value = ctx.state.env[name];
    if (value === undefined) missing = true;
    else io.out(value + '\n');
  }
  return { exitCode: missing ? 1 : 0 };
};

export const env: Builtin = (args, ctx, io) => {
  if (args.length > 0) {
    io.err(simulatorMessage('env con opciones o con un comando todavía no está disponible'));
    return { exitCode: 2 };
  }
  io.out(listEnv(ctx.state.env));
  return { exitCode: 0 };
};

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * bash's `export`: `export NAME=value` and `export NAME` put the variable in the environment of
 * the commands this session runs, until the session ends; `export` alone lists them.
 */
export const exportBuiltin: Builtin = (args, ctx, io) => {
  if (args.length === 0 || (args.length === 1 && args[0] === '-p')) {
    const lines = Object.keys(ctx.state.env)
      .sort()
      .map((k) => `declare -x ${k}="${(ctx.state.env[k] ?? '').replace(/(["\\$`])/g, '\\$1')}"\n`);
    io.out(lines.join(''));
    return { exitCode: 0 };
  }
  const option = args.find((a) => a.startsWith('-') && a !== '--');
  if (option !== undefined) {
    io.err(simulatorMessage(`export ${option} todavía no está disponible`));
    return { exitCode: 2 };
  }
  let state = ctx.state;
  let exitCode = 0;
  for (const arg of args.filter((a) => a !== '--')) {
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (!NAME.test(name)) {
      io.err(`bash: export: \`${arg}': not a valid identifier\n`);
      exitCode = 1;
      continue;
    }
    const value = eq === -1 ? (state.locals?.[name] ?? state.env[name]) : arg.slice(eq + 1);
    const locals = without(state.locals ?? {}, name);
    state = {
      ...state,
      locals,
      exported: [...new Set([...(state.exported ?? []), name])],
      // `export NAME` of an unset variable marks it exported without a value: env lacks it.
      env: value === undefined ? state.env : { ...state.env, [name]: value },
    };
  }
  return { exitCode, state };
};

/** bash's `unset NAME…`: removes the variables (exported or not). */
export const unset: Builtin = (args, ctx, io) => {
  const option = args.find((a) => a.startsWith('-') && a !== '-v' && a !== '--');
  if (option !== undefined) {
    io.err(simulatorMessage(`unset ${option} todavía no está disponible`));
    return { exitCode: 2 };
  }
  let env = { ...ctx.state.env };
  let locals = { ...ctx.state.locals };
  let exitCode = 0;
  for (const name of args.filter((a) => a !== '-v' && a !== '--')) {
    if (!NAME.test(name)) {
      io.err(`bash: unset: \`${name}': not a valid identifier\n`);
      exitCode = 1;
      continue;
    }
    env = without(env, name);
    locals = without(locals, name);
  }
  return { exitCode, state: { ...ctx.state, env, locals } };
};
