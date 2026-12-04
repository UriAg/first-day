/**
 * Tab completion, like bash-completion with Docker's completion script: commands in command
 * position, docker subcommands, container and image names where docker expects them, and
 * paths everywhere else. Pure: it reads the machine and changes nothing.
 */
import { BUILTIN_NAMES, completePath, finish, splitWords, type Completion } from '../shell';
import { COMPLETIONS } from './docker';
import type { Machine } from './machine';
import { imageOf } from './world';

/** Docker flags that take a value: the word after them is not an operand. */
const VALUE_FLAGS = new Set([
  '-f',
  '--format',
  '--filter',
  '-n',
  '--tail',
  '--since',
  '--until',
  '-u',
  '--user',
  '-w',
  '--workdir',
  '-e',
  '--env',
  '--type',
  '-p',
  '--project-name',
  '--file',
]);

/** Operands so far (not flags nor flag values). */
function operands(args: string[]): string[] {
  const result: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg.startsWith('-')) {
      if (VALUE_FLAGS.has(arg)) i += 1;
      continue;
    }
    result.push(arg);
  }
  return result;
}

function completeDocker(machine: Machine, args: string[], word: string): Completion | null {
  const { world } = machine;
  const containers = (running: boolean) =>
    world.containers.filter((c) => !running || c.state.status === 'running').map((c) => c.name);
  const images = () => world.images.flatMap((img) => img.tags);
  const ops = operands(args);
  const [sub, action] = ops;

  if (ops.length === 0) return finish(word, COMPLETIONS.docker);
  if (word.startsWith('-')) return null;
  if (sub === 'compose') return ops.length === 1 ? finish(word, COMPLETIONS.compose) : null;
  if (sub === 'container' || sub === 'image') {
    if (ops.length === 1) return finish(word, COMPLETIONS[sub]);
    if (sub === 'image') return finish(word, images());
    return completeDockerCommand(
      machine,
      [action ?? '', ...ops.slice(2)],
      word,
      containers,
      images,
    );
  }
  return completeDockerCommand(machine, ops, word, containers, images);
}

function completeDockerCommand(
  machine: Machine,
  ops: string[],
  word: string,
  containers: (running: boolean) => string[],
  images: () => string[],
): Completion | null {
  const [command = '', target] = ops;
  switch (command) {
    case 'exec': {
      if (ops.length === 1) return finish(word, containers(true));
      // After the container comes the program: the binaries of its image.
      if (ops.length === 2) {
        const container = machine.world.containers.find((c) => c.name === target);
        const binaries = container
          ? (imageOf(machine.world, container)?.rootfs.binaries ?? [])
          : [];
        return finish(word, binaries);
      }
      return null;
    }
    case 'logs':
    case 'restart':
    case 'stop':
    case 'start':
    case 'rm':
    case 'kill':
    case 'top':
    case 'port':
      return finish(
        word,
        containers(command === 'stop' || command === 'kill' || command === 'top'),
      );
    case 'inspect':
      return finish(word, [...containers(false), ...images()]);
    case 'images':
    case 'rmi':
    case 'run':
    case 'tag':
    case 'history':
      return ops.length === 1 ? finish(word, images()) : null;
    default:
      return null;
  }
}

/** Commands available in command position: builtins, plus docker on the host or the image's binaries in a container. */
function commandNames(machine: Machine): string[] {
  const top = machine.sessions[machine.sessions.length - 1];
  if (!top) return [...BUILTIN_NAMES, 'docker'];
  const container = machine.world.containers.find((c) => c.id === top.session.containerId);
  const binaries = container ? (imageOf(machine.world, container)?.rootfs.binaries ?? []) : [];
  return [...new Set([...BUILTIN_NAMES, ...binaries, 'exit'])];
}

/**
 * Completes the word that ends at the cursor. `before` is the line up to the cursor.
 * Returns null when there is nothing to complete (bash then just does nothing).
 */
export function complete(machine: Machine, before: string): Completion | null {
  const top = machine.sessions[machine.sessions.length - 1];
  const state = top ? top.state : machine.host;
  const { words, current } = splitWords(before);
  const [command, ...args] = words;

  if (command === undefined) {
    // A word with a slash is a path to run; otherwise a command name.
    return current.includes('/')
      ? completePath(state, current, false)
      : finish(current, commandNames(machine));
  }
  if (command === 'docker' && !top) {
    const result = completeDocker(machine, args, current);
    if (result || current.startsWith('-')) return result;
    // Arguments that are not names (a path for `compose -f`, for example) fall back to paths.
    const last = args[args.length - 1];
    return args.includes('compose') && (last === '-f' || last === '--file')
      ? completePath(state, current, false)
      : null;
  }
  return completePath(state, current, command === 'cd');
}
