/**
 * `docker run` (Engine 29, reference/outputs 54, 55, 56 and act3-21 to 26): pulls the image if it
 * is not local, creates the container (the name `Conflict` comes here, after the pull), and
 * starts it. With `-d` it prints the full ID before the start; if the start fails (a published
 * port is taken), the container stays `Created` and the error goes to stderr with exit 125.
 * Without `-d` the terminal stays attached to the container's output until Ctrl+C.
 */
import { simulatorMessage } from '../shell';
import { flagBool, flagValue, flagValues, parseFlags, type CommandSpec } from './args';
import { behaviorFor, exitContainer, newContainer } from './daemon';
import { STDIN_NOT_A_TERMINAL, containerShell, quoteArgv, runInContainer } from './exec';
import { hexId } from './format';
import { MIB, parseRam } from './memory';
import type { CommandEnv, DockerCommand, ExecSession, Out } from './output';
import { pullOnTimeline, withTag } from './pull';
import { Timeline } from './timeline';
import type { ContainerConfig, DockerWorld, Image, Mount, PortBinding } from './types';
import { findNetwork } from './network-model';
import { findImage } from './world';

const RUN_SPEC: CommandSpec = {
  path: 'docker run',
  flags: [
    { long: 'detach', short: 'd' },
    { long: 'name', value: true },
    { long: 'publish', short: 'p', value: true },
    { long: 'env', short: 'e', value: true },
    { long: 'restart', value: true },
    { long: 'memory', short: 'm', value: true },
    { long: 'memory-swap', value: true },
    { long: 'rm' },
    { long: 'entrypoint', value: true },
    { long: 'network', value: true },
    // Real flags the simulator does not run yet: parsed so the message is honest.
    { long: 'interactive', short: 'i' },
    { long: 'tty', short: 't' },
    { long: 'volume', short: 'v', value: true },
    { long: 'user', short: 'u', value: true },
    { long: 'workdir', short: 'w', value: true },
    { long: 'label', short: 'l', value: true },
  ],
  unsupported: [
    'net',
    'network-alias',
    'ip',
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
    'memory-reservation',
    'pids-limit',
    'log-driver',
    'log-opt',
  ],
  interspersed: false,
};

const NOT_YET = ['user', 'workdir', 'label'];

/**
 * `-v` as the CLI reads it: `name:/path` (a named volume, created if missing), `/host:/path` (a
 * bind mount of a host folder), `/path` (a new anonymous volume), each with an optional `:ro`.
 * `Mode` keeps what was asked: `z` for a named volume without options (act6 capture notes).
 */
function parseVolume(spec: string, cwd: string): Mount | { error: string } {
  const parts = spec.split(':');
  if (parts.length === 1) {
    if (!spec.startsWith('/')) return { error: spec };
    return { type: 'volume', name: '', destination: spec, readOnly: false, mode: '' };
  }
  if (parts.length > 3) return { error: spec };
  const [source = '', destination = '', options = ''] = parts;
  if (!destination.startsWith('/')) return { error: spec };
  const flags = options === '' ? [] : options.split(',');
  if (flags.some((f) => f !== 'ro' && f !== 'rw')) return { error: spec };
  const readOnly = flags.includes('ro');
  if (source.startsWith('/') || source.startsWith('.')) {
    const path = source.startsWith('/')
      ? source
      : `${cwd === '/' ? '' : cwd}/${source.replace(/^\.\/?/, '')}`;
    return {
      type: 'bind',
      name: path.replace(/(.)\/$/, '$1'),
      destination,
      readOnly,
      mode: options,
    };
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/.test(source)) return { error: spec };
  return { type: 'volume', name: source, destination, readOnly, mode: options || 'z' };
}

/** Docker's own minimum (daemon: `linuxMinMemory`). */
export const MIN_MEMORY = 6 * MIB;
export const MIN_MEMORY_ERROR = 'Minimum memory limit allowed is 6MB';

const fail = (out: Out, message: string, at?: number): number => {
  out.write('stderr', `docker: ${message}\n\nRun 'docker run --help' for more information\n`, at);
  return 125;
};

/** pflag's error for a value it cannot parse (exit 125, like the CLI's other flag errors). */
const badFlag = (out: Out, value: string, flag: string, reason: string): number => {
  out.err(`invalid argument "${value}" for "${flag}" flag: ${reason}\nSee 'docker run --help'.\n`);
  return 125;
};

/** `-p 80:80`, `-p 8080:80/tcp`, `-p 127.0.0.1:80:80`. */
export function parsePort(spec: string): PortBinding | undefined {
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

/**
 * Docker's generated `adjective_surname` name (the simulator's own, shorter list),
 * deterministic: from the time and how many containers exist. A taken name gets a digit, as the
 * daemon's retry does.
 */
function randomName(world: DockerWorld): string {
  const seed = Number.parseInt(
    hexId(`name/${world.now}/${world.containers.length}`).slice(0, 8),
    16,
  );
  const name = `${ADJECTIVES[seed % ADJECTIVES.length]}_${SURNAMES[Math.floor(seed / 16) % SURNAMES.length]}`;
  return world.containers.some((c) => c.name === name) ? `${name}${seed % 10}` : name;
}

type Policy = ContainerConfig['restartPolicy'];

/** `--restart`: `no`, `always`, `unless-stopped`, `on-failure[:N]`. */
export function parseRestart(
  text: string,
): { ok: true; policy: Policy } | { ok: false; error: string } {
  const [name = '', count, ...extra] = text.split(':');
  if (extra.length || (count !== undefined && !/^-?\d+$/.test(count))) {
    // TODO(reference): the CLI's text for a malformed policy on Engine 29.
    return {
      ok: false,
      error: 'invalid restart policy format: maximum retry count must be an integer',
    };
  }
  if (!['no', 'always', 'unless-stopped', 'on-failure'].includes(name)) {
    return {
      ok: false,
      error: `Error response from daemon: invalid restart policy: unknown policy '${name}'; use one of 'no', 'always', 'on-failure', or 'unless-stopped'`,
    };
  }
  if (count !== undefined && name !== 'on-failure') {
    return {
      ok: false,
      error: `Error response from daemon: invalid restart policy: maximum retry count can only be used with 'on-failure'`,
    };
  }
  if (Number(count) < 0) {
    return {
      ok: false,
      error: 'Error response from daemon: invalid restart policy: max-retry count must be >= 0',
    };
  }
  return {
    ok: true,
    policy: { name: name as Policy['name'], maximumRetryCount: Number(count ?? 0) },
  };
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
        "la ayuda completa de 'docker run' todavía no está disponible. En este escenario podés usar -d, --name, -p, -e, -m, --restart y --rm",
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
  const mounts: Mount[] = [];
  for (const spec of flagValues(flags, 'volume')) {
    const mount = parseVolume(spec, env.shell.cwd);
    if ('error' in mount) {
      out.err(
        simulatorMessage(
          `ese formato de -v (${spec}) todavía no está disponible: probá con -v nombre:/ruta, -v /carpeta:/ruta o -v /ruta (con :ro si va de solo lectura)`,
        ),
      );
      return 2;
    }
    mounts.push(mount);
  }
  const detach = flagBool(flags, 'detach');
  const ownCommand = flags.operands.length > 1 || flagValue(flags, 'entrypoint') !== undefined;
  if (!detach && !env.context.stdoutIsTTY && !ownCommand) {
    out.err(
      simulatorMessage(
        'docker run sin -d dentro de un pipe todavía no está disponible. Probá con docker run -d',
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
          `ese formato de -p (${spec}) todavía no está disponible: probá con -p 8080:80 o -p 127.0.0.1:8080:80`,
        ),
      );
      return 2;
    }
    ports.push(port);
  }
  const restart = parseRestart(flagValue(flags, 'restart') ?? 'no');
  if (!restart.ok) return fail(out, restart.error);
  const autoRemove = flagBool(flags, 'rm');
  if (autoRemove && restart.policy.name !== 'no') {
    // TODO(reference): capture `docker run --rm --restart always` on Engine 29.
    return fail(out, 'Conflicting options: --restart and --rm');
  }
  const memoryText = flagValue(flags, 'memory');
  const memory = memoryText === undefined ? 0 : parseRam(memoryText);
  if (memory === undefined) {
    return badFlag(out, memoryText ?? '', '-m, --memory', `invalid size: '${memoryText ?? ''}'`);
  }
  const swapText = flagValue(flags, 'memory-swap');
  const swap = swapText === undefined ? undefined : swapText === '-1' ? -1 : parseRam(swapText);
  if (swapText !== undefined && swap === undefined) {
    return badFlag(out, swapText, '--memory-swap', `invalid size: '${swapText}'`);
  }

  const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
  let image = findImage(tl.world, ref);
  if (!image) {
    // The daemon has no such image: the CLI pulls it and creates the container again.
    out.write('stderr', `Unable to find image '${withTag(ref)}' locally\n`, tl.now);
    const pulled = pullOnTimeline(tl, ref, out, 'stderr');
    out.world = tl.world;
    if (!pulled.ok) {
      if (pulled.simulator) {
        out.write('stderr', simulatorMessage(pulled.simulator), tl.now);
        return 125;
      }
      return fail(out, pulled.error ?? '', tl.now);
    }
    image = pulled.image;
  }
  out.discovered('image', image.tags[0] ?? image.id);

  const name = flagValue(flags, 'name') ?? randomName(tl.world);
  const taken = tl.world.containers.find((c) => c.name === name);
  if (taken) {
    return fail(
      out,
      `Error response from daemon: Conflict. The container name "/${name}" is already in use by container "${taken.id}". You have to remove (or rename) that container to be able to reuse that name.`,
      tl.now,
    );
  }
  // The daemon checks the network when it creates the container (after the pull).
  const networkFlag = flagValue(flags, 'network') ?? 'bridge';
  if (networkFlag === 'host' || networkFlag === 'none' || networkFlag.startsWith('container:')) {
    out.write(
      'stderr',
      simulatorMessage(
        `docker run --network ${networkFlag} todavía no está disponible: probá con --network <red>`,
      ),
      tl.now,
    );
    return 125;
  }
  const network = networkFlag === 'default' ? undefined : findNetwork(tl.world, networkFlag);
  if (networkFlag !== 'default' && !network) {
    // TODO(reference): capture `docker run --network nada` on Engine 29.
    return fail(out, `Error response from daemon: network ${networkFlag} not found`, tl.now);
  }
  const networkName = network?.name ?? 'bridge';
  if (memory > 0 && memory < MIN_MEMORY) {
    return fail(out, `Error response from daemon: ${MIN_MEMORY_ERROR}`, tl.now);
  }
  if (swap !== undefined && swap > 0 && memory > 0 && swap < memory) {
    return fail(
      out,
      'Error response from daemon: Minimum memoryswap limit should be larger than memory limit, see usage',
      tl.now,
    );
  }

  const env_ = new Map<string, string>();
  for (const pair of image.config.env)
    env_.set(pair.split('=')[0] ?? '', pair.slice(pair.indexOf('=') + 1));
  for (const pair of flagValues(flags, 'env')) {
    const eq = pair.indexOf('=');
    if (eq > 0) env_.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  const entrypointFlag = flagValue(flags, 'entrypoint');
  // `--entrypoint` replaces the image's ENTRYPOINT and drops its CMD (Docker's rule).
  const entrypoint =
    entrypointFlag === undefined
      ? image.config.entrypoint
      : entrypointFlag === ''
        ? []
        : [entrypointFlag];
  const command = cmd.length ? cmd : entrypointFlag === undefined ? image.config.cmd : [];
  const behavior = entrypointFlag === undefined ? behaviorFor(image, command) : undefined;
  const interactive = flagBool(flags, 'interactive');
  const tty = flagBool(flags, 'tty');
  if (!behavior && (cmd.length || entrypointFlag !== undefined)) {
    // A command of its own: the container runs it and exits (`ls`, `cat`, `npm ls`, `sh`).
    return runCommand({
      tl,
      out,
      env,
      image,
      name,
      ref,
      argv: processArgv(image, entrypoint, command),
      config: {
        env: [...env_].map(([k, v]) => `${k}=${v}`),
        cmd: command,
        entrypoint,
        workingDir: image.config.workingDir,
        user: image.config.user,
        labels: { ...image.config.labels },
        exposedPorts: [...image.config.exposedPorts],
        ports,
        mounts,
        restartPolicy: restart.policy,
        memoryLimit: memory,
        ...(autoRemove ? { autoRemove } : {}),
        networks: [{ name: networkName, aliases: [] }],
      },
      detach,
      interactive,
      tty,
    });
  }
  if ((interactive || tty) && !behavior) {
    out.write(
      'stderr',
      simulatorMessage('docker run -it sin un comando todavía no está disponible'),
      tl.now,
    );
    return 2;
  }
  const exposed = [...image.config.exposedPorts];
  for (const p of ports)
    if (!exposed.includes(`${p.containerPort}/${p.protocol}`))
      exposed.push(`${p.containerPort}/${p.protocol}`);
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
        mounts,
        restartPolicy: restart.policy,
        memoryLimit: memory,
        ...(swap !== undefined ? { memorySwap: swap } : {}),
        ...(autoRemove ? { autoRemove } : {}),
        networks: [{ name: networkName, aliases: [] }],
      },
      ...(behavior ? { behavior } : {}),
    },
    tl.now,
  );
  tl.add(container);
  if (detach) out.write('stdout', `${container.id}\n`, tl.now);
  out.discovered('container', name);
  let error: string | undefined;
  tl.startContainer(container.id, (e) => {
    error = e;
  });
  tl.run();
  out.world = tl.world;
  out.events.push(...tl.events);
  // TODO(reference): a failed start without -d (the capture is with -d).
  if (error !== undefined) return fail(out, `Error response from daemon: ${error}`, tl.now);
  if (detach) return 0;

  // Attached: what the container printed so far, then the rest as it comes.
  const started = out.world.containers.find((c) => c.id === container.id);
  for (const line of started?.logs ?? []) out.write(line.stream, `${line.text}\n`, tl.now);
  if (started && (started.state.status === 'running' || started.state.status === 'restarting')) {
    out.stream = {
      sources: [{ containerId: container.id, printed: started.logs.length, prefix: '' }],
      timestamps: false,
      attached: container.id,
    };
  }
  return 0;
};

/**
 * The process a container runs: ENTRYPOINT then CMD. Node's images have
 * `docker-entrypoint.sh`, which runs the command as is when it is a program on the PATH and
 * passes it to `node` otherwise (`docker run node:20-alpine script.js`; act4-13).
 */
function processArgv(image: Image, entrypoint: string[], command: string[]): string[] {
  if (entrypoint[0] === 'docker-entrypoint.sh' && entrypoint.length === 1) {
    const first = command[0] ?? '';
    const program = first.slice(first.lastIndexOf('/') + 1);
    const runsAsIs =
      first !== '' && !first.startsWith('-') && image.rootfs.binaries.includes(program);
    return runsAsIs ? command : ['node', ...command];
  }
  return [...entrypoint, ...command];
}

const SHELL_PROGRAMS = new Set(['sh', '/bin/sh', 'ash', '/bin/ash', 'bash', '/bin/bash']);

interface CommandRun {
  tl: Timeline;
  out: Out;
  env: CommandEnv;
  image: Image;
  name: string;
  ref: string;
  argv: string[];
  config: ContainerConfig;
  detach: boolean;
  interactive: boolean;
  tty: boolean;
}

/**
 * A container that runs a command of its own and ends: created, started, the command runs in
 * the image's filesystem, and the container exits with its code (`--rm` removes it). `-it` with a
 * shell opens that shell as the container's process.
 */
function runCommand(run: CommandRun): number {
  const { tl, out, env, image, argv, config } = run;
  const program = argv[0] ?? '';
  const base = program.slice(program.lastIndexOf('/') + 1);
  const container = newContainer(
    { name: run.name, image: run.ref, imageId: image.id, config },
    tl.now,
  );
  tl.add(container);
  out.discovered('container', run.name);
  if (!image.rootfs.binaries.includes(base)) {
    // The runtime cannot start the process: the container stays Created (removed with --rm).
    // TODO(reference): capture on Engine 29 (`docker run --rm img nosuchprogram`).
    if (config.autoRemove) tl.remove(container.id);
    out.world = tl.world;
    out.events.push(...tl.events);
    if (run.detach) out.write('stdout', `${container.id}\n`, tl.now);
    out.write(
      'stderr',
      `docker: Error response from daemon: failed to create task for container: failed to create shim task: OCI runtime create failed: runc create failed: unable to start container process: error during container init: exec: "${program}": executable file not found in $PATH\n\nRun 'docker run --help' for more information\n`,
      tl.now,
    );
    return 127;
  }
  if (run.detach) out.write('stdout', `${container.id}\n`, tl.now);
  let error: string | undefined;
  tl.startContainer(container.id, (e) => {
    error = e;
  });
  tl.run();
  out.world = tl.world;
  out.events.push(...tl.events);
  if (error !== undefined) return fail(out, `Error response from daemon: ${error}`, tl.now);

  const user = config.user || 'root';
  const session: ExecSession = {
    containerId: container.id,
    shell: image.rootfs.shell,
    user,
    workdir: config.workingDir || '/',
    env: [
      `HOSTNAME=${container.id.slice(0, 12)}`,
      ...config.env,
      `HOME=${user === 'root' ? '/root' : `/home/${user}`}`,
    ],
    main: true,
  };
  const state = containerShell(out.world, session, env.shell.fs);
  if (!state) return 1;
  const isShell = SHELL_PROGRAMS.has(program);
  if (isShell && !argv.includes('-c')) {
    if (run.interactive && run.tty && !run.detach) {
      if (!env.context.stdinIsTTY) {
        out.write('stderr', STDIN_NOT_A_TERMINAL, tl.now);
        return 1;
      }
      out.session = session;
      return 0;
    }
    // Without -i the shell reads an empty stdin and exits at once.
    const ended = exitContainer(out.world, container.id, 0);
    out.world = ended.world;
    out.events.push(...ended.events);
    return 0;
  }
  const line = isShell ? (argv[argv.indexOf('-c') + 1] ?? '') : quoteArgv(argv);
  const result = runInContainer(out.world, env.behaviors, session, state, line, {
    stdin: run.interactive ? (env.context.stdinIsTTY ? null : env.stdin) : '',
    tty: run.tty,
    host: env.shell.fs,
  });
  out.world = result.world;
  if (result.host) out.fs = result.host;
  out.events.push(...result.events);
  // What it printed is the container's log too (`docker logs` shows it afterwards).
  const at = out.world.now;
  const logs = result.output.flatMap((chunk) =>
    chunk.text
      .replace(/\n$/, '')
      .split('\n')
      .map((text) => ({ time: at, stream: chunk.stream, text })),
  );
  out.world = {
    ...out.world,
    containers: out.world.containers.map((c) =>
      c.id === container.id ? { ...c, logs: [...c.logs, ...logs] } : c,
    ),
  };
  const ended = exitContainer(out.world, container.id, result.exitCode);
  out.world = ended.world;
  out.events.push(...ended.events);
  if (!run.detach) for (const chunk of result.output) out.write(chunk.stream, chunk.text, at);
  return run.detach ? 0 : result.exitCode;
}
