/**
 * `printenv` and `env`, as in coreutils. Containers need them (`docker exec c printenv`); on the
 * host they print the session environment.
 */
import { simulatorMessage, type Builtin } from '../command';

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
