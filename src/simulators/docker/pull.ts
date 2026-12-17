/**
 * Images from the registry: the implicit pull of `docker run`, `docker pull` and `docker rmi`
 * (Engine 29.10, reference/outputs/act3-21 and 56).
 *
 * The simulated registry (`world.registry`) only has some images. A reference it does not have
 * may exist on the real Docker Hub, so the simulator says it does not have it instead of claiming
 * it does not exist; only a tag that is clearly not real gets the daemon's `not found`, and the
 * world's own images (built on the server, never pushed) get `pull access denied`.
 */
import { simulatorMessage } from '../shell';
import { flagBool, type CommandSpec } from './args';
import { argsError, parseOrFail } from './commands';
import { hexId, shortId } from './format';
import { Out, type DockerCommand } from './output';
import { Timeline } from './timeline';
import type { DockerWorld, Image } from './types';
import { findImage } from './world';

/** `nginx` → `nginx:latest`. */
export const withTag = (ref: string): string => (/:[^/]+$/.test(ref) ? ref : `${ref}:latest`);

const splitRef = (ref: string): [string, string] => {
  const full = withTag(ref);
  const colon = full.lastIndexOf(':');
  return [full.slice(0, colon), full.slice(colon + 1)];
};

/** `docker.io/library/nginx:1.27-alpine`, as the daemon names a reference. */
export function fullRef(ref: string): string {
  const tagged = withTag(ref);
  const path = tagged.includes('/') ? tagged : `library/${tagged}`;
  return /^[^/]+\.[^/]+\//.test(path) ? path : `docker.io/${path}`;
}

/** `library/nginx` for an official image. */
const remotePath = (repo: string) => (repo.includes('/') ? repo : `library/${repo}`);

/** Words official images use in their tags (`1.27-alpine3.21-perl`, `stable-bookworm`). */
const VARIANTS = new Set([
  'alpine',
  'slim',
  'bookworm',
  'bullseye',
  'trixie',
  'perl',
  'otel',
  'stable',
  'mainline',
  'latest',
]);

/**
 * Whether a tag the simulated registry lacks could exist on Docker Hub: a version no newer than
 * the ones it knows, and only the usual variant words. `9.99-nope` is clearly not real.
 */
function plausibleTag(tag: string, known: string[]): boolean {
  const majors = known
    .map((t) => /^(\d+)(?:\.\d+){0,2}(?:-|$)/.exec(t)?.[1])
    .filter((m): m is string => m !== undefined)
    .map(Number);
  const maxMajor = majors.length ? Math.max(...majors) : Infinity;
  const parts = tag.split('-');
  const version = /^(\d+)(?:\.\d+){0,2}$/.exec(parts[0] ?? '');
  if (version && Number(version[1]) > maxMajor) return false;
  const words = version ? parts.slice(1) : parts;
  return words.every((w) => VARIANTS.has(w.replace(/[\d.]+$/, '')));
}

/** Edit distance (with swaps of neighbours) of at most 2, and not the same name. */
function typoOf(name: string, known: string): boolean {
  if (name === known || Math.abs(name.length - known.length) > 2) return false;
  const d: number[][] = Array.from({ length: name.length + 1 }, (_, i) =>
    Array.from({ length: known.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= name.length; i++) {
    for (let j = 1; j <= known.length; j++) {
      const row = d[i] as number[];
      const prev = d[i - 1] as number[];
      const cost = name[i - 1] === known[j - 1] ? 0 : 1;
      row[j] = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && name[i - 1] === known[j - 2] && name[i - 2] === known[j - 1]) {
        row[j] = Math.min(row[j] ?? 0, ((d[i - 2] as number[])[j - 2] ?? 0) + 1);
      }
    }
  }
  return (d[name.length]?.[known.length] ?? Infinity) <= 2;
}

export type Lookup =
  { ok: true; image: Image } | { ok: false; error: string } | { ok: false; simulator: string };

/** What the registry answers for `ref`. */
export function lookupRegistry(world: DockerWorld, ref: string): Lookup {
  const tagged = withTag(ref);
  const remote = world.registry?.find((i) => i.tags.includes(tagged));
  if (remote) return { ok: true, image: remote };
  const [repo, tag] = splitRef(tagged);
  const sameRepo = (world.registry ?? [])
    .flatMap((i) => i.tags)
    .filter((t) => splitRef(t)[0] === repo)
    .map((t) => splitRef(t)[1]);
  if (sameRepo.length) {
    if (!plausibleTag(tag, sameRepo)) {
      return {
        ok: false,
        error: `Error response from daemon: failed to resolve reference "${fullRef(tagged)}": ${fullRef(tagged)}: not found`,
      };
    }
    const list = sameRepo.map((t) => `${repo}:${t}`);
    const options =
      list.length > 1
        ? `${list.slice(0, -1).join(', ')} o ${list[list.length - 1] ?? ''}`
        : list[0];
    return {
      ok: false,
      simulator: `el registro simulado no tiene ${tagged} (en Docker Hub puede existir). Probá con ${options}`,
    };
  }
  if (world.images.some((i) => i.tags.some((t) => splitRef(t)[0] === repo))) {
    // An image built on the server: it was never pushed to Docker Hub.
    // TODO(reference): the exact text on Engine 29 (containerd image store).
    return {
      ok: false,
      error: `Error response from daemon: pull access denied for ${repo}, repository does not exist or may require 'docker login'`,
    };
  }
  const repos = [
    ...new Set((world.registry ?? []).flatMap((i) => i.tags).map((t) => splitRef(t)[0])),
  ];
  const local = world.images.flatMap((i) => i.tags).map((t) => splitRef(t)[0]);
  if (
    !repo.includes('/') &&
    [...repos, ...local].some((known) => !known.includes('/') && typoOf(repo, known))
  ) {
    // A name without a namespace is an official image (`library/…`), and the official ones are
    // few: a misspelling of one (`myslq`) surely does not exist (act6-25).
    return {
      ok: false,
      error: `Error response from daemon: pull access denied for ${repo}, repository does not exist or may require 'docker login'`,
    };
  }
  return {
    ok: false,
    simulator: `${repo} no está en el registro simulado de este escenario${repos.length ? `: probá con ${repos.join(', ')}` : ''}`,
  };
}

function pullShape(image: Image): Required<Pick<Image, 'pull'>>['pull'] & { layers: string[] } {
  const layers = image.layers ?? [0, 1, 2, 3].map((i) => shortId(hexId(`layer/${image.id}/${i}`)));
  if (image.pull) return { ...image.pull, layers };
  const blobs = [0, 1].map((i) => shortId(hexId(`blob/${image.id}/${i}`)));
  const order = (items: string[], salt: string) =>
    [...items].sort((a, b) => (hexId(`${salt}/${a}`) < hexId(`${salt}/${b}`) ? -1 : 1));
  return {
    layers,
    blobs,
    downloaded: order([...layers, ...blobs], 'download'),
    extracted: order(layers, 'extract'),
    digest: hexId(`digest/${image.tags[0] ?? image.id}`),
  };
}

/**
 * The daemon's pull progress as it prints without a terminal (act3-21). In a terminal the real
 * CLI redraws one line per layer with bars; the simulator prints these final lines instead.
 * Returns the time each line appears, from `start`.
 */
function pullLines(image: Image, ref: string): { after: number; text: string }[] {
  const shape = pullShape(image);
  const [repo, tag] = splitRef(ref);
  const lines: { after: number; text: string }[] = [];
  lines.push({ after: 150, text: `${tag}: Pulling from ${remotePath(repo)}` });
  for (const l of shape.layers) lines.push({ after: 400, text: `${l}: Pulling fs layer` });
  let t = 400;
  for (const d of shape.downloaded) {
    t += 280;
    lines.push({ after: t, text: `${d}: Download complete` });
  }
  for (const e of shape.extracted) {
    t += 220;
    lines.push({ after: t, text: `${e}: Pull complete` });
  }
  lines.push({ after: t + 60, text: `Digest: sha256:${shape.digest}` });
  return lines;
}

/** Adds a pulled image under `ref` (or adds the tag to the same image already there). */
function store(
  world: DockerWorld,
  remote: Image,
  ref: string,
): { world: DockerWorld; image: Image } {
  const existing = world.images.find((i) => i.id === remote.id);
  if (existing) {
    const image = { ...existing, tags: [...new Set([...existing.tags, ref])] };
    return {
      world: { ...world, images: world.images.map((i) => (i.id === remote.id ? image : i)) },
      image,
    };
  }
  const image: Image = { ...remote, tags: [ref] };
  return { world: { ...world, images: [...world.images, image] }, image };
}

export type PullOutcome =
  { ok: true; image: Image } | { ok: false; error?: string; simulator?: string };

/**
 * Pulls `ref` on the timeline, writing the progress to `stream` (stderr for `docker run`, stdout
 * for `docker pull`). The image is in the world when the timeline reaches the end.
 */
export function pullOnTimeline(
  tl: Timeline,
  ref: string,
  out: Out,
  stream: 'stdout' | 'stderr',
): PullOutcome {
  const tagged = withTag(ref);
  const found = lookupRegistry(tl.world, tagged);
  if (!found.ok) return found;
  const start = tl.now;
  for (const line of pullLines(found.image, tagged)) {
    tl.at(start + line.after, () => out.write(stream, `${line.text}\n`, tl.now));
  }
  let image = found.image;
  const end = start + (pullLines(found.image, tagged).at(-1)?.after ?? 0) + 40;
  tl.at(end, () => {
    const stored = store(tl.world, found.image, tagged);
    tl.world = stored.world;
    image = stored.image;
    out.write(stream, `Status: Downloaded newer image for ${tagged}\n`, tl.now);
  });
  tl.run();
  return { ok: true, image };
}

// --- docker pull ---

const PULL_SPEC: CommandSpec = {
  path: 'docker pull',
  flags: [{ long: 'quiet', short: 'q' }],
  unsupported: ['all-tags', 'platform', 'disable-content-trust'],
};

export const pullCommand: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, PULL_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length !== 1) {
    return argsError(out, 'docker pull', '1 argument', 'docker pull [OPTIONS] NAME[:TAG|@DIGEST]');
  }
  const ref = flags.operands[0] ?? '';
  const tagged = withTag(ref);
  const quiet = flagBool(flags, 'quiet');
  const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
  if (!quiet && tagged !== ref)
    out.write(
      'stdout',
      `Using default tag: ${tagged.slice(tagged.lastIndexOf(':') + 1)}\n`,
      tl.now,
    );
  const local = findImage(tl.world, tagged);
  const found = lookupRegistry(tl.world, tagged);
  if (local && (!found.ok ? true : found.image.id === local.id)) {
    if (!quiet) {
      const [repo, tag] = splitRef(tagged);
      const shape = pullShape(found.ok ? found.image : local);
      out.write('stdout', `${tag}: Pulling from ${remotePath(repo)}\n`, tl.now);
      out.write('stdout', `Digest: sha256:${shape.digest}\n`, tl.now);
      out.write('stdout', `Status: Image is up to date for ${tagged}\n`, tl.now);
    }
    out.write('stdout', `${fullRef(tagged)}\n`, tl.now);
    out.discovered('image', tagged);
    return 0;
  }
  const silent = quiet ? new Out(out.world) : out;
  const pulled = pullOnTimeline(tl, tagged, silent, 'stdout');
  out.world = tl.world;
  if (!pulled.ok) {
    if (pulled.simulator) out.err(simulatorMessage(pulled.simulator));
    else out.err(`${pulled.error ?? ''}\n`);
    return 1;
  }
  out.write('stdout', `${fullRef(tagged)}\n`, tl.now);
  out.discovered('image', tagged);
  return 0;
};

// --- docker rmi / docker image rm ---

const RMI_SPEC: CommandSpec = {
  path: 'docker rmi',
  flags: [{ long: 'force', short: 'f' }],
  unsupported: ['no-prune', 'platform'],
};

/**
 * Removes images by reference or ID, as Engine 29's containerd image store does
 * (daemon/containerd/image_delete.go):
 * - By reference: a tag that other tags share is only untagged. The last tag of an image a
 *   container uses (in any state, even `Created`) is refused without `-f`; with `-f` only the
 *   tag goes and the image stays, untagged, for its containers.
 * - By ID: a running container using it refuses even `-f` ("cannot be forced"); a stopped one,
 *   or more than one tag, refuses without `-f`. Otherwise every tag goes and the image too.
 * Each refusal is an `image.remove-refused` event.
 */
export function rmiCommand(path = 'docker rmi'): DockerCommand {
  return (args, _env, out) => {
    const flags = parseOrFail(args, { ...RMI_SPEC, path }, out);
    if (typeof flags === 'number') return flags;
    if (flags.operands.length === 0) {
      return argsError(out, path, 'at least 1 argument', `${path} [OPTIONS] IMAGE [IMAGE...]`);
    }
    const force = flagBool(flags, 'force');
    const errors: string[] = [];
    for (const ref of flags.operands) {
      const world = out.world;
      const image = findImage(world, ref);
      if (!image) {
        errors.push(
          `Error response from daemon: No such image: ${ref.includes(':') || /^[0-9a-f]{6,}$/.test(ref) ? ref : withTag(ref)}`,
        );
        continue;
      }
      const byTag = image.tags.includes(withTag(ref));
      // The daemon names whichever container its map gives first (Go map order: arbitrary); the
      // simulator names a running one first, then by name, so the same world always says the same.
      const users = world.containers
        .filter((c) => c.imageId === image.id)
        .sort(
          (a, b) =>
            Number(b.state.status === 'running') - Number(a.state.status === 'running') ||
            (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
        );
      const refuse = (
        message: string,
        reason: 'container' | 'tags',
        container?: (typeof users)[number],
      ) => {
        errors.push(`Error response from daemon: ${message}`);
        out.events.push({
          type: 'image.remove-refused',
          ref,
          id: image.id,
          tags: image.tags,
          reason,
          ...(container ? { container: container.name } : {}),
          forced: force,
        });
      };
      const untag = (tags: string[]) => {
        out.world = {
          ...out.world,
          images: out.world.images.map((i) =>
            i.id === image.id ? { ...i, tags: i.tags.filter((t) => !tags.includes(t)) } : i,
          ),
        };
        for (const t of tags) out.out(`Untagged: ${t}\n`);
      };
      const remove = () => {
        // A stopped container keeps the content it was created from (`-f` by ID).
        const kept = users.length ? [{ ...image, tags: [] }] : [];
        out.world = {
          ...out.world,
          images: out.world.images.filter((i) => i.id !== image.id),
          ...(kept.length ? { retiredImages: [...(out.world.retiredImages ?? []), ...kept] } : {}),
        };
        out.out(`Deleted: sha256:${image.id}\n`);
        out.events.push({ type: 'image.removed', id: image.id, tags: image.tags });
      };
      if (byTag) {
        const tag = withTag(ref);
        if (image.tags.length > 1) {
          untag([tag]);
          continue;
        }
        const user = users[0];
        if (user && !force) {
          refuse(
            `conflict: unable to delete ${tag} (must be forced) - container ${shortId(user.id)} is using its referenced image ${shortId(image.id)}`,
            'container',
            user,
          );
          continue;
        }
        untag([tag]);
        // With -f an image in use only loses its name and stays as <untagged> for its containers
        // (softImageDelete). ⚠️ Not captured: from the v29.10.1 source.
        if (!user) remove();
        continue;
      }
      const running = users.find((c) => c.state.status === 'running');
      const stopped = users.find((c) => c.state.status !== 'running');
      // ⚠️ Not captured: the by-ID texts come from the v29.10.1 source (checkImageDeleteConflict).
      if (running) {
        refuse(
          `conflict: unable to delete ${shortId(image.id)} (cannot be forced) - image is being used by running container ${shortId(running.id)}`,
          'container',
          running,
        );
        continue;
      }
      if (stopped && !force) {
        refuse(
          `conflict: unable to delete ${shortId(image.id)} (must be forced) - image is being used by stopped container ${shortId(stopped.id)}`,
          'container',
          stopped,
        );
        continue;
      }
      if (image.tags.length > 1 && !force) {
        refuse(
          `conflict: unable to delete ${shortId(image.id)} (must be forced) - image is referenced in multiple repositories`,
          'tags',
        );
        continue;
      }
      // TODO(reference): removing by ID, with -f, an image a stopped container uses (the
      // container keeps its image ID; `docker ps -a` then shows it in IMAGE as the short ID).
      untag(image.tags);
      remove();
    }
    if (errors.length) {
      out.err(errors.join('\n') + '\n');
      return 1;
    }
    return 0;
  };
}
