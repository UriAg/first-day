/**
 * Disk usage and cleanup (Engine 29.10 with the containerd store; reference/outputs/act8-01, 02,
 * 11…23): `docker system df [-v]`, `docker image prune [-a]`, `docker builder prune [-a]`,
 * `docker container prune` and `docker system prune [-a] [--volumes]`.
 *
 * The rules live here:
 * - `system df` counts images (each layer once), the containers' writable layers, volumes and the
 *   build cache. It does not count container logs.
 * - Dangling images are the untagged ones; `image prune` removes those no container uses, `-a`
 *   every image no container (running or not) uses, tags or not.
 * - `builder prune` keeps BuildKit's internal and frontend records and those an image shares;
 *   `-a` removes them all.
 * - `system prune`: stopped containers, networks without endpoints, dangling images and unused
 *   build cache; `-a` all unused images and all the cache; `--volumes` anonymous unused volumes.
 * - Every prune asks first unless `-f`; anything but `y`/`Y` leaves everything (exit 0).
 */
import { groupHelp } from './help';
import { simulatorMessage } from '../shell';
import { flagBool, flagValues, type CommandSpec } from './args';
import { manifestDigest } from './build';
import { argsError, parseOrFail, psRow } from './commands';
import { confirm } from './confirm';
import { removeContainer } from './daemon';
import {
  bytesFreedByRemoving,
  cacheRecords,
  imageUsage,
  layerBytes,
  type CacheRecord,
} from './disk';
import { humanDuration, humanSize, shortId, tabwrite } from './format';
import { endpointsOf, isPredefined } from './network-model';
import type { DockerCommand, Out } from './output';
import type { DockerWorld, Image, SimEvent } from './types';
import { dropVolumes, isAnonymous, usersOf, volumeSize } from './volumes';

const percent = (part: number, total: number): string =>
  total > 0 ? ` (${Math.floor((part * 100) / total)}%)` : '';

const ago = (world: DockerWorld, t: number): string => `${humanDuration(world.now - t)} ago`;

// --- docker system df ---

const DF_SPEC: CommandSpec = {
  path: 'docker system df',
  flags: [{ long: 'verbose', short: 'v' }],
  unsupported: ['format'],
};

export const systemDf: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, DF_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length) {
    return argsError(out, 'docker system df', 'no arguments', 'docker system df [OPTIONS]');
  }
  const world = env.world;
  const images = imageUsage(world);
  const activeImages = images.images.filter((i) => i.containers > 0);
  // Engine 29.10's daemon (daemon/disk_usage.go): what only unused images hold, each its unique
  // bytes. A layer two unused images share is in neither's unique bytes, so it is not counted.
  const imageReclaim = images.images
    .filter((i) => i.containers === 0)
    .reduce((n, i) => n + i.unique, 0);
  const containers = world.containers;
  const containerSize = containers.reduce((n, c) => n + layerBytes(c), 0);
  const containerReclaim = containers
    .filter((c) => c.state.status !== 'running' && c.state.status !== 'paused')
    .reduce((n, c) => n + layerBytes(c), 0);
  const volumes = world.volumes;
  const volumeTotal = volumes.reduce((n, v) => n + volumeSize(world, v.name), 0);
  const unusedVolumes = volumes.filter((v) => usersOf(world, v.name).length === 0);
  const volumeReclaim = unusedVolumes.reduce((n, v) => n + volumeSize(world, v.name), 0);
  const cache = cacheRecords(world);
  const cacheTotal = cache.reduce((n, r) => n + r.layer.size, 0);
  const cacheReclaim = cache.filter((r) => !r.shared).reduce((n, r) => n + r.layer.size, 0);
  const verbose = flagBool(flags, 'verbose');
  out.events.push({ type: 'disk.system-df', verbose });

  if (!verbose) {
    out.out(
      tabwrite([
        ['TYPE', 'TOTAL', 'ACTIVE', 'SIZE', 'RECLAIMABLE'],
        [
          'Images',
          String(world.images.length),
          String(activeImages.length),
          humanSize(images.total, 4),
          `${humanSize(imageReclaim, 4)}${percent(imageReclaim, images.total)}`,
        ],
        [
          'Containers',
          String(containers.length),
          String(containers.filter((c) => c.state.status === 'running').length),
          humanSize(containerSize, 4),
          `${humanSize(containerReclaim, 4)}${percent(containerReclaim, containerSize)}`,
        ],
        [
          'Local Volumes',
          String(volumes.length),
          String(volumes.length - unusedVolumes.length),
          humanSize(volumeTotal, 4),
          `${humanSize(volumeReclaim, 4)}${percent(volumeReclaim, volumeTotal)}`,
        ],
        [
          'Build Cache',
          String(cache.length),
          '0',
          humanSize(cacheTotal, 4),
          humanSize(cacheReclaim, 4),
        ],
      ]),
    );
    return 0;
  }

  // -v: one row per image (its first reference), newest first.
  const imageRows = [...images.images]
    .sort((a, b) => b.image.created - a.image.created)
    .map(({ image, shared, unique, containers: n }) => {
      const [repo, tag] = splitFirstRef(image);
      return [
        repo,
        tag,
        shortId(image.id),
        ago(world, image.created),
        humanSize(shared + unique, 3),
        humanSize(shared, 4),
        humanSize(unique, 4),
        String(n),
      ];
    });
  out.out('Images space usage:\n\n');
  out.out(
    tabwrite([
      [
        'REPOSITORY',
        'TAG',
        'IMAGE ID',
        'CREATED',
        'SIZE',
        'SHARED SIZE',
        'UNIQUE SIZE',
        'CONTAINERS',
      ],
      ...imageRows,
    ]),
  );
  out.out('\nContainers space usage:\n\n');
  out.out(
    tabwrite([
      ['CONTAINER ID', 'IMAGE', 'COMMAND', 'LOCAL VOLUMES', 'SIZE', 'CREATED', 'STATUS', 'NAMES'],
      ...[...containers]
        .sort((a, b) => b.created - a.created)
        .map((c) => {
          const row = psRow(world, c, false);
          return [
            String(row.ID),
            String(row.Image),
            String(row.Command),
            String(row.LocalVolumes),
            humanSize(layerBytes(c), 3),
            String(row.RunningFor),
            String(row.Status),
            c.name,
          ];
        }),
    ]),
  );
  out.out('\nLocal Volumes space usage:\n\n');
  out.out(
    tabwrite([
      ['VOLUME NAME', 'LINKS', 'SIZE'],
      ...[...volumes]
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
        .map((v) => [
          v.name,
          String(usersOf(world, v.name).length),
          humanSize(volumeSize(world, v.name), 4),
        ]),
    ]),
  );
  out.out(`\nBuild cache usage: ${humanSize(cacheTotal, 4)}\n\n`);
  // TODO(reference): the order BuildKit lists its records in (it varies); here, largest first.
  out.out(
    tabwrite([
      ['CACHE ID', 'CACHE TYPE', 'SIZE', 'CREATED', 'LAST USED', 'USAGE', 'SHARED'],
      ...byPruneOrder(cache).map((r) => [
        r.id.slice(0, 12),
        r.type,
        humanSize(r.layer.size, 3),
        ago(world, r.layer.created),
        ago(world, r.lastUsed),
        String(r.usage),
        String(r.shared),
      ]),
    ]),
  );
  for (const { image } of images.images) out.discovered('image', image.tags[0] ?? image.id);
  for (const c of containers) out.discovered('container', c.name);
  for (const v of volumes) out.discovered('volume', v.name);
  return 0;
};

/** `system df -v` shows an image by its first reference (`<none>` when it has none). */
function splitFirstRef(image: Image): [string, string] {
  const ref = image.tags[0];
  if (!ref) return ['<none>', '<none>'];
  const at = ref.lastIndexOf(':');
  return at > ref.lastIndexOf('/') ? [ref.slice(0, at), ref.slice(at + 1)] : [ref, 'latest'];
}

/** Largest first, then by ID: a stable order for the cache's records. */
const byPruneOrder = (records: CacheRecord[]): CacheRecord[] =>
  [...records].sort((a, b) => b.layer.size - a.layer.size || (a.id < b.id ? -1 : 1));

// --- Removals shared by the prunes ---

interface Pruned {
  output: string;
  bytes: number;
}

/** Removes images (their tags and content): `Deleted Images:` lines and the bytes freed. */
function pruneImages(out: Out, gone: Image[]): Pruned {
  if (!gone.length) return { output: '', bytes: 0 };
  const bytes = bytesFreedByRemoving(out.world, gone);
  const ids = new Set(gone.map((i) => i.id));
  out.world = { ...out.world, images: out.world.images.filter((i) => !ids.has(i.id)) };
  let output = 'Deleted Images:\n';
  for (const image of gone) {
    // TODO(reference): act8-23 was written by hand; the lines of a pruned tagged image.
    const untagged = image.tags.length ? image.tags : [`sha256:${image.id}`];
    for (const tag of untagged) output += `untagged: ${tag}\n`;
    output += `deleted: sha256:${image.id}\ndeleted: sha256:${manifestDigest(image.id)}\n`;
    out.events.push({ type: 'image.removed', id: image.id, tags: image.tags });
  }
  return { output, bytes };
}

/** Removes build cache records: BuildKit's records go, and the context transfers with them. */
function pruneCache(out: Out, all: boolean): { records: CacheRecord[]; bytes: number } {
  const records = cacheRecords(out.world).filter(
    (r) => all || (!r.shared && r.type !== 'internal' && r.type !== 'frontend'),
  );
  const keys = new Set(records.map((r) => r.layer.key));
  const cache = out.world.buildCache;
  if (cache) {
    out.world = {
      ...out.world,
      buildCache: { layers: cache.layers.filter((l) => !keys.has(l.key)), transfers: {} },
    };
  }
  const bytes = records.reduce((n, r) => n + r.layer.size, 0);
  out.events.push({ type: 'build-cache.pruned', all, records: records.length, bytes });
  return { records, bytes };
}

/** Containers that are not running: what `container prune` removes. */
const stoppedContainers = (world: DockerWorld) =>
  world.containers.filter((c) => !['running', 'paused', 'restarting'].includes(c.state.status));

function pruneContainers(out: Out): Pruned {
  const gone = stoppedContainers(out.world);
  if (!gone.length) return { output: '', bytes: 0 };
  const bytes = gone.reduce((n, c) => n + layerBytes(c), 0);
  let output = 'Deleted Containers:\n';
  for (const c of gone) {
    const removed = removeContainer(out.world, c.id);
    out.world = removed.world;
    out.events.push(...removed.events);
    output += `${c.id}\n`;
  }
  return { output, bytes };
}

function pruneNetworks(out: Out): Pruned {
  const gone = out.world.networks.filter(
    (n) => !isPredefined(n.name) && endpointsOf(out.world, n.name).length === 0,
  );
  if (!gone.length) return { output: '', bytes: 0 };
  const names = new Set(gone.map((n) => n.name));
  out.world = { ...out.world, networks: out.world.networks.filter((n) => !names.has(n.name)) };
  const events: SimEvent[] = gone.map((n) => ({ type: 'network.removed', name: n.name }));
  out.events.push(...events);
  return { output: `Deleted Networks:\n${gone.map((n) => `${n.name}\n`).join('')}`, bytes: 0 };
}

function pruneVolumes(out: Out): Pruned {
  const gone = out.world.volumes
    .filter((v) => isAnonymous(v) && usersOf(out.world, v.name).length === 0)
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  if (!gone.length) return { output: '', bytes: 0 };
  const bytes = gone.reduce((n, v) => n + volumeSize(out.world, v.name), 0);
  const dropped = dropVolumes(
    out.world,
    gone.map((v) => v.name),
  );
  out.world = dropped.world;
  out.events.push(...dropped.events);
  return { output: `Deleted Volumes:\n${gone.map((v) => `${v.name}\n`).join('')}`, bytes };
}

/** Images a prune takes: dangling (untagged) ones no container uses, or with `all` any unused. */
function prunableImages(world: DockerWorld, all: boolean): Image[] {
  return world.images.filter(
    (i) => (all || i.tags.length === 0) && !world.containers.some((c) => c.imageId === i.id),
  );
}

/** What a prune would take, for whoever looks at the question (the engine's guards). */
const about = (what: Record<string, string[] | number>): string => JSON.stringify(what);

const imageNames = (images: Image[]) => images.flatMap((i) => (i.tags.length ? i.tags : [i.id]));

function noFilters(flags: Parameters<typeof flagValues>[0], path: string, out: Out): boolean {
  if (flagValues(flags, 'filter').length === 0) return true;
  out.err(simulatorMessage(`${path} --filter todavía no está disponible`));
  return false;
}

// --- docker image prune ---

const IMAGE_PRUNE_SPEC: CommandSpec = {
  path: 'docker image prune',
  flags: [
    { long: 'all', short: 'a' },
    { long: 'force', short: 'f' },
    { long: 'filter', value: true },
  ],
};

/** `docker image prune [-a] [-f]` (act8-11/12/13/23). */
export const imagePrune: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, IMAGE_PRUNE_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length) {
    return argsError(out, 'docker image prune', 'no arguments', 'docker image prune [OPTIONS]');
  }
  if (!noFilters(flags, 'docker image prune', out)) return 1;
  const all = flagBool(flags, 'all');
  if (!flagBool(flags, 'force')) {
    const question = `WARNING! This will remove ${all ? 'all images without at least one container associated to them' : 'all dangling images'}.\nAre you sure you want to continue? [y/N] `;
    const gone = prunableImages(out.world, all);
    const ok = confirm(
      env,
      out,
      ['docker', 'image', 'prune', ...args],
      question,
      about({ images: imageNames(gone) }),
    );
    if (!ok) return 0;
  }
  const pruned = pruneImages(out, prunableImages(out.world, all));
  if (pruned.output) out.out(`${pruned.output}\n`);
  out.out(`Total reclaimed space: ${humanSize(pruned.bytes, 4)}\n`);
  return 0;
};

// --- docker builder prune ---

const BUILDER_PRUNE_SPEC: CommandSpec = {
  path: 'docker builder prune',
  flags: [
    { long: 'all', short: 'a' },
    { long: 'force', short: 'f' },
    { long: 'filter', value: true },
  ],
  unsupported: [
    'keep-storage',
    'reserved-space',
    'max-used-space',
    'min-free-space',
    'builder',
    'verbose',
  ],
};

/** Go's tabwriter with tabs as padding (`buildx`'s lists): each block aligns on its own. */
function tabBlock(rows: string[][]): string {
  const widths: number[] = [];
  for (const row of rows) {
    row.slice(0, -1).forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, Math.ceil((cell.length + 1) / 8) * 8);
    });
  }
  return rows
    .map(
      (row) =>
        row
          .map((cell, i) =>
            i < row.length - 1
              ? cell + '\t'.repeat(Math.ceil(((widths[i] ?? 0) - cell.length) / 8))
              : cell,
          )
          .join('') + '\n',
    )
    .join('');
}

/**
 * `docker builder prune [-a] [-f]` (act8-17/18/19): a one-line question, then the records removed
 * (the header goes out with the first one; each row is flushed on its own) and `Total:`.
 */
export const builderPrune: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, BUILDER_PRUNE_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length) {
    return argsError(out, 'docker builder prune', 'no arguments', 'docker builder prune');
  }
  if (!noFilters(flags, 'docker builder prune', out)) return 1;
  const all = flagBool(flags, 'all');
  if (!flagBool(flags, 'force')) {
    const question = `WARNING! This will remove ${all ? 'all build cache' : 'all dangling build cache'}. Are you sure you want to continue? [y/N] `;
    const ok = confirm(env, out, ['docker', 'builder', 'prune', ...args], question);
    if (!ok) return 0;
  }
  const { records, bytes } = pruneCache(out, all);
  const rows = byPruneOrder(records).map((r) => [
    `${r.id}${r.mutable ? '*' : ''}`.padEnd(40),
    'true ',
    humanSize(r.layer.size, 4).padEnd(10),
    ago(env.world, r.lastUsed),
  ]);
  const [first, ...rest] = rows;
  if (first) {
    out.out(tabBlock([['ID', 'RECLAIMABLE', 'SIZE', 'LAST ACCESSED'], first]));
    for (const row of rest) out.out(tabBlock([row]));
  }
  out.out(tabBlock([['Total:', humanSize(bytes, 4)]]));
  return 0;
};

// --- docker container prune ---

const CONTAINER_PRUNE_SPEC: CommandSpec = {
  path: 'docker container prune',
  flags: [
    { long: 'force', short: 'f' },
    { long: 'filter', value: true },
  ],
};

/** `docker container prune [-f]`. TODO(reference): its question and output (not captured). */
export const containerPrune: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, CONTAINER_PRUNE_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length) {
    return argsError(
      out,
      'docker container prune',
      'no arguments',
      'docker container prune [OPTIONS]',
    );
  }
  if (!noFilters(flags, 'docker container prune', out)) return 1;
  if (!flagBool(flags, 'force')) {
    const question =
      'WARNING! This will remove all stopped containers.\nAre you sure you want to continue? [y/N] ';
    const gone = stoppedContainers(out.world).map((c) => c.name);
    const ok = confirm(
      env,
      out,
      ['docker', 'container', 'prune', ...args],
      question,
      about({ containers: gone }),
    );
    if (!ok) return 0;
  }
  const pruned = pruneContainers(out);
  if (pruned.output) out.out(`${pruned.output}\n`);
  out.out(`Total reclaimed space: ${humanSize(pruned.bytes, 4)}\n`);
  return 0;
};

// --- docker system prune ---

const SYSTEM_PRUNE_SPEC: CommandSpec = {
  path: 'docker system prune',
  flags: [
    { long: 'all', short: 'a' },
    { long: 'force', short: 'f' },
    { long: 'volumes' },
    { long: 'filter', value: true },
  ],
};

/**
 * `docker system prune [-a] [--volumes] [-f]` (act8-14/15/16): the question lists what goes; on
 * `y`, each kind in Docker's order with its own section. TODO(reference): the output after `y`.
 */
export const systemPrune: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, SYSTEM_PRUNE_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length) {
    return argsError(out, 'docker system prune', 'no arguments', 'docker system prune [OPTIONS]');
  }
  if (!noFilters(flags, 'docker system prune', out)) return 1;
  const all = flagBool(flags, 'all');
  const volumes = flagBool(flags, 'volumes');
  if (!flagBool(flags, 'force')) {
    const bullets = [
      '  - all stopped containers',
      '  - all networks not used by at least one container',
      ...(volumes ? ['  - all anonymous volumes not used by at least one container'] : []),
      all
        ? '  - all images without at least one container associated to them'
        : '  - all dangling images',
      all ? '  - all build cache' : '  - unused build cache',
    ];
    const question = `WARNING! This will remove:\n${bullets.join('\n')}\n\nAre you sure you want to continue? [y/N] `;
    const stopped = stoppedContainers(out.world);
    const stoppedIds = new Set(stopped.map((c) => c.id));
    const after = {
      ...out.world,
      containers: out.world.containers.filter((c) => !stoppedIds.has(c.id)),
    };
    const what = about({
      containers: stopped.map((c) => c.name),
      images: imageNames(prunableImages(after, all)),
      ...(volumes
        ? {
            volumes: out.world.volumes
              .filter((v) => isAnonymous(v) && usersOf(after, v.name).length === 0)
              .map((v) => v.name),
          }
        : {}),
    });
    const ok = confirm(env, out, ['docker', 'system', 'prune', ...args], question, what);
    if (!ok) return 0;
  }
  let total = 0;
  const section = (pruned: Pruned) => {
    total += pruned.bytes;
    if (pruned.output) out.out(`${pruned.output}\n`);
  };
  section(pruneContainers(out));
  section(pruneNetworks(out));
  if (volumes) section(pruneVolumes(out));
  section(pruneImages(out, prunableImages(out.world, all)));
  const cache = pruneCache(out, all);
  total += cache.bytes;
  if (cache.records.length) {
    out.out(
      `Deleted build cache objects:\n${byPruneOrder(cache.records)
        .map((r) => `${r.id}\n`)
        .join('')}\n`,
    );
  }
  out.out(`Total reclaimed space: ${humanSize(total, 4)}\n`);
  return 0;
};

/** `docker system …`. */
export const system: DockerCommand = (args, env, out) => {
  const [action, ...rest] = args;
  if (action === 'df') return systemDf(rest, env, out);
  if (action === 'prune') return systemPrune(rest, env, out);
  if (action === undefined || action === '--help' || action === '-h') {
    out.out(
      groupHelp(
        'docker system COMMAND',
        'Manage Docker',
        [
          ['df', 'Show docker disk usage'],
          ['prune', 'Remove unused data'],
        ],
        'docker system',
      ),
    );
    return 0;
  }
  out.err(
    simulatorMessage(`'docker system ${action}' todavía no está disponible en este escenario`),
  );
  return 1;
};
