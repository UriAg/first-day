/**
 * Volumes (Engine 29.10, reference/outputs/act6-03…07, 16…19, 28, 29): the daemon's rules and
 * `docker volume ls|inspect|rm|prune`.
 *
 * The rules live here, not in the commands:
 * - A container gets its volumes at creation: a named one that does not exist is created (no
 *   labels with `docker run -v`); every path its image declares with `VOLUME` and nothing mounts
 *   gets a new **anonymous** volume (64-hex name, label `com.docker.volume.anonymous`).
 * - A volume outlives its container. `docker rm` keeps every volume; `rm -v` and `--rm` remove the
 *   container's anonymous volumes (never a named one).
 * - A volume in use by any container (running or not) cannot be removed.
 * - `volume prune` removes unused anonymous volumes only (API 1.42, Engine 23+); `-a` all unused.
 * - Removing a volume removes what it held (MySQL's data directory, Redis's save).
 */
import { groupHelp } from './help';
import { simulatorMessage } from '../shell';
import { flagBool, flagValues, type CommandSpec } from './args';
import { argsError, inspectCommand, parseOrFail } from './commands';
import { hexId, humanSize, tabwrite } from './format';
import { mysqlDataBytes } from './mysql';
import { confirm } from './confirm';
import type { DockerCommand } from './output';
import { goMap } from './template';
import type { Container, DockerWorld, Image, Mount, SimEvent, Volume } from './types';

export const ANONYMOUS_LABEL = 'com.docker.volume.anonymous';
export const DOCKER_ROOT = '/var/lib/docker';

export const isAnonymous = (v: Volume): boolean => Object.hasOwn(v.labels, ANONYMOUS_LABEL);

/** Where the volume's data is on the host. */
export const mountpoint = (name: string): string => `${DOCKER_ROOT}/volumes/${name}/_data`;

/** The deterministic 64-hex name of the anonymous volume a container gets at `path`. */
export const anonymousName = (containerId: string, path: string): string =>
  hexId(`volume/${containerId}/${path}`);

export function createVolume(
  world: DockerWorld,
  name: string,
  labels: Record<string, string>,
): { world: DockerWorld; events: SimEvent[] } {
  if (world.volumes.some((v) => v.name === name)) return { world, events: [] };
  const volume: Volume = { name, driver: 'local', created: world.now, labels };
  return {
    world: { ...world, volumes: [...world.volumes, volume] },
    events: [{ type: 'volume.created', name, anonymous: Object.hasOwn(labels, ANONYMOUS_LABEL) }],
  };
}

/**
 * What the daemon does with a container's volumes when it creates it: creates the named ones
 * that do not exist and an anonymous one for each `VOLUME` of its image that nothing mounts.
 */
export function provisionVolumes(
  world: DockerWorld,
  container: Container,
  image: Image | undefined,
): { world: DockerWorld; container: Container; events: SimEvent[] } {
  let current = world;
  const events: SimEvent[] = [];
  const mounts: Mount[] = [...container.config.mounts];
  for (const [i, m] of mounts.entries()) {
    if (m.type !== 'volume') continue;
    if (m.name === '') {
      // `docker run -v /path`: a new anonymous volume there.
      const name = anonymousName(container.id, m.destination);
      const made = createVolume(current, name, { [ANONYMOUS_LABEL]: '' });
      current = made.world;
      events.push(...made.events);
      mounts[i] = { ...m, name };
      continue;
    }
    const made = createVolume(current, m.name, {});
    current = made.world;
    events.push(...made.events);
  }
  const named = mounts.some((m, i) => m !== container.config.mounts[i]);
  for (const path of image?.config.volumes ?? []) {
    if (mounts.some((m) => m.destination === path)) continue;
    const name = anonymousName(container.id, path);
    const made = createVolume(current, name, { [ANONYMOUS_LABEL]: '' });
    current = made.world;
    events.push(...made.events);
    mounts.push({ type: 'volume', name, destination: path, readOnly: false, mode: '' });
  }
  if (mounts.length === container.config.mounts.length && !named) {
    return { world: current, container, events };
  }
  return {
    world: current,
    container: { ...container, config: { ...container.config, mounts } },
    events,
  };
}

/** IDs of the containers (any status) that mount the volume. */
export function usersOf(world: DockerWorld, name: string): string[] {
  return world.containers
    .filter((c) => c.config.mounts.some((m) => m.type === 'volume' && m.name === name))
    .map((c) => c.id);
}

/** Removes volumes and what they held. Does not check whether they are in use. */
export function dropVolumes(
  world: DockerWorld,
  names: string[],
): { world: DockerWorld; events: SimEvent[] } {
  const gone = world.volumes.filter((v) => names.includes(v.name));
  if (gone.length === 0) return { world, events: [] };
  const without = <T>(record: Record<string, T> | undefined) =>
    record && Object.fromEntries(Object.entries(record).filter(([k]) => !names.includes(k)));
  const next: DockerWorld = {
    ...world,
    volumes: world.volumes.filter((v) => !names.includes(v.name)),
  };
  const redis = without(world.redis);
  const mysql = without(world.mysql);
  if (redis) next.redis = redis;
  if (mysql) next.mysql = mysql;
  return {
    world: next,
    events: gone.map((v) => ({ type: 'volume.removed', name: v.name, anonymous: isAnonymous(v) })),
  };
}

/**
 * The anonymous volumes of a container that no other container uses: what `rm -v`, `--rm` and
 * `compose down -v` take with it.
 */
export function anonymousVolumesOf(world: DockerWorld, container: Container): string[] {
  return container.config.mounts
    .filter((m) => m.type === 'volume')
    .map((m) => world.volumes.find((v) => v.name === m.name))
    .filter((v): v is Volume => v !== undefined && isAnonymous(v))
    .filter((v) => usersOf(world, v.name).every((id) => id === container.id))
    .map((v) => v.name);
}

/** Bytes a volume holds (MySQL's data directory, Redis's save, files written into it). */
export function volumeSize(world: DockerWorld, name: string): number {
  const mysql = world.mysql?.[name];
  const redis = world.redis?.[name];
  let bytes = mysql ? mysqlDataBytes(mysql) : 0;
  if (redis && Object.keys(redis).length) {
    // An RDB file: a header and the lists' items.
    bytes +=
      88 +
      Object.values(redis).reduce((n, items) => n + items.join('').length + items.length * 2, 0);
  }
  const volume = world.volumes.find((v) => v.name === name);
  for (const file of Object.values(volume?.files ?? {})) {
    bytes += file.size ?? new TextEncoder().encode(file.content).length;
  }
  return bytes;
}

/** `docker volume inspect`'s object. */
export function inspectVolume(volume: Volume): Record<string, unknown> {
  return {
    CreatedAt: new Date(volume.created).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    Driver: volume.driver,
    Labels: goMap(volume.labels),
    Mountpoint: mountpoint(volume.name),
    Name: volume.name,
    Options: null,
    Scope: 'local',
  };
}

// --- docker volume … ---

const LS_SPEC: CommandSpec = {
  path: 'docker volume ls',
  flags: [
    { long: 'quiet', short: 'q' },
    { long: 'filter', short: 'f', value: true },
  ],
  unsupported: ['format', 'cluster'],
};

/** `docker volume ls [-q] [-f dangling=true|false] [-f name=…]`, sorted by name (act6-03). */
const ls: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, LS_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length) {
    return argsError(out, 'docker volume ls', 'no arguments', 'docker volume ls [OPTIONS]');
  }
  let volumes = [...env.world.volumes];
  for (const filter of flagValues(flags, 'filter')) {
    const eq = filter.indexOf('=');
    const key = eq === -1 ? filter : filter.slice(0, eq);
    const value = eq === -1 ? '' : filter.slice(eq + 1);
    if (key === 'dangling') {
      if (!['true', 'false', '1', '0'].includes(value)) {
        out.err(`Error response from daemon: invalid filter 'dangling=${value}'\n`);
        return 1;
      }
      const dangling = value === 'true' || value === '1';
      volumes = volumes.filter((v) => (usersOf(env.world, v.name).length === 0) === dangling);
    } else if (key === 'name') {
      volumes = volumes.filter((v) => v.name.includes(value));
    } else if (key === 'label' || key === 'driver') {
      out.err(simulatorMessage(`el filtro ${key} de docker volume ls todavía no está disponible`));
      return 1;
    } else {
      out.err(`Error response from daemon: invalid filter '${key}'\n`);
      return 1;
    }
  }
  volumes.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const v of volumes) out.discovered('volume', v.name);
  if (flagBool(flags, 'quiet')) {
    out.out(volumes.map((v) => `${v.name}\n`).join(''));
    return 0;
  }
  out.out(tabwrite([['DRIVER', 'VOLUME NAME'], ...volumes.map((v) => [v.driver, v.name])]));
  return 0;
};

/**
 * `docker volume inspect`: the general `inspect` with the type fixed (act6-04, act6-05).
 * TODO(reference): the error for a volume that does not exist.
 */
const inspect: DockerCommand = inspectCommand('volume');

const RM_SPEC: CommandSpec = {
  path: 'docker volume rm',
  flags: [{ long: 'force', short: 'f' }],
};

/**
 * `docker volume rm <v…>`: prints each name removed. In use: `volume is in use - [<ids>]` with
 * the full IDs (act6-16). Missing: `no such volume` (TODO(reference): not captured), ignored with
 * `-f`.
 */
const rm: DockerCommand = (args, _env, out) => {
  const flags = parseOrFail(args, RM_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length === 0) {
    return argsError(
      out,
      'docker volume rm',
      'at least 1 argument',
      'docker volume rm [OPTIONS] VOLUME [VOLUME...]',
    );
  }
  let failed = false;
  for (const name of flags.operands) {
    const volume = out.world.volumes.find((v) => v.name === name);
    if (!volume) {
      if (flagBool(flags, 'force')) continue;
      out.err(`Error response from daemon: get ${name}: no such volume\n`);
      failed = true;
      continue;
    }
    const users = usersOf(out.world, name);
    if (users.length) {
      out.err(
        `Error response from daemon: remove ${name}: volume is in use - [${users.join(' ')}]\n`,
      );
      failed = true;
      continue;
    }
    const dropped = dropVolumes(out.world, [name]);
    out.world = dropped.world;
    out.events.push(...dropped.events);
    out.out(`${name}\n`);
  }
  return failed ? 1 : 0;
};

const PRUNE_SPEC: CommandSpec = {
  path: 'docker volume prune',
  flags: [
    { long: 'all', short: 'a' },
    { long: 'force', short: 'f' },
    { long: 'filter', value: true },
  ],
};

/**
 * `docker volume prune [-a] [-f]` (act6-17/18/19): the question, then on `y` the volumes no
 * container uses, anonymous only unless `-a`.
 */
const prune: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, PRUNE_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length) {
    return argsError(out, 'docker volume prune', 'no arguments', 'docker volume prune [OPTIONS]');
  }
  if (flagValues(flags, 'filter').length) {
    out.err(simulatorMessage('docker volume prune --filter todavía no está disponible'));
    return 1;
  }
  const all = flagBool(flags, 'all');
  if (!flagBool(flags, 'force')) {
    const question =
      `WARNING! This will remove ${all ? 'all' : 'anonymous'} local volumes not used by at least one container.\n` +
      'Are you sure you want to continue? [y/N] ';
    const ok = confirm(env, out, ['docker', 'volume', 'prune', ...args], question);
    if (ok === undefined) return 0;
    if (!ok) return 0;
  }
  const gone = out.world.volumes
    .filter((v) => all || isAnonymous(v))
    .filter((v) => usersOf(out.world, v.name).length === 0)
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const reclaimed = gone.reduce((n, v) => n + volumeSize(out.world, v.name), 0);
  const dropped = dropVolumes(
    out.world,
    gone.map((v) => v.name),
  );
  out.world = dropped.world;
  out.events.push(...dropped.events);
  if (gone.length) out.out(`Deleted Volumes:\n${gone.map((v) => `${v.name}\n`).join('')}\n`);
  out.out(`Total reclaimed space: ${humanSize(reclaimed, 4)}\n`);
  return 0;
};

const create: DockerCommand = (_args, _env, out) => {
  out.err(simulatorMessage('docker volume create todavía no está disponible.'));
  return 1;
};

export const VOLUME_COMMANDS: Record<string, DockerCommand> = {
  ls,
  list: ls,
  inspect,
  rm,
  remove: rm,
  prune,
  create,
};

/** `docker volume …`. */
export const volume: DockerCommand = (args, env, out) => {
  const [action, ...rest] = args;
  if (action === undefined || action === '--help' || action === '-h') {
    out.out(
      groupHelp(
        'docker volume COMMAND',
        'Manage volumes',
        [
          ['inspect', 'Display detailed information on one or more volumes'],
          ['ls', 'List volumes'],
          ['prune', 'Remove unused local volumes'],
          ['rm', 'Remove one or more volumes'],
        ],
        'docker volume',
      ),
    );
    return 0;
  }
  const command = VOLUME_COMMANDS[action];
  if (command) return command(rest, env, out);
  if (action === 'update') {
    out.err(simulatorMessage('docker volume update todavía no está disponible.'));
    return 1;
  }
  out.err(
    simulatorMessage(`'docker volume ${action}' todavía no está disponible en este escenario`),
  );
  return 1;
};
