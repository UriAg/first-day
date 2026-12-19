/** The `docker` command: dispatches to subcommands. */
import { groupHelp } from './help';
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
import { cp } from './cp';
import { exec } from './exec';
import { volume } from './volumes';
import { network } from './network';
import { composeConfig, composeExec, composeLogs } from './compose';
import {
  composeDown,
  composeRestart,
  composeStart,
  composeStop,
  composeUp,
} from './compose-lifecycle';
import { COMPOSE_VERSION, ENGINE_BUILD, ENGINE_VERSION } from './compose-project';
import { kill, restart, rm, start, stop } from './lifecycle';
import { build, historyCommand, push, tagCommand } from './image-commands';
import { pullCommand, rmiCommand } from './pull';
import { run } from './run';
import { stats } from './stats';
import { updateCommand } from './update';
import { builderPrune, containerPrune, imagePrune, system } from './system';
import type { CommandEnv, DockerCommand, Out } from './output';
import { UNAVAILABLE } from './hosttools';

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

const COMPOSE_HELP = groupHelp(
  'docker compose [OPTIONS] COMMAND',
  'Define and run multi-container applications with Docker',
  [
    ['config', 'Parse, resolve and render compose file in canonical format'],
    ['down', 'Stop and remove containers, networks'],
    ['exec', 'Execute a command in a running container'],
    ['logs', 'View output from containers'],
    ['ls', 'List running compose projects'],
    ['ps', 'List containers'],
    ['restart', 'Restart service containers'],
    ['start', 'Start services'],
    ['stop', 'Stop services'],
    ['up', 'Create and start containers'],
    ['version', 'Show the Docker Compose version information'],
  ],
  'docker compose',
);

const notYet = (out: Out, what: string): number => {
  out.err(simulatorMessage(`'${what}' todavía no está disponible en este escenario`));
  return 1;
};

const HELP =
  'Usage:  docker [OPTIONS] COMMAND\n\n' +
  'A self-sufficient runtime for containers\n\n' +
  'Common Commands:\n' +
  '  run         Create and run a new container from an image\n' +
  '  exec        Execute a command in a running container\n' +
  '  ps          List containers\n' +
  '  images      List images\n' +
  '  build       Build an image from a Dockerfile\n' +
  '  pull        Download an image from a registry\n' +
  '  logs        Fetch the logs of a container\n' +
  '  inspect     Return low-level information on Docker objects\n' +
  '  stats       Display a live stream of container(s) resource usage statistics\n' +
  '  update      Update configuration of one or more containers\n' +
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
  restart,
  stop,
  start,
  rm,
  run,
  kill,
  stats,
  update: updateCommand(),
  pull: pullCommand,
  rmi: rmiCommand(),
  build,
  tag: tagCommand(),
  history: historyCommand(),
  push,
  volume,
  network,
  cp,
  system,
};

/** Real commands the scenario does not simulate: `simulador: <command> todavía no está disponible.` */
const NOT_SIMULATED = new Set(['pause', 'unpause', 'save', 'load']);
const COMPOSE_NOT_SIMULATED = new Set(['kill', 'rm', 'pause', 'unpause']);

const notSimulated = (out: Out, command: string): number => {
  out.err(simulatorMessage(`${command} todavía no está disponible.`));
  return 1;
};

/**
 * `docker image --help` (CLI 29). TODO(reference): capture it against Docker 29.10.1; the list
 * is Docker CLI's `image` command group.
 */
const IMAGE_HELP = `Usage:  docker image COMMAND

Manage images

Commands:
  build       Build an image from a Dockerfile
  history     Show the history of an image
  import      Import the contents from a tarball to create a filesystem image
  inspect     Display detailed information on one or more images
  load        Load an image from a tar archive or STDIN
  ls          List images
  prune       Remove unused images
  pull        Download an image from a registry
  push        Upload an image to a registry
  rm          Remove one or more images
  save        Save one or more images to a tar archive (streamed to STDOUT by default)
  tag         Create a tag TARGET_IMAGE that refers to SOURCE_IMAGE

Run 'docker image COMMAND --help' for more information on a command.
`;

/** `docker container …` and `docker image …` management commands. */
const MANAGEMENT: Record<string, Record<string, DockerCommand>> = {
  container: {
    ls: ps,
    ps,
    list: ps,
    inspect: inspectCommand('container'),
    logs,
    exec,
    restart,
    stop,
    start,
    rm,
    remove: rm,
    run,
    kill,
    stats,
    update: updateCommand('docker container update'),
    prune: containerPrune,
  },
  image: {
    ls: images,
    list: images,
    inspect: inspectCommand('image'),
    pull: pullCommand,
    rm: rmiCommand('docker image rm'),
    remove: rmiCommand('docker image rm'),
    build,
    tag: tagCommand('docker image tag'),
    history: historyCommand('docker image history'),
    push,
    prune: imagePrune,
  },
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
    else if (arg === '--env-file')
      options.envFiles = [...(options.envFiles ?? []), args[++i] ?? ''];
    else if (arg.startsWith('--env-file='))
      options.envFiles = [...(options.envFiles ?? []), arg.slice(11)];
    else if (arg === '--project-directory') options.projectDirectory = args[++i] ?? '';
    else if (arg.startsWith('--project-directory=')) options.projectDirectory = arg.slice(20);
    else if (arg === '--progress' || arg.startsWith('--progress=')) {
      const value = arg === '--progress' ? (args[++i] ?? '') : arg.slice(11);
      if (value !== 'auto' && value !== 'tty' && value !== 'plain' && value !== 'quiet') {
        out.err(
          simulatorMessage(
            `--progress ${value} todavía no está disponible: probá con plain, tty o quiet`,
          ),
        );
        return 1;
      }
      options.progress = value;
    } else if (arg === '-v' || arg === '--version') {
      out.out(`Docker Compose version v${COMPOSE_VERSION}
`);
      return 0;
    } else if (arg.startsWith('-')) {
      if (arg === '--help' || arg === '-h') {
        out.out(COMPOSE_HELP);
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
    out.out(COMPOSE_HELP);
    return 0;
  }
  if (sub === 'ps') return composePs(options)(rest, env, out);
  if (sub === 'ls') return composeLs(rest, env, out);
  if (sub === 'logs') return composeLogs(options)(rest, env, out);
  if (sub === 'exec') return composeExec(options)(rest, env, out);
  if (sub === 'config') return composeConfig(options)(rest, env, out);
  if (sub === 'up') return composeUp(options)(rest, env, out);
  if (sub === 'restart') return composeRestart(options)(rest, env, out);
  if (sub === 'stop') return composeStop(options)(rest, env, out);
  if (sub === 'start') return composeStart(options)(rest, env, out);
  if (sub === 'down') return composeDown(options)(rest, env, out);
  if (sub === 'version') {
    if (rest.includes('--short'))
      out.out(`${COMPOSE_VERSION}
`);
    else
      out.out(`Docker Compose version v${COMPOSE_VERSION}
`);
    return 0;
  }
  if (COMPOSE_NOT_SIMULATED.has(sub)) return notSimulated(out, `docker compose ${sub}`);
  if (COMPOSE_KNOWN.has(sub)) return notYet(out, `docker compose ${sub}`);
  out.err(`unknown docker command: "compose ${sub}"\n`);
  return 1;
}

/** What Tab completes after `docker`, `docker compose`, `docker container` and `docker image`. */
export const COMPLETIONS = {
  docker: [...Object.keys(SUBCOMMANDS), 'compose', ...KNOWN].sort(),
  compose: [...new Set(['ps', 'ls', 'logs', 'exec', 'config', ...COMPOSE_KNOWN])].sort(),
  container: [...new Set(Object.keys(MANAGEMENT.container ?? {}))].sort(),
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
    out.out(`Docker version ${ENGINE_VERSION}, build ${ENGINE_BUILD}\n`);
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
  if (sub === 'buildx') {
    const [action, ...actionArgs] = rest;
    if (action === 'build' || action === 'b') return build(actionArgs, env, out);
    if (action === 'prune') return builderPrune(actionArgs, env, out);
    return notSimulated(out, `docker buildx${action ? ` ${action}` : ''}`);
  }
  if (sub === 'builder') {
    const [action, ...actionArgs] = rest;
    if (action === 'build') return build(actionArgs, env, out);
    if (action === 'prune') return builderPrune(actionArgs, env, out);
    return notSimulated(out, `docker builder${action ? ` ${action}` : ''}`);
  }
  const command = SUBCOMMANDS[sub];
  if (command) return command(rest, env, out);
  const group = MANAGEMENT[sub];
  if (group) {
    const [action, ...actionArgs] = rest;
    // `docker image`, `docker image --help` (playtest 2026-12-19, M8.3).
    if (sub === 'image' && (action === undefined || action === '--help' || action === '-h')) {
      out.out(IMAGE_HELP);
      return 0;
    }
    const groupCommand = action === undefined ? undefined : group[action];
    if (groupCommand) return groupCommand(actionArgs, env, out);
    if (sub === 'container' && action && NOT_SIMULATED.has(action))
      return notSimulated(out, `docker container ${action}`);
    if (sub === 'image' && action && ['save', 'load', 'import'].includes(action))
      return notSimulated(out, `docker image ${action}`);
    return notYet(out, `docker ${sub}${action ? ` ${action}` : ''}`);
  }
  if (NOT_SIMULATED.has(sub)) return notSimulated(out, `docker ${sub}`);
  // On a host whose memory is being looked at (a kernel model), the act's own answer.
  if (sub === 'top' && env.world.kernel) {
    out.err(simulatorMessage(UNAVAILABLE('docker top')));
    return 1;
  }
  if (KNOWN.has(sub)) return notYet(out, `docker ${sub}`);
  out.err(`docker: '${sub}' is not a docker command.\nSee 'docker --help'\n`);
  return 1;
}
