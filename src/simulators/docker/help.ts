/**
 * `--help` of the Docker commands, in the CLI's format (Cobra and pflag): the real usage line,
 * description and aliases, and the options this scenario runs, with their real descriptions
 * (docs.docker.com/reference/cli, Engine 29). The real lists have more options, so a note after
 * the help says it is trimmed. Docker prints its help in English; so does the simulator.
 */
import { simulatorMessage } from '../shell';
import type { CommandEnv } from './output';

export interface HelpFlag {
  /** `  -d, --detach` or `      --name string`. */
  flag: string;
  usage: string;
}

/** The note after a trimmed help. */
export const TRIMMED =
  'ayuda recortada: la real lista más opciones; acá están las que funcionan en este escenario';

/** pflag's `wrap`: descriptions in a column at `indent`, wrapped at `width - indent - 5`. */
function wrapUsage(indent: number, width: number, text: string): string {
  const room = width - indent - 5;
  if (room < 24) return text;
  return text
    .split('\n')
    .map((paragraph) => {
      const lines: string[] = [];
      let rest = paragraph;
      while (rest.length > room + 5) {
        const cut = rest.lastIndexOf(' ', room - 1);
        if (cut <= 0) break;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut + 1);
      }
      lines.push(rest);
      return lines.join('\n' + ' '.repeat(indent));
    })
    .join('\n' + ' '.repeat(indent));
}

/** The CLI wraps to the width of the terminal on stdin, or 80 without one. */
const columnsOf = (env?: CommandEnv) =>
  env?.tty && env.context.stdinIsTTY ? Number(env.shell.env.COLUMNS) || 80 : 80;

export function help(
  usage: string,
  description: string,
  flags: HelpFlag[],
  indent: number,
  env?: CommandEnv,
  note?: string,
  aliases?: string,
): string {
  const columns = columnsOf(env);
  let text = `Usage:  ${usage}\n\n${description}\n`;
  if (aliases) text += `\nAliases:\n  ${aliases}\n`;
  if (flags.length) {
    // Without a fixed column, pflag's: the longest flag plus three spaces.
    const column = indent || Math.max(...flags.map((f) => f.flag.length)) + 3;
    text += '\nOptions:\n';
    for (const f of flags)
      text += `${f.flag.padEnd(column)}${wrapUsage(column, columns - 1, f.usage)}\n`;
  }
  return text + (note ? '\n' + simulatorMessage(note) : '');
}

/** A management command's help (`docker network`): its subcommands, as Cobra lists them. */
export function groupHelp(
  usage: string,
  description: string,
  commands: [string, string][],
  path: string,
): string {
  const width = Math.max(...commands.map(([name]) => name.length)) + 3;
  return (
    `Usage:  ${usage}\n\n${description}\n\nCommands:\n` +
    commands.map(([name, text]) => `  ${name.padEnd(width)}${text}\n`).join('') +
    `\nRun '${path} COMMAND --help' for more information on a command.\n\n` +
    simulatorMessage(
      'ayuda recortada: la real lista más comandos; acá están los que funcionan en este escenario',
    )
  );
}

interface CommandHelp {
  usage: string;
  description: string;
  aliases?: string;
  flags: HelpFlag[];
}

const flag = (short: string | undefined, long: string, type: string, usage: string): HelpFlag => ({
  flag: `${short ? `  -${short}, ` : '      '}--${long}${type ? ` ${type}` : ''}`,
  usage,
});

const FORMAT_TABLE =
  "Format output using a custom template:\n'table':            Print output in table format with column headers (default)\n'table TEMPLATE':   Print output in table format using the given Go template\n'json':             Print in JSON format\n'TEMPLATE':         Print output using the given Go template.\nRefer to https://docs.docker.com/go/formatting/ for more information about formatting output with templates";
const FORMAT_JSON =
  "Format output using a custom template:\n'json':             Print in JSON format\n'TEMPLATE':         Print output using the given Go template.\nRefer to https://docs.docker.com/go/formatting/ for more information about formatting output with templates";
const TIMEOUT = flag('t', 'timeout', 'int', 'Seconds to wait before killing the container');
const FORCE_PROMPT = flag('f', 'force', '', 'Do not prompt for confirmation');
const PRUNE_FILTER = flag(
  undefined,
  'filter',
  'filter',
  'Provide filter values (e.g. "until=<timestamp>")',
);

const HELPS: Record<string, CommandHelp> = {
  'docker run': {
    usage: 'docker container run [OPTIONS] IMAGE [COMMAND] [ARG...]',
    description: 'Create and run a new container from an image',
    aliases: 'docker container run, docker run',
    flags: [
      flag('d', 'detach', '', 'Run container in background and print container ID'),
      flag(undefined, 'entrypoint', 'string', 'Overwrite the default ENTRYPOINT of the image'),
      flag('e', 'env', 'list', 'Set environment variables'),
      flag('m', 'memory', 'bytes', 'Memory limit'),
      flag(
        undefined,
        'memory-swap',
        'bytes',
        "Swap limit equal to memory plus swap: '-1' to enable unlimited swap",
      ),
      flag(undefined, 'name', 'string', 'Assign a name to the container'),
      flag(undefined, 'network', 'network', 'Connect a container to a network'),
      flag('p', 'publish', 'list', "Publish a container's port(s) to the host"),
      flag(
        undefined,
        'restart',
        'string',
        'Restart policy to apply when a container exits (default "no")',
      ),
      flag(
        undefined,
        'rm',
        '',
        'Automatically remove the container and its associated anonymous volumes when it exits',
      ),
    ],
  },
  'docker ps': {
    usage: 'docker container ls [OPTIONS]',
    description: 'List containers',
    aliases: 'docker container ls, docker container list, docker container ps, docker ps',
    flags: [
      flag('a', 'all', '', 'Show all containers (default shows just running)'),
      flag('f', 'filter', 'filter', 'Filter output based on conditions provided'),
      flag(undefined, 'format', 'string', FORMAT_TABLE),
      flag(undefined, 'no-trunc', '', "Don't truncate output"),
      flag('q', 'quiet', '', 'Only display container IDs'),
    ],
  },
  'docker images': {
    usage: 'docker image ls [OPTIONS] [REPOSITORY[:TAG]]',
    description: 'List images',
    aliases: 'docker image ls, docker image list, docker images',
    flags: [
      flag('a', 'all', '', 'Show all images (default hides intermediate and dangling images)'),
      flag('f', 'filter', 'filter', 'Filter output based on conditions provided'),
      flag(undefined, 'format', 'string', FORMAT_TABLE),
      flag(undefined, 'no-trunc', '', "Don't truncate output"),
      flag('q', 'quiet', '', 'Only show image IDs'),
    ],
  },
  'docker inspect': {
    usage: 'docker inspect [OPTIONS] NAME|ID [NAME|ID...]',
    description: 'Return low-level information on Docker objects',
    flags: [
      flag('f', 'format', 'string', FORMAT_JSON),
      flag(undefined, 'type', 'string', 'Only inspect objects of the given type'),
    ],
  },
  'docker logs': {
    usage: 'docker container logs [OPTIONS] CONTAINER',
    description: 'Fetch the logs of a container',
    aliases: 'docker container logs, docker logs',
    flags: [
      flag('f', 'follow', '', 'Follow log output'),
      flag(
        undefined,
        'since',
        'string',
        'Show logs since timestamp (e.g. "2013-01-02T13:23:37Z") or relative (e.g. "42m" for 42 minutes)',
      ),
      flag(
        'n',
        'tail',
        'string',
        'Number of lines to show from the end of the logs (default "all")',
      ),
      flag('t', 'timestamps', '', 'Show timestamps'),
      flag(
        undefined,
        'until',
        'string',
        'Show logs before a timestamp (e.g. "2013-01-02T13:23:37Z") or relative (e.g. "42m" for 42 minutes)',
      ),
    ],
  },
  'docker exec': {
    usage: 'docker container exec [OPTIONS] CONTAINER COMMAND [ARG...]',
    description: 'Execute a command in a running container',
    aliases: 'docker container exec, docker exec',
    flags: [
      flag('d', 'detach', '', 'Detached mode: run command in the background'),
      flag('e', 'env', 'list', 'Set environment variables'),
      flag('i', 'interactive', '', 'Keep STDIN open even if not attached'),
      flag('t', 'tty', '', 'Allocate a pseudo-TTY'),
      flag('u', 'user', 'string', 'Username or UID (format: "<name|uid>[:<group|gid>]")'),
      flag('w', 'workdir', 'string', 'Working directory inside the container'),
    ],
  },
  'docker stats': {
    usage: 'docker container stats [OPTIONS] [CONTAINER...]',
    description: 'Display a live stream of container(s) resource usage statistics',
    aliases: 'docker container stats, docker stats',
    flags: [
      flag('a', 'all', '', 'Show all containers (default shows just running)'),
      flag(undefined, 'no-stream', '', 'Disable streaming stats and only pull the first result'),
      flag(undefined, 'no-trunc', '', 'Do not truncate output'),
    ],
  },
  'docker update': {
    usage: 'docker container update [OPTIONS] CONTAINER [CONTAINER...]',
    description: 'Update configuration of one or more containers',
    aliases: 'docker container update, docker update',
    flags: [
      flag('m', 'memory', 'bytes', 'Memory limit'),
      flag(
        undefined,
        'memory-swap',
        'bytes',
        'Swap limit equal to memory plus swap: -1 to enable unlimited swap',
      ),
      flag(undefined, 'restart', 'string', 'Restart policy to apply when a container exits'),
    ],
  },
  'docker restart': {
    usage: 'docker container restart [OPTIONS] CONTAINER [CONTAINER...]',
    description: 'Restart one or more containers',
    aliases: 'docker container restart, docker restart',
    flags: [TIMEOUT],
  },
  'docker stop': {
    usage: 'docker container stop [OPTIONS] CONTAINER [CONTAINER...]',
    description: 'Stop one or more running containers',
    aliases: 'docker container stop, docker stop',
    flags: [TIMEOUT],
  },
  'docker start': {
    usage: 'docker container start [OPTIONS] CONTAINER [CONTAINER...]',
    description: 'Start one or more stopped containers',
    aliases: 'docker container start, docker start',
    flags: [],
  },
  'docker kill': {
    usage: 'docker container kill [OPTIONS] CONTAINER [CONTAINER...]',
    description: 'Kill one or more running containers',
    aliases: 'docker container kill, docker kill',
    flags: [],
  },
  'docker rm': {
    usage: 'docker container rm [OPTIONS] CONTAINER [CONTAINER...]',
    description: 'Remove one or more containers',
    aliases: 'docker container rm, docker container remove, docker rm',
    flags: [
      flag('f', 'force', '', 'Force the removal of a running container (uses SIGKILL)'),
      flag('v', 'volumes', '', 'Remove anonymous volumes associated with the container'),
    ],
  },
  'docker cp': {
    usage:
      'docker container cp [OPTIONS] CONTAINER:SRC_PATH DEST_PATH|-\n\tdocker cp [OPTIONS] SRC_PATH|- CONTAINER:DEST_PATH',
    description: 'Copy files/folders between a container and the local filesystem',
    aliases: 'docker container cp, docker cp',
    flags: [
      flag('a', 'archive', '', 'Archive mode (copy all uid/gid information)'),
      flag('L', 'follow-link', '', 'Always follow symbol link in SRC_PATH'),
      flag(
        'q',
        'quiet',
        '',
        'Suppress progress output during copy. Progress output is automatically suppressed if no terminal is attached',
      ),
    ],
  },
  'docker history': {
    usage: 'docker image history [OPTIONS] IMAGE',
    description: 'Show the history of an image',
    aliases: 'docker image history, docker history',
    flags: [
      flag('H', 'human', '', 'Print sizes and dates in human readable format (default true)'),
      flag(undefined, 'no-trunc', '', "Don't truncate output"),
      flag('q', 'quiet', '', 'Only show image IDs'),
    ],
  },
  'docker rmi': {
    usage: 'docker image rm [OPTIONS] IMAGE [IMAGE...]',
    description: 'Remove one or more images',
    aliases: 'docker image rm, docker image remove, docker rmi',
    flags: [flag('f', 'force', '', 'Force removal of the image')],
  },
  'docker pull': {
    usage: 'docker image pull [OPTIONS] NAME[:TAG|@DIGEST]',
    description: 'Download an image from a registry',
    aliases: 'docker image pull, docker pull',
    flags: [flag('q', 'quiet', '', 'Suppress verbose output')],
  },
  'docker push': {
    usage: 'docker image push [OPTIONS] NAME[:TAG]',
    description: 'Upload an image to a registry',
    aliases: 'docker image push, docker push',
    flags: [
      flag('a', 'all-tags', '', 'Push all tags of an image to the repository'),
      flag('q', 'quiet', '', 'Suppress verbose output'),
    ],
  },
  'docker tag': {
    usage: 'docker image tag SOURCE_IMAGE[:TAG] TARGET_IMAGE[:TAG]',
    description: 'Create a tag TARGET_IMAGE that refers to SOURCE_IMAGE',
    aliases: 'docker image tag, docker tag',
    flags: [],
  },
  'docker buildx build': {
    usage: 'docker buildx build [OPTIONS] PATH | URL | -',
    description: 'Start a build',
    aliases: 'docker build, docker builder build, docker image build, docker buildx b',
    flags: [
      flag('f', 'file', 'string', 'Name of the Dockerfile (default: "PATH/Dockerfile")'),
      flag(undefined, 'no-cache', '', 'Do not use cache when building the image'),
      flag(
        undefined,
        'progress',
        'string',
        'Set type of progress output ("auto", "none", "plain", "quiet", "rawjson", "tty"). Use plain to show container output (default "auto")',
      ),
      flag(undefined, 'pull', '', 'Always attempt to pull all referenced images'),
      flag('q', 'quiet', '', 'Suppress the build output and print image ID on success'),
      flag('t', 'tag', 'stringArray', 'Image identifier (format: "[registry/]repository[:tag]")'),
    ],
  },
  'docker network ls': {
    usage: 'docker network ls [OPTIONS]',
    description: 'List networks',
    aliases: 'docker network ls, docker network list',
    flags: [
      flag(undefined, 'format', 'string', FORMAT_TABLE),
      flag(undefined, 'no-trunc', '', 'Do not truncate the output'),
      flag('q', 'quiet', '', 'Only display network IDs'),
    ],
  },
  'docker network rm': {
    usage: 'docker network rm NETWORK [NETWORK...]',
    description: 'Remove one or more networks',
    aliases: 'docker network rm, docker network remove',
    flags: [flag('f', 'force', '', 'Do not error if the network does not exist')],
  },
  'docker volume ls': {
    usage: 'docker volume ls [OPTIONS]',
    description: 'List volumes',
    aliases: 'docker volume ls, docker volume list',
    flags: [
      flag('f', 'filter', 'filter', 'Provide filter values (e.g. "dangling=true")'),
      flag('q', 'quiet', '', 'Only display volume names'),
    ],
  },
  'docker volume rm': {
    usage: 'docker volume rm [OPTIONS] VOLUME [VOLUME...]',
    description:
      'Remove one or more volumes. You cannot remove a volume that is in use by a container.',
    aliases: 'docker volume rm, docker volume remove',
    flags: [flag('f', 'force', '', 'Force the removal of one or more volumes')],
  },
  'docker volume prune': {
    usage: 'docker volume prune [OPTIONS]',
    description: 'Remove unused local volumes',
    flags: [
      flag('a', 'all', '', 'Remove all unused volumes, not just anonymous ones'),
      PRUNE_FILTER,
      FORCE_PROMPT,
    ],
  },
  'docker system df': {
    usage: 'docker system df [OPTIONS]',
    description: 'Show docker disk usage',
    flags: [flag('v', 'verbose', '', 'Show detailed information on space usage')],
  },
  'docker system prune': {
    usage: 'docker system prune [OPTIONS]',
    description: 'Remove unused data',
    flags: [
      flag('a', 'all', '', 'Remove all unused images not just dangling ones'),
      PRUNE_FILTER,
      FORCE_PROMPT,
      flag(undefined, 'volumes', '', 'Prune anonymous volumes'),
    ],
  },
  'docker image prune': {
    usage: 'docker image prune [OPTIONS]',
    description: 'Remove unused images',
    flags: [
      flag('a', 'all', '', 'Remove all unused images, not just dangling ones'),
      PRUNE_FILTER,
      FORCE_PROMPT,
    ],
  },
  'docker container prune': {
    usage: 'docker container prune [OPTIONS]',
    description: 'Remove all stopped containers',
    flags: [PRUNE_FILTER, FORCE_PROMPT],
  },
  'docker builder prune': {
    usage: 'docker builder prune',
    description: 'Remove build cache',
    flags: [
      flag('a', 'all', '', 'Remove all unused build cache, not just dangling ones'),
      flag(undefined, 'filter', 'filter', 'Provide filter values'),
      FORCE_PROMPT,
    ],
  },
  'docker compose ps': {
    usage: 'docker compose ps [OPTIONS] [SERVICE...]',
    description: 'List containers',
    flags: [
      flag(
        'a',
        'all',
        '',
        'Show all stopped containers (including those created by the run command)',
      ),
      flag(undefined, 'format', 'string', FORMAT_TABLE),
      flag(undefined, 'no-trunc', '', "Don't truncate output"),
      flag(
        undefined,
        'orphans',
        '',
        'Include orphaned services (not declared by project) (default true)',
      ),
      flag('q', 'quiet', '', 'Only display IDs'),
      flag(undefined, 'services', '', 'Display services'),
    ],
  },
  'docker compose ls': {
    usage: 'docker compose ls [OPTIONS]',
    description: 'List running compose projects',
    flags: [
      flag('a', 'all', '', 'Show all stopped Compose projects'),
      flag('q', 'quiet', '', 'Only display project names'),
    ],
  },
  'docker compose logs': {
    usage: 'docker compose logs [OPTIONS] [SERVICE...]',
    description: 'View output from containers',
    flags: [
      flag(undefined, 'no-color', '', 'Produce monochrome output'),
      flag(undefined, 'no-log-prefix', '', "Don't print prefix in logs"),
    ],
  },
  'docker compose exec': {
    usage: 'docker compose exec [OPTIONS] SERVICE COMMAND [ARGS...]',
    description: 'Execute a command in a running container',
    flags: [
      flag('d', 'detach', '', 'Detached mode: Run command in the background'),
      flag('e', 'env', 'stringArray', 'Set environment variables'),
      flag(
        'T',
        'no-TTY',
        '',
        "Disable pseudo-TTY allocation. By default 'docker compose exec' allocates a TTY.",
      ),
      flag('u', 'user', 'string', 'Run the command as this user'),
      flag('w', 'workdir', 'string', 'Path to workdir directory for this command'),
    ],
  },
  'docker compose config': {
    usage: 'docker compose config [OPTIONS] [SERVICE...]',
    description: 'Parse, resolve and render compose file in canonical format',
    flags: [
      flag(
        undefined,
        'format',
        'string',
        'Format the output. Values: [yaml | json] (default "yaml")',
      ),
      flag(undefined, 'images', '', 'Print the image names, one per line.'),
      flag('q', 'quiet', '', "Only validate the configuration, don't print anything"),
      flag(undefined, 'services', '', 'Print the service names, one per line.'),
      flag(undefined, 'volumes', '', 'Print the volume names, one per line.'),
    ],
  },
};

/** `docker container ls` is `docker ps`; `docker image rm` is `docker rmi`… */
const SAME_AS: Record<string, string> = {
  'docker container ls': 'docker ps',
  'docker container list': 'docker ps',
  'docker container ps': 'docker ps',
  'docker image ls': 'docker images',
  'docker image list': 'docker images',
  'docker image rm': 'docker rmi',
  'docker image remove': 'docker rmi',
  'docker container remove': 'docker rm',
  'docker build': 'docker buildx build',
  'docker image build': 'docker buildx build',
  'docker builder build': 'docker buildx build',
  'docker container inspect': 'docker inspect',
  'docker image inspect': 'docker inspect',
  'docker network list': 'docker network ls',
  'docker network remove': 'docker network rm',
  'docker volume list': 'docker volume ls',
  'docker volume remove': 'docker volume rm',
};

function lookup(path: string): CommandHelp | undefined {
  const key = SAME_AS[path] ?? path;
  return HELPS[key] ?? HELPS[key.replace(/^docker (container|image) /, 'docker ')];
}

/** A command's `--help`, or undefined if the scenario has none for it. */
export function commandHelp(path: string, env?: CommandEnv): string | undefined {
  const entry = lookup(path);
  if (!entry) return undefined;
  // Cobra's usage line names the command as it was typed (`docker ps`, not `docker container ls`).
  const usage = entry.usage.replace(/^docker(?: [a-z]+)+/, path);
  return help(usage, entry.description, entry.flags, 0, env, TRIMMED, entry.aliases);
}
