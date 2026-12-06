/**
 * Image commands of Act 4: `docker build`, `docker tag`, `docker history` and `docker push`.
 * Outputs from reference/outputs/act4-*.txt (Engine 29.10, containerd image store).
 */
import { lookup, normalizePath, simulatorMessage } from '../shell';
import { flagBool, flagValue, flagValues, type CommandSpec } from './args';
import { buildImage, writeBuild } from './build';
import { parseOrFail } from './commands';
import { ellipsis, hexId, humanDuration, humanSize, shortId, tabwrite } from './format';
import { withTag } from './pull';
import { findImage } from './world';
import type { DockerCommand, Out } from './output';
import type { HistoryEntry, Image } from './types';

const BUILD_SPEC: CommandSpec = {
  path: 'docker buildx build',
  flags: [
    { long: 'tag', short: 't', value: true },
    { long: 'file', short: 'f', value: true },
    { long: 'quiet', short: 'q' },
    { long: 'no-cache' },
    { long: 'pull' },
    { long: 'progress', value: true },
  ],
  unsupported: [
    'secret',
    'build-arg',
    'target',
    'platform',
    'push',
    'load',
    'output',
    'cache-from',
    'cache-to',
    'label',
    'network',
    'ssh',
    'add-host',
    'iidfile',
    'metadata-file',
    'builder',
    'build-context',
    'shm-size',
    'ulimit',
    'attest',
    'provenance',
    'sbom',
    'annotation',
    'allow',
    'call',
    'check',
    'no-cache-filter',
  ],
};

/** A reference as `docker build -t` accepts it: lowercase repository, optional tag. */
const VALID_REF =
  /^[a-z0-9]+(?:[._-][a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)*(?::[\w][\w.-]{0,127})?$/;

/** `docker build` (= `docker buildx build`, `docker image build`). */
export const build: DockerCommand = (args, env, out) => {
  if (args.some((a) => a === '--secret' || a.startsWith('--secret='))) {
    return notSimulatedImage(out, 'docker build --secret');
  }
  const flags = parseOrFail(args, BUILD_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length !== 1) {
    out.err(
      `ERROR: docker: 'docker buildx build' requires 1 argument\n\nUsage:  docker buildx build [OPTIONS] PATH | URL | -\n\nRun 'docker buildx build --help' for more information\n`,
    );
    return 1;
  }
  const operand = flags.operands[0] ?? '';
  if (operand === '-' || /^(https?|git):\/\/|^git@/.test(operand)) {
    out.err(
      simulatorMessage(
        'construir desde stdin o desde una URL todavía no está disponible: pasale una carpeta',
      ),
    );
    return 1;
  }
  const tags = flagValues(flags, 'tag');
  for (const tag of tags) {
    if (!VALID_REF.test(tag)) {
      out.err(
        `ERROR: failed to build: invalid tag "${tag}": invalid reference format${/[A-Z]/.test(tag) ? ': repository name must be lowercase' : ''}\n`,
      );
      return 1;
    }
  }
  const progress = flagValue(flags, 'progress') ?? 'auto';
  if (!['auto', 'tty', 'plain', 'quiet', 'rawjson'].includes(progress)) {
    out.err(`ERROR: failed to build: invalid progress mode ${progress}\n`);
    return 1;
  }
  if (progress === 'rawjson') {
    out.err(simulatorMessage('--progress=rawjson todavía no está disponible'));
    return 1;
  }
  const shell = env.shell;
  const context = normalizePath(operand, shell.cwd, shell.home);
  const found = lookup(shell.fs, shell.cwd, operand, shell.user);
  if (!found.ok || found.node.kind !== 'dir') {
    // TODO(reference): buildx's text for a missing context folder.
    out.err(`ERROR: failed to build: unable to prepare context: path "${operand}" not found\n`);
    return 1;
  }
  const file = flagValue(flags, 'file');
  const dockerfile = file === undefined ? undefined : normalizePath(file, shell.cwd, shell.home);

  const quiet = flagBool(flags, 'quiet') || progress === 'quiet';
  const terminal = env.tty && env.context.stderrIsTTY;
  const mode = quiet
    ? 'quiet'
    : progress === 'plain' ||
        (progress === 'auto' && !terminal) ||
        (progress === 'tty' && !terminal)
      ? 'plain'
      : 'tty';

  const outcome = buildImage(out.world, env.behaviors, shell.fs, env.hooks, {
    context,
    ...(dockerfile !== undefined ? { dockerfile } : {}),
    tags,
    noCache: flagBool(flags, 'no-cache'),
  });
  out.world = outcome.world;
  out.events.push(...outcome.events);
  const columns = Number.parseInt(shell.env['COLUMNS'] ?? '', 10);
  const code = writeBuild(out, outcome, mode, {
    columns: Number.isFinite(columns) && columns > 20 ? columns : 80,
  });
  if (outcome.ok) out.discovered('image', outcome.image.tags[0] ?? outcome.image.id);
  return code;
};

/** `docker tag SOURCE TARGET`: one more name for an image (a tag moves if it was elsewhere). */
export function tagCommand(path = 'docker tag'): DockerCommand {
  return (args, _env, out) => {
    const flags = parseOrFail(args, { path, flags: [] }, out);
    if (typeof flags === 'number') return flags;
    if (flags.operands.length !== 2) {
      out.err(
        `docker: '${path}' requires 2 arguments\n\nUsage:  ${path} SOURCE_IMAGE[:TAG] TARGET_IMAGE[:TAG]\n\nRun '${path} --help' for more information\n`,
      );
      return 1;
    }
    const [source = '', target = ''] = flags.operands;
    const image = findImage(out.world, source);
    if (!image) {
      out.err(`Error response from daemon: No such image: ${withTag(source)}\n`);
      return 1;
    }
    if (!VALID_REF.test(target)) {
      out.err(
        `Error parsing reference: "${target}" is not a valid repository/tag: invalid reference format${/[A-Z]/.test(target) ? ': repository name must be lowercase' : ''}\n`,
      );
      return 1;
    }
    const ref = withTag(target);
    out.world = {
      ...out.world,
      images: out.world.images.map((i) => {
        const tags = i.tags.filter((t) => t !== ref);
        return i.id === image.id ? { ...i, tags: [...tags, ref] } : { ...i, tags };
      }),
    };
    out.discovered('image', ref);
    return 0;
  };
}

/** Rows of `docker history`, newest first. An image without recorded history is one row. */
function historyRows(image: Image): HistoryEntry[] {
  const rows = image.history ?? [
    { created: image.created, createdBy: '', size: image.size, empty: false },
  ];
  return [...rows].reverse();
}

const HISTORY_SPEC: CommandSpec = {
  path: 'docker history',
  flags: [
    { long: 'no-trunc' },
    { long: 'human', short: 'H', value: true },
    { long: 'quiet', short: 'q' },
  ],
  unsupported: ['format', 'platform'],
};

/** `docker history IMAGE` (`docker image history`): one row per instruction, newest first. */
export function historyCommand(path = 'docker history'): DockerCommand {
  return (args, _env, out) => {
    const flags = parseOrFail(args, { ...HISTORY_SPEC, path }, out);
    if (typeof flags === 'number') return flags;
    if (flags.operands.length !== 1) {
      out.err(
        `docker: '${path}' requires 1 argument\n\nUsage:  ${path} [OPTIONS] IMAGE\n\nRun '${path} --help' for more information\n`,
      );
      return 1;
    }
    const ref = flags.operands[0] ?? '';
    const image = findImage(out.world, ref);
    if (!image) {
      out.err(`Error response from daemon: No such image: ${withTag(ref)}\n`);
      return 1;
    }
    out.discovered('image', image.tags[0] ?? image.id);
    const noTrunc = flagBool(flags, 'no-trunc');
    const rows = historyRows(image);
    const now = out.world.now;
    const idText = (i: number) =>
      i === 0 ? (noTrunc ? `sha256:${image.id}` : shortId(image.id)) : '<missing>';
    if (flagBool(flags, 'quiet')) {
      out.out(rows.map((_, i) => idText(i) + '\n').join(''));
      return 0;
    }
    const human = (flagValue(flags, 'human') ?? 'true') !== 'false';
    const table = [
      ['IMAGE', 'CREATED', 'CREATED BY', 'SIZE', 'COMMENT'],
      ...rows.map((r, i) => [
        idText(i),
        human ? `${humanDuration(now - r.created)} ago` : new Date(r.created).toISOString(),
        noTrunc ? r.createdBy : ellipsis(r.createdBy, 45),
        human ? humanSize(r.size) : String(r.size),
        r.comment ?? '',
      ]),
    ];
    out.out(tabwrite(table));
    return 0;
  };
}

/**
 * `docker push`: Lumen has no registry, so the name means Docker Hub and Docker Hub refuses
 * (act4-25, collapsed to one `Waiting` line per layer).
 */
export const push: DockerCommand = (args, _env, out) => {
  const flags = parseOrFail(
    args,
    {
      path: 'docker push',
      flags: [
        { long: 'all-tags', short: 'a' },
        { long: 'quiet', short: 'q' },
      ],
      unsupported: ['platform', 'disable-content-trust'],
    },
    out,
  );
  if (typeof flags === 'number') return flags;
  if (flags.operands.length !== 1) {
    out.err(
      `docker: 'docker push' requires 1 argument\n\nUsage:  docker push [OPTIONS] NAME[:TAG]\n\nRun 'docker push --help' for more information\n`,
    );
    return 1;
  }
  const ref = flags.operands[0] ?? '';
  const image = findImage(out.world, ref);
  if (!image) {
    out.err(`An image does not exist locally with the tag: ${ref.replace(/:latest$/, '')}\n`);
    return 1;
  }
  const repo = withTag(ref).replace(/:[^:/]+$/, '');
  const full = repo.includes('/') ? `docker.io/${repo}` : `docker.io/library/${repo}`;
  out.out(`The push refers to repository [${full}]\n`);
  const layers = (image.history ?? []).filter((h) => !h.empty);
  const count = Math.max(1, layers.length);
  for (let i = 0; i < count; i++) {
    out.out(`${shortId(hexId(`push/${image.id}/${i}`))}: Waiting\n`);
  }
  out.err(
    'push access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed\n',
  );
  return 1;
};

/** Commands about images that the scenario does not simulate (honest message, exit 1). */
export const notSimulatedImage = (out: Out, command: string): number => {
  out.err(simulatorMessage(`${command} todavía no está disponible.`));
  return 1;
};
