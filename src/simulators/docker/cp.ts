/**
 * `docker cp CONTAINER:SRC DEST`: copies out of a container (running or not) to the host, through
 * the container's layer and mounts. Copying into a container is not simulated (script §7,
 * "Added for Act 6").
 */
import {
  byteLength,
  lookup,
  nodeAt,
  normalizePath,
  putNode,
  simulatorMessage,
  type FsNode,
} from '../shell';
import { canAccess } from '../shell/fs';
import { parseOrFail, argsError } from './commands';
import { containerView } from './container-fs';
import { humanSize } from './format';
import type { DockerCommand } from './output';
import { flagBool, type CommandSpec } from './args';

const CP_SPEC: CommandSpec = {
  path: 'docker cp',
  flags: [
    { long: 'archive', short: 'a' },
    { long: 'follow-link', short: 'L' },
    { long: 'quiet', short: 'q' },
  ],
};

/** Total bytes of what is copied (a file, or every file under a folder). */
function bytesOf(node: FsNode): number {
  if (node.kind === 'file') return node.size ?? byteLength(node.content);
  return Object.values(node.children).reduce((n, child) => n + bytesOf(child), 0);
}

/** The copy as the host user owns it: Docker writes the files as whoever runs the CLI. */
function ownedBy(node: FsNode, user: string): FsNode {
  if (node.kind === 'file') return { ...node, owner: user, group: user };
  return {
    ...node,
    owner: user,
    group: user,
    children: Object.fromEntries(
      Object.entries(node.children).map(([name, child]) => [name, ownedBy(child, user)]),
    ),
  };
}

export const cp: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, CP_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length !== 2) {
    return argsError(
      out,
      'docker cp',
      'exactly 2 arguments',
      'docker cp [OPTIONS] CONTAINER:SRC_PATH DEST_PATH|-\n\tdocker cp [OPTIONS] SRC_PATH|- CONTAINER:DEST_PATH',
    );
  }
  const [source = '', dest = ''] = flags.operands;
  const split = (ref: string) => {
    // A path with a `/` before the first `:` is a local path (the CLI's rule).
    const colon = ref.indexOf(':');
    if (colon <= 0 || ref.slice(0, colon).includes('/')) return undefined;
    return { container: ref.slice(0, colon), path: ref.slice(colon + 1) };
  };
  const from = split(source);
  const to = split(dest);
  if (from && to) {
    out.err('copying between containers is not supported\n');
    return 1;
  }
  if (!from && !to) {
    out.err('must specify at least one container source\n');
    return 1;
  }
  if (!from) {
    out.err(simulatorMessage('copiar del server a un contenedor todavía no está disponible'));
    return 1;
  }
  if (dest === '-') {
    out.err(simulatorMessage('docker cp a la salida estándar (-) todavía no está disponible'));
    return 1;
  }
  const container = out.world.containers.find(
    (c) =>
      c.name === from.container ||
      c.id === from.container ||
      (from.container.length >= 3 && c.id.startsWith(from.container)),
  );
  if (!container) {
    // TODO(reference): not captured.
    out.err(`Error response from daemon: No such container: ${from.container}\n`);
    return 1;
  }
  out.discovered('container', container.name);
  const host = out.fs ?? env.shell.fs;
  const inside = normalizePath(from.path, container.config.workingDir || '/');
  const node = nodeAt(containerView(out.world, container, host).fs, inside);
  if (!node) {
    // TODO(reference): not captured.
    out.err(
      `Error response from daemon: Could not find the file ${from.path} in container ${from.container}\n`,
    );
    return 1;
  }

  const shell = env.shell;
  const target = normalizePath(dest, shell.cwd, shell.env.HOME);
  const existing = lookup(host, shell.cwd, dest, shell.user);
  let path = target;
  if (existing.ok && existing.node.kind === 'dir') {
    path = `${target === '/' ? '' : target}/${inside.split('/').pop() ?? ''}`;
  } else if (dest.endsWith('/')) {
    // TODO(reference): not captured.
    out.err(`Error: destination directory ${dest} must exist\n`);
    return 1;
  } else if (node.kind === 'dir' && existing.ok) {
    // TODO(reference): not captured.
    out.err('Error response from daemon: cannot copy directory to a file\n');
    return 1;
  }
  const folderPath = path.slice(0, path.lastIndexOf('/')) || '/';
  const folder = nodeAt(host, folderPath);
  if (folder?.kind !== 'dir') {
    // TODO(reference): not captured.
    out.err(`Error: lstat ${folderPath}: no such file or directory\n`);
    return 1;
  }
  const replaced = nodeAt(host, path);
  if (!canAccess(folder, shell.user, 'w') || (replaced && !canAccess(replaced, shell.user, 'w'))) {
    // TODO(reference): not captured.
    out.err(`open ${path}: permission denied\n`);
    return 1;
  }
  out.fs = putNode(host, path, ownedBy(node, shell.user));
  // The CLI reports the copy only on a terminal (act6-24: nothing without one).
  // TODO(reference): the line on a terminal is not captured (C6-12).
  if (env.tty && env.context.stderrIsTTY && !flagBool(flags, 'quiet')) {
    out.err(`Successfully copied ${humanSize(bytesOf(node), 4)} to ${dest}\n`);
  }
  return 0;
};
