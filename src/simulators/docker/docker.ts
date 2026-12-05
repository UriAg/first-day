/** The `docker` command: dispatches to subcommands. */
import { simulatorMessage } from '../shell';
import {
  composeLs,
  composePs,
  images,
  inspectCommand,
  logs,
  ps,
  type ComposeOptions,
} from './commands';
import { exec } from './exec';
import { composeConfig, composeExec, composeLogs } from './compose';
import type { CommandEnv, DockerCommand, Out } from './output';

/** Real docker commands the simulator does not implement yet (they get an honest message). */
const KNOWN = new Set([
  'attach',
  'build',
  'builder',
  'buildx',
  'checkpoint',
  'commit',
  'config',
  'context',
  'cp',
  'create',
  'diff',
  'events',
  'export',
  'history',
  'image',
  'import',
  'info',
  'kill',
  'load',
  'login',
  'logout',
  'manifest',
  'network',
  'node',
  'pause',
  'plugin',
  'port',
  'pull',
  'push',
  'rename',
  'restart',
  'rm',
  'rmi',
  'run',
  'save',
  'search',
  'secret',
  'service',
  'stack',
  'start',
  'stats',
  'stop',
  'swarm',
  'system',
  'tag',
  'top',
  'trust',
  'unpause',
  'update',
  'version',
  'volume',
  'wait',
  'container',
]);

const COMPOSE_KNOWN = new Set([
  'attach',
  'build',
  'config',
  'cp',
  'create',
  'down',
  'events',
  'exec',
  'images',
  'kill',
  'logs',
  'ls',
  'pause',
  'port',
  'pull',
  'push',
  'restart',
  'rm',
  'run',
  'scale',
  'start',
  'stats',
  'stop',
  'top',
  'unpause',
  'up',
  'version',
  'wait',
  'watch',
]);

const notYet = (out: Out, what: string): number => {
  out.err(simulatorMessage(`'${what}' todavía no está disponible en este escenario`));
  return 1;
};

const HELP =
  'Usage:  docker [OPTIONS] COMMAND\n\n' +
  'A self-sufficient runtime for containers\n\n' +
  'Common Commands:\n' +
  '  exec        Execute a command in a running container\n' +
  '  ps          List containers\n' +
  '  images      List images\n' +
  '  logs        Fetch the logs of a container\n' +
  '  inspect     Return low-level information on Docker objects\n' +
  '  compose*    Docker Compose\n\n' +
  "Run 'docker COMMAND --help' for more information on a command.\n\n" +
  simulatorMessage(
    'estos son los comandos de docker disponibles en este escenario; el resto se suma en los próximos actos',
  );

const SUBCOMMANDS: Record<string, DockerCommand> = {
  ps,
  images,
  inspect: inspectCommand(),
  logs,
  exec,
};

/** `docker container …` and `docker image …` management commands. */
const MANAGEMENT: Record<string, Record<string, DockerCommand>> = {
  container: { ls: ps, ps, list: ps, inspect: inspectCommand('container'), logs, exec },
  image: { ls: images, list: images, inspect: inspectCommand('image') },
};

function compose(args: string[], env: CommandEnv, out: Out): number {
  const options: ComposeOptions = { files: [] };
  let i = 0;
  for (; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '-p' || arg === '--project-name') options.project = args[++i] ?? '';
    else if (arg.startsWith('--project-name=')) options.project = arg.slice(15);
    else if (arg === '-f' || arg === '--file') options.files.push(args[++i] ?? '');
    else if (arg.startsWith('--file=')) options.files.push(arg.slice(7));
    else if (arg.startsWith('-')) {
      if (arg === '--help' || arg === '-h') {
        out.out(
          simulatorMessage(
            "la ayuda completa de 'docker compose' todavía no está disponible. En este escenario podés usar: docker compose ps, ls, logs, exec y config",
          ),
        );
        return 0;
      }
      out.err(
        simulatorMessage(
          `la opción ${arg} de docker compose todavía no está disponible en este escenario`,
        ),
      );
      return 1;
    } else break;
  }
  const [sub, ...rest] = args.slice(i);
  if (sub === undefined) {
    out.out(
      simulatorMessage(
        "la ayuda completa de 'docker compose' todavía no está disponible. En este escenario podés usar: docker compose ps, ls, logs, exec y config",
      ),
    );
    return 0;
  }
  if (sub === 'ps') return composePs(options)(rest, env, out);
  if (sub === 'ls') return composeLs(rest, env, out);
  if (sub === 'logs') return composeLogs(options)(rest, env, out);
  if (sub === 'exec') return composeExec(options)(rest, env, out);
  if (sub === 'config') return composeConfig(options)(rest, env, out);
  if (COMPOSE_KNOWN.has(sub)) return notYet(out, `docker compose ${sub}`);
  out.err(`unknown docker command: "compose ${sub}"\n`);
  return 1;
}

/** What Tab completes after `docker`, `docker compose`, `docker container` and `docker image`. */
export const COMPLETIONS = {
  docker: [...Object.keys(SUBCOMMANDS), 'compose', ...KNOWN].sort(),
  compose: [...new Set(['ps', 'ls', 'logs', 'exec', 'config', ...COMPOSE_KNOWN])].sort(),
  container: [
    ...new Set([
      ...Object.keys(MANAGEMENT.container ?? {}),
      'rm',
      'restart',
      'start',
      'stop',
      'run',
    ]),
  ].sort(),
  image: [
    ...new Set([...Object.keys(MANAGEMENT.image ?? {}), 'rm', 'pull', 'push', 'tag', 'build']),
  ].sort(),
};

/** Runs `docker <args>`. Returns the exit code; output and effects go to `out`. */
export function docker(args: string[], env: CommandEnv, out: Out): number {
  const [sub, ...rest] = args;
  if (sub === undefined || sub === '--help' || sub === '-h' || sub === 'help') {
    out.out(HELP);
    return 0;
  }
  if (sub === '--version' || sub === '-v') {
    out.out('Docker version 27.3.1, build ce12230\n');
    return 0;
  }
  if (sub.startsWith('-')) {
    out.err(
      simulatorMessage(
        `las opciones globales de docker (${sub}) todavía no están disponibles en este escenario`,
      ),
    );
    return 1;
  }
  if (sub === 'compose') return compose(rest, env, out);
  const command = SUBCOMMANDS[sub];
  if (command) return command(rest, env, out);
  const group = MANAGEMENT[sub];
  if (group) {
    const [action, ...actionArgs] = rest;
    const groupCommand = action === undefined ? undefined : group[action];
    if (groupCommand) return groupCommand(actionArgs, env, out);
    return notYet(out, `docker ${sub}${action ? ` ${action}` : ''}`);
  }
  if (KNOWN.has(sub)) return notYet(out, `docker ${sub}`);
  out.err(`docker: '${sub}' is not a docker command.\nSee 'docker --help'\n`);
  return 1;
}
