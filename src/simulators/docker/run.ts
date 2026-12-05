/**
 * `docker run -d` (Engine 29, reference/outputs 54, 55 and 56): pulls the image if it is not
 * local, creates the container, prints its full ID and starts it. If the start fails (a published
 * port is taken), the container stays `Created` and the error goes to stderr with exit 125.
 */
import { simulatorMessage } from '../shell';
import { flagBool, flagValue, flagValues, parseFlags, type CommandSpec } from './args';
import { behaviorFor, newContainer } from './daemon';
import { hexId, shortId } from './format';
import type { CommandEnv, DockerCommand, Out } from './output';
import { Timeline } from './timeline';
import type { DockerWorld, Image, PortBinding } from './types';
import { findImage } from './world';

const RUN_SPEC: CommandSpec = {
  path: 'docker run',
  flags: [
    { long: 'detach', short: 'd' },
    { long: 'name', value: true },
    { long: 'publish', short: 'p', value: true },
    { long: 'env', short: 'e', value: true },
    { long: 'restart', value: true },
    // Real flags the simulator does not run yet: parsed so the message is honest.
    { long: 'interactive', short: 'i' },
    { long: 'tty', short: 't' },
    { long: 'volume', short: 'v', value: true },
    { long: 'user', short: 'u', value: true },
    { long: 'workdir', short: 'w', value: true },
    { long: 'memory', short: 'm', value: true },
    { long: 'label', short: 'l', value: true },
  ],
  unsupported: [
    'rm',
    'network',
    'entrypoint',
    'env-file',
    'hostname',
    'mount',
    'platform',
    'pull',
    'health-cmd',
    'health-interval',
    'cpus',
    'privileged',
    'add-host',
    'expose',
    'publish-all',
    'init',
    'read-only',
  ],
  interspersed: false,
};

const NOT_YET = ['interactive', 'tty', 'volume', 'user', 'workdir', 'memory', 'label'];

const fail = (out: Out, message: string, at?: number): number => {
  out.write('stderr', `docker: ${message}\n\nRun 'docker run --help' for more information\n`, at);
  return 125;
};

/** `docker.io/library/nginx:1.27-alpine`, as the daemon names a reference. */
function fullRef(ref: string): string {
  const withTag = /:[^/]+$/.test(ref) ? ref : `${ref}:latest`;
  const path = withTag.includes('/') ? withTag : `library/${withTag}`;
  return /^[^/]+\.[^/]+\//.test(path) ? path : `docker.io/${path}`;
}

function layersOf(image: Image): string[] {
  return image.layers ?? [0, 1, 2, 3].map((i) => shortId(hexId(`layer/${image.id}/${i}`)));
}

/**
 * Pulls `ref` from the registry. Without a terminal the daemon's messages come one per line; in
 * a terminal each layer's line is redrawn in place, and the simulator prints the final screen
 * (one `Pull complete` per layer). TODO(reference): capture a pull in a terminal.
 */
function pull(
  tl: Timeline,
  ref: string,
  terminal: boolean,
  out: Out,
): { ok: true; image: Image } | { ok: false } {
  const withTag = /:[^/]+$/.test(ref) ? ref : `${ref}:latest`;
  out.write('stderr', `Unable to find image '${withTag}' locally\n`, tl.now);
  const remote = tl.world.registry?.find((i) => i.tags.includes(withTag));
  if (!remote) {
    const repo = withTag.slice(0, withTag.lastIndexOf(':'));
    const known = tl.world.registry?.some((i) => i.tags.some((t) => t.startsWith(`${repo}:`)));
    // TODO(reference): the text for a repository that does not exist.
    const message = known
      ? `Error response from daemon: failed to resolve reference "${fullRef(withTag)}": ${fullRef(withTag)}: not found`
      : `Error response from daemon: pull access denied for ${repo}, repository does not exist or may require 'docker login'`;
    fail(out, message, tl.now);
    return { ok: false };
  }
  const tag = withTag.slice(withTag.lastIndexOf(':') + 1);
  const repo = withTag.slice(0, withTag.lastIndexOf(':'));
  const layers = layersOf(remote);
  const lines: string[] = [];
  lines.push(`${tag}: Pulling from ${repo.includes('/') ? repo : `library/${repo}`}`);
  if (terminal) for (const l of layers) lines.push(`${l}: Pull complete `);
  else {
    for (const l of layers) lines.push(`${l}: Pulling fs layer`);
    for (const l of layers) lines.push(`${l}: Download complete`);
    for (const l of layers) lines.push(`${l}: Pull complete`);
  }
  lines.push(`Digest: sha256:${hexId(`digest/${withTag}`)}`);
  lines.push(`Status: Downloaded newer image for ${withTag}`);
  // About 300 ms per layer.
  lines.forEach((line, i) => {
    tl.after(((i + 1) * 300 * layers.length) / lines.length, () =>
      out.write('stderr', line + '\n', tl.now),
    );
  });
  tl.after(300 * layers.length, () => undefined);
  tl.run();
  const image: Image = { ...remote, tags: [withTag] };
  const existing = tl.world.images.find((i) => i.id === remote.id);
  tl.world = existing
    ? {
        ...tl.world,
        images: tl.world.images.map((i) =>
          i.id === remote.id ? { ...i, tags: [...new Set([...i.tags, withTag])] } : i,
        ),
      }
    : { ...tl.world, images: [...tl.world.images, image] };
  return { ok: true, image: existing ?? image };
}

/** `-p 80:80`, `-p 8080:80/tcp`, `-p 127.0.0.1:80:80`. */
function parsePort(spec: string): PortBinding | undefined {
  const m = /^(?:(\d+\.\d+\.\d+\.\d+):)?(\d+):(\d+)(?:\/(tcp|udp))?$/.exec(spec);
  if (!m) return undefined;
  return {
    hostIp: m[1] ?? '0.0.0.0',
    hostPort: Number(m[2]),
    containerPort: Number(m[3]),
    protocol: (m[4] ?? 'tcp') as 'tcp' | 'udp',
  };
}

const ADJECTIVES = [
  'brave',
  'calm',
  'eager',
  'gentle',
  'happy',
  'jolly',
  'kind',
  'lucid',
  'quirky',
  'zen',
];
const SURNAMES = [
  'agnesi',
  'babbage',
  'curie',
  'hopper',
  'lovelace',
  'noether',
  'shannon',
  'turing',
];

/** Docker's random `adjective_scientist` name, deterministic from the time. */
function randomName(world: DockerWorld): string {
  const seed = Number.parseInt(hexId(`name/${world.now}`).slice(0, 8), 16);
  const name = `${ADJECTIVES[seed % ADJECTIVES.length]}_${SURNAMES[Math.floor(seed / 16) % SURNAMES.length]}`;
  return world.containers.some((c) => c.name === name) ? `${name}${seed % 10}` : name;
}

export const run: DockerCommand = (args, env: CommandEnv, out) => {
  const parsed = parseFlags(args, RUN_SPEC);
  if (!parsed.ok) {
    out.err(parsed.stderr);
    return parsed.exitCode;
  }
  const flags = parsed.flags;
  if (flagBool(flags, 'help')) {
    out.out(
      simulatorMessage(
        "la ayuda completa de 'docker run' todavía no está disponible. En este escenario podés usar -d, --name, -p, -e y --restart",
      ),
    );
    return 0;
  }
  const notYet = NOT_YET.find((f) => flags.values.has(f));
  if (notYet) {
    out.err(
      simulatorMessage(`docker run --${notYet} todavía no está disponible en este escenario`),
    );
    return 2;
  }
  const [ref, ...cmd] = flags.operands;
  if (ref === undefined) {
    out.err(
      "docker: 'docker run' requires at least 1 argument\n\nUsage:  docker run [OPTIONS] IMAGE [COMMAND] [ARG...]\n\nSee 'docker run --help' for more information\n",
    );
    return 1;
  }
  if (!flagBool(flags, 'detach')) {
    out.err(
      simulatorMessage(
        'docker run sin -d (pegado a la terminal) todavía no está disponible en este escenario. Probá con docker run -d',
      ),
    );
    return 2;
  }
  const ports: PortBinding[] = [];
  for (const spec of flagValues(flags, 'publish')) {
    const port = parsePort(spec);
    if (!port) {
      out.err(
        simulatorMessage(
          `ese formato de -p (${spec}) todavía no está disponible: probá con -p 8080:80`,
        ),
      );
      return 2;
    }
    ports.push(port);
  }
  const restart = flagValue(flags, 'restart') ?? 'no';
  const [policy = 'no', retries = '0'] = restart.split(':');
  if (!['no', 'always', 'unless-stopped', 'on-failure'].includes(policy)) {
    return fail(out, `invalid restart policy '${restart}'`);
  }

  const tl = new Timeline(out.world, env.behaviors);
  const name = flagValue(flags, 'name') ?? randomName(tl.world);
  const taken = tl.world.containers.find((c) => c.name === name);
  if (taken) {
    return fail(
      out,
      `Error response from daemon: Conflict. The container name "/${name}" is already in use by container "${taken.id}". You have to remove (or rename) that container to be able to reuse that name.`,
    );
  }
  let image = findImage(tl.world, ref);
  if (!image) {
    const pulled = pull(tl, ref, env.tty && env.context.stderrIsTTY, out);
    out.world = tl.world;
    if (!pulled.ok) return 125;
    image = pulled.image;
  }
  out.discovered('image', image.tags[0] ?? image.id);

  const env_ = new Map<string, string>();
  for (const pair of image.config.env)
    env_.set(pair.split('=')[0] ?? '', pair.slice(pair.indexOf('=') + 1));
  for (const pair of flagValues(flags, 'env')) {
    const eq = pair.indexOf('=');
    if (eq > 0) env_.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  const command = cmd.length ? cmd : image.config.cmd;
  const exposed = [...image.config.exposedPorts];
  for (const p of ports)
    if (!exposed.includes(`${p.containerPort}/${p.protocol}`))
      exposed.push(`${p.containerPort}/${p.protocol}`);
  const behavior = behaviorFor(image, command);
  const container = newContainer(
    {
      name,
      image: ref,
      imageId: image.id,
      config: {
        env: [...env_].map(([k, v]) => `${k}=${v}`),
        cmd: command,
        entrypoint: image.config.entrypoint,
        workingDir: image.config.workingDir,
        user: image.config.user,
        labels: { ...image.config.labels },
        exposedPorts: exposed,
        ports,
        mounts: [],
        restartPolicy: {
          name: policy as 'no' | 'always' | 'unless-stopped' | 'on-failure',
          maximumRetryCount: Number(retries) || 0,
        },
        memoryLimit: 0,
        networks: [{ name: 'bridge', aliases: [] }],
      },
      ...(behavior ? { behavior } : {}),
    },
    tl.now,
  );
  tl.add(container);
  out.write('stdout', `${container.id}\n`, tl.now);
  out.discovered('container', name);
  let error: string | undefined;
  tl.startContainer(container.id, (e) => {
    error = e;
  });
  tl.run();
  out.world = tl.world;
  out.events.push(...tl.events);
  if (error !== undefined) return fail(out, `Error response from daemon: ${error}`, tl.now);
  return 0;
};
