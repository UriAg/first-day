/**
 * `docker compose up -d`, `restart`, `stop`, `start` and `down` (Compose v5.8, reference/outputs
 * 36, 40, 42, 43, 47, 48 and act2-*). They run on a `Timeline`: the progress events carry the
 * simulated time they happen at, and the world advances while they happen.
 *
 * `up -d` reconciles: for each service, the hash of its configuration now (file + `.env`) against
 * the `com.docker.compose.config-hash` label of its container. Same hash and running: `Running`.
 * Different hash (or `--force-recreate`): the old container is stopped and removed and a new one
 * is created from the current configuration (new ID, fresh logs). No container: it is created.
 * Then every target that is not running is started, dependencies first.
 */
import { writtenBy } from './logs';
import { simulatorMessage } from '../shell';
import { help } from './help';
import { flagBool, flagValue, parseFlags, type CommandSpec, type ParsedFlags } from './args';
import type { ComposeOptions } from './commands';
import { beginWait, stepWait } from './compose-wait';
import { resolveCompose } from './commands';
import {
  COMPOSE_VERSION,
  containerSpec,
  dependencyOrder,
  loadProject,
  projectNetwork,
  projectOf,
  serviceContainer,
  serviceOf,
  withDependencies,
  type ComposeProject,
  type ServiceModel,
} from './compose-project';
import { newContainer } from './daemon';
import { lookupRegistry } from './pull';
import { findImage } from './world';
import { hexId } from './format';
import { dropVolumes, isAnonymous } from './volumes';
import type { OutputChunk } from '../shell';
import { Out, type CommandEnv, type DockerCommand } from './output';
import { writeProgress, type ProgressEvent } from './progress';
import { composeWarning } from './logrus';
import { activeEndpointsError } from './network-model';
import { Timeline } from './timeline';
import { asMap, parseYaml, serviceNames } from './yaml';
import type { Behaviors, Container, DockerWorld, SimEvent } from './types';

/** How long Compose's own steps take (implementation data, fitted to reference/outputs). */
const TIMING = {
  /** After the old container exited, until the new one exists. */
  recreateCreate: 500,
  /** From the new container's creation to `Recreated` (rename, remove the old one). */
  recreateDone: 2600,
  /** `Creating` → `Created`. TODO(reference): capture a TTY `up -d` that creates. */
  create: 300,
  /** Between the end of the create phase and the first `Starting`. */
  startPhase: 100,
  remove: 100,
  network: 200,
};

// --- Help (Cobra's format: pflag wraps the descriptions to the terminal width - 1) ---

// The real lists have more options; the help shows the real header and the options this scenario
// supports, in Cobra's alphabetical order, at the column of the full list. TODO(reference):
// capture the full `--help` of each command.
const HELPS: Record<string, (env: CommandEnv) => string> = {
  up: (env) =>
    help(
      'docker compose up [OPTIONS] [SERVICE...]',
      'Create and start containers',
      [
        {
          flag: '      --abort-on-container-exit',
          usage: 'Stops all containers if any container was stopped. Incompatible with -d',
        },
        { flag: '  -d, --detach', usage: 'Detached mode: Run containers in the background' },
        {
          flag: '      --force-recreate',
          usage: "Recreate containers even if their configuration and image haven't changed",
        },
        { flag: '      --no-deps', usage: "Don't start linked services" },
      ],
      37,
      env,
      'esta ayuda está recortada: la real lista más opciones. En este escenario funcionan -d, --force-recreate y --no-deps',
    ),
  down: (env) =>
    help(
      'docker compose down [OPTIONS] [SERVICES]',
      'Stop and remove containers, networks',
      [
        {
          flag: '      --remove-orphans',
          usage: 'Remove containers for services not defined in the Compose file',
        },
        { flag: '  -t, --timeout int', usage: 'Specify a shutdown timeout in seconds' },
        {
          flag: '  -v, --volumes',
          usage:
            'Remove named volumes declared in the "volumes" section of the Compose file and anonymous volumes attached to containers',
        },
      ],
      25,
      env,
      'esta ayuda está recortada: la real lista más opciones',
    ),
  restart: (env) =>
    help(
      'docker compose restart [OPTIONS] [SERVICE...]',
      'Restart service containers',
      [
        { flag: '      --no-deps', usage: "Don't restart dependent services" },
        { flag: '  -t, --timeout int', usage: 'Specify a shutdown timeout in seconds' },
      ],
      22,
      env,
    ),
  stop: (env) =>
    help(
      'docker compose stop [OPTIONS] [SERVICE...]',
      'Stop services',
      [{ flag: '  -t, --timeout int', usage: 'Specify a shutdown timeout in seconds' }],
      22,
      env,
    ),
  start: (env) => help('docker compose start [SERVICE...]', 'Start services', [], 0, env),
};

/** Parses a compose subcommand's flags; `--help` prints its help. A number is the exit code. */
function parse(
  name: string,
  spec: CommandSpec,
  args: string[],
  env: CommandEnv,
  out: Out,
): ParsedFlags | number {
  const parsed = parseFlags(args, spec);
  if (!parsed.ok) {
    out.err(parsed.stderr);
    return parsed.exitCode;
  }
  if (flagBool(parsed.flags, 'help')) {
    out.out(HELPS[name]?.(env) ?? '');
    return 0;
  }
  return parsed.flags;
}

// --- Shared ---

function finish(
  tl: Timeline,
  events: ProgressEvent[],
  title: string,
  env: CommandEnv,
  options: ComposeOptions,
  out: Out,
): { frame: string[]; tty: boolean; columns: number } {
  out.world = tl.world;
  out.events.push(...tl.events);
  for (const c of tl.world.containers) {
    if (events.some((e) => e.resource === `Container ${c.name}`))
      out.discovered('container', c.name);
  }
  const sorted = events.map((e, i) => ({ e, i })).sort((a, b) => a.e.at - b.e.at || a.i - b.i);
  const mode = options.progress ?? 'auto';
  const columns = Number(env.shell.env.COLUMNS) || 80;
  if (mode === 'quiet') return { frame: [], tty: false, columns };
  // Compose draws its live view only when stderr is a terminal.
  const tty = mode === 'tty' || (mode === 'auto' && env.tty && env.context.stderrIsTTY);
  const frame = writeProgress(
    out,
    sorted.map((x) => x.e),
    { tty, title, start: tl.start, end: tl.now, columns },
  );
  return { frame, tty, columns };
}

/** Waits for a set of names to be done before running callbacks. */
class Barrier {
  private readonly done = new Set<string>();
  private waiting: { names: string[]; fn: () => void }[] = [];

  mark(name: string): void {
    this.done.add(name);
    const ready = this.waiting.filter((w) => w.names.every((n) => this.done.has(n)));
    this.waiting = this.waiting.filter((w) => !ready.includes(w));
    for (const w of ready) w.fn();
  }

  when(names: string[], fn: () => void): void {
    if (names.every((n) => this.done.has(n))) fn();
    else this.waiting.push({ names, fn });
  }

  has(name: string): boolean {
    return this.done.has(name);
  }
}

const unknownService = (out: Out, name: string): number => {
  out.err(`no such service: ${name}\n`);
  return 1;
};

/**
 * The project's containers whose service the file does not have, in the daemon's list order
 * (newest first, as `docker ps`), one-off containers aside.
 */
function orphansOf(world: DockerWorld, project: ComposeProject): Container[] {
  return world.containers
    .filter(
      (c) =>
        projectOf(c) === project.name &&
        c.config.labels['com.docker.compose.oneoff'] !== 'True' &&
        !project.services.some((s) => s.name === serviceOf(c)),
    )
    .sort((a, b) => b.created - a.created);
}

const orphanWarning = (orphans: Container[]): string =>
  `Found orphan containers (${orphans.map((c) => c.name).join(', ')}) for this project. If you removed or renamed this service in your compose file, you can run this command with the --remove-orphans flag to clean it up.`;

/** The top-level `volumes:` keys of a compose file. */
const fileVolumes = (content: string): string[] =>
  Object.keys(asMap(asMap(parseYaml(content)).volumes));

// --- up ---

const UP_SPEC: CommandSpec = {
  path: 'docker compose up',
  flags: [
    { long: 'detach', short: 'd' },
    { long: 'force-recreate' },
    { long: 'no-deps' },
    { long: 'timeout', short: 't', value: true },
    { long: 'wait' },
    { long: 'wait-timeout', value: true },
    { long: 'remove-orphans' },
  ],
  unsupported: [
    'abort-on-container-exit',
    'abort-on-container-failure',
    'always-recreate-deps',
    'attach',
    'attach-dependencies',
    'build',
    'exit-code-from',
    'menu',
    'no-attach',
    'no-build',
    'no-color',
    'no-log-prefix',
    'no-recreate',
    'no-start',
    'pull',
    'quiet-build',
    'quiet-pull',
    'renew-anon-volumes',
    'scale',
    'timestamps',
    'watch',
    'yes',
    'dry-run',
  ],
};

export function composeUp(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const flags = parse('up', UP_SPEC, args, env, out);
    if (typeof flags === 'number') return flags;
    // `--wait` implies `--detach`.
    if (!flagBool(flags, 'detach') && !flagBool(flags, 'wait') && !env.context.stdoutIsTTY) {
      out.err(
        simulatorMessage(
          'docker compose up sin -d dentro de un pipe todavía no está disponible en este escenario. Usá docker compose up -d',
        ),
      );
      return 2;
    }
    const project = loadProject(env, options, out);
    if (!project) return 1;
    const names = flags.operands;
    for (const name of names) {
      if (!project.services.some((s) => s.name === name)) return unknownService(out, name);
    }
    return up(project, names, flags, env, options, out);
  };
}

/** Target services whose image is not on the server and the registry refuses (not built here). */
function missingImages(
  world: DockerWorld,
  services: ServiceModel[],
): { ref: string; error: string }[] {
  const out: { ref: string; error: string }[] = [];
  for (const s of services) {
    const ref = typeof s.config.image === 'string' ? s.config.image : '';
    if (!ref || s.config.build !== undefined || findImage(world, ref)) continue;
    const found = lookupRegistry(world, ref);
    if (!found.ok && 'error' in found && !out.some((m) => m.ref === ref)) {
      out.push({ ref, error: found.error });
    }
  }
  return out;
}

/**
 * Compose's pull of images that do not exist (C9-15, without a terminal): each image's `Pulling`
 * and `Error` lines, then the daemon's error; about a second; nothing else happens.
 * TODO(reference): the same failure in a terminal (Compose's progress view).
 */
function pullFailure(out: Out, env: CommandEnv, missing: { ref: string; error: string }[]): number {
  const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
  const start = tl.now;
  const daemon = (e: string) => e.replace(/^Error response from daemon: /, '');
  for (const m of missing) out.write('stderr', ` Image ${m.ref} Pulling \n`, start);
  for (const m of missing) {
    out.write('stderr', ` Image ${m.ref} Error ${daemon(m.error)}\n`, start + 980);
  }
  out.write('stderr', `${missing[0]?.error ?? ''}\n`, start + 1000);
  tl.after(1000, () => undefined);
  tl.run();
  out.world = tl.world;
  out.events.push(...tl.events);
  return 1;
}

function up(
  project: ComposeProject,
  names: string[],
  flags: ParsedFlags,
  env: CommandEnv,
  options: ComposeOptions,
  out: Out,
): number {
  const targets = names.length
    ? flagBool(flags, 'no-deps')
      ? new Set(names)
      : withDependencies(project.services, names)
    : new Set(project.services.map((s) => s.name));
  const order = dependencyOrder(project.services).filter((s) => targets.has(s.name));
  const forced = (s: ServiceModel) =>
    flagBool(flags, 'force-recreate') && (names.length === 0 || names.includes(s.name));
  const timeout = Number.parseInt(flagValue(flags, 'timeout') ?? '10', 10) || 10;

  // With `pull_policy` missing (the default), Compose pulls the images it lacks before it touches
  // anything; one that no registry has stops the whole command (C9-15).
  const unpullable = missingImages(out.world, order);
  if (unpullable.length) return pullFailure(out, env, unpullable);

  const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
  const printedBefore = new Map(out.world.containers.map((c) => [c.id, c.logs.length]));
  const events: ProgressEvent[] = [];
  const event = (resource: string, status: string, done: boolean) =>
    events.push({ at: tl.now, resource, status, done });
  const errors: string[] = [];

  // The project's network, if `down` removed it.
  if (!tl.world.networks.some((n) => n.name === `${project.name}_default`)) {
    const created = projectNetwork(tl.world, project.name);
    event(`Network ${created.name}`, 'Creating', false);
    tl.world = { ...tl.world, networks: [...tl.world.networks, created] };
    tl.events.push({ type: 'network.created', name: created.name });
    tl.after(TIMING.network, () => event(`Network ${created.name}`, 'Created', true));
  }
  for (const v of project.volumes) {
    const name = `${project.name}_${v}`;
    if (tl.world.volumes.some((x) => x.name === name)) continue;
    event(`Volume ${name}`, 'Creating', false);
    tl.events.push({ type: 'volume.created', name, anonymous: false });
    tl.world = {
      ...tl.world,
      volumes: [
        ...tl.world.volumes,
        {
          name,
          driver: 'local',
          created: tl.now,
          // act6-04: Compose's four labels (the hash is of the volume's configuration).
          labels: {
            'com.docker.compose.config-hash': hexId(`compose-volume/${project.name}/${v}`),
            'com.docker.compose.project': project.name,
            'com.docker.compose.version': COMPOSE_VERSION,
            'com.docker.compose.volume': v,
          },
        },
      ],
    };
    event(`Volume ${name}`, 'Created', true);
  }

  // Orphans: containers labelled with this project whose service the file does not have, wherever
  // they were created from (act7-01/02). Compose warns about them, or removes them with
  // `--remove-orphans`, before it converges the services.
  const orphans = orphansOf(tl.world, project);
  if (orphans.length && flagBool(flags, 'remove-orphans')) {
    stopInReverseOrder(tl, orphans, events, timeout, (c) => {
      event(`Container ${c.name}`, 'Removing', false);
      tl.after(TIMING.remove, () => {
        tl.remove(c.id);
        event(`Container ${c.name}`, 'Removed', true);
      });
    });
    tl.run();
    tl.events.push({
      type: 'compose.orphans',
      project: project.name,
      containers: orphans.map((c) => c.name),
      action: 'removed',
    });
  } else if (orphans.length) {
    composeWarning(env, out, orphanWarning(orphans), tl.now);
    tl.events.push({
      type: 'compose.orphans',
      project: project.name,
      containers: orphans.map((c) => c.name),
      action: 'warned',
    });
  }
  const phaseStart = tl.now;

  // Phase 1: converge each service's container to the configuration.
  const converged = new Barrier();
  const pending = new Set<string>();
  type Plan = 'running' | 'start' | 'create' | 'recreate';
  const plans = new Map<string, Plan>();
  for (const s of order) {
    const c = serviceContainer(tl.world, project.name, s.name);
    const image = c
      ? tl.world.images.find((i) => i.tags.includes(s.config.image as string))
      : undefined;
    const imageChanged = c !== undefined && image !== undefined && c.imageId !== image.id;
    const plan: Plan = !c
      ? 'create'
      : forced(s) || c.config.labels['com.docker.compose.config-hash'] !== s.hash || imageChanged
        ? 'recreate'
        : c.state.status === 'running'
          ? 'running'
          : 'start';
    plans.set(s.name, plan);
  }
  // Unchanged running services report at once: those without dependencies first, then the
  // rest, each group in the file's order (the order of reference/outputs 36, 40 and 42; Compose
  // checks them in parallel, so the real order varies between runs).
  const reportOrder = [...order].sort(
    (a, b) =>
      Number(a.dependsOn.length > 0) - Number(b.dependsOn.length > 0) ||
      project.services.indexOf(a) - project.services.indexOf(b),
  );
  for (const s of reportOrder) {
    const current = serviceContainer(tl.world, project.name, s.name);
    if (plans.get(s.name) === 'running') event(`Container ${current?.name ?? ''}`, 'Running', true);
  }
  let phaseEnd = tl.now;
  const convergedOne = (s: ServiceModel) => {
    phaseEnd = Math.max(phaseEnd, tl.now);
    pending.delete(s.name);
    converged.mark(s.name);
    if (pending.size === 0) beginStarts();
  };

  const create = (s: ServiceModel, done: (c?: Container) => void, previous?: Container) => {
    const spec = containerSpec(tl.world, project, s);
    if (!spec.ok) {
      errors.push(spec.error);
      done();
      return;
    }
    if (previous) {
      // A recreated container keeps the anonymous volumes of the one it replaces (Compose's
      // default; `-V` would renew them).
      const inherited = previous.config.mounts.filter(
        (m) =>
          m.type === 'volume' &&
          tl.world.volumes.some((v) => v.name === m.name && isAnonymous(v)) &&
          !spec.spec.config.mounts.some((x) => x.destination === m.destination),
      );
      if (inherited.length) {
        spec.spec = {
          ...spec.spec,
          config: { ...spec.spec.config, mounts: [...spec.spec.config.mounts, ...inherited] },
        };
      }
    }
    const taken = tl.world.containers.find((c) => c.name === s.containerName);
    if (taken) {
      errors.push(
        `Error response from daemon: Conflict. The container name "/${s.containerName}" is already in use by container "${taken.id}". You have to remove (or rename) that container to be able to reuse that name.\n`,
      );
      done();
      return;
    }
    const container = newContainer(spec.spec, tl.now);
    tl.add(container);
    done(container);
  };

  const converge = (s: ServiceModel) => {
    const old = serviceContainer(tl.world, project.name, s.name);
    // A recreation reports under the old container's name: a container adopted from another
    // folder keeps its name until the new one replaces it (act7-01).
    const resource = `Container ${old?.name ?? s.containerName}`;
    if (plans.get(s.name) === 'create' || !old) {
      event(resource, 'Creating', false);
      tl.after(TIMING.create, () =>
        create(s, (c) => {
          if (c) event(resource, 'Created', true);
          convergedOne(s);
        }),
      );
      return;
    }
    event(resource, 'Recreate', false);
    tl.stop(
      old.id,
      () =>
        tl.after(TIMING.recreateCreate, () => {
          tl.remove(old.id);
          create(
            s,
            (c) => {
              if (!c) {
                convergedOne(s);
                return;
              }
              tl.events.push({
                type: 'container.recreated',
                oldId: old.id,
                newId: c.id,
                name: c.name,
                project: project.name,
                service: s.name,
              });
              tl.after(TIMING.recreateDone, () => {
                event(resource, 'Recreated', true);
                convergedOne(s);
              });
            },
            old,
          );
        }),
      timeout,
    );
  };

  // Phase 2: start what is not running, dependencies first.
  let startsBegun = false;
  const started = new Barrier();
  function beginStarts() {
    if (startsBegun) return;
    startsBegun = true;
    const begin = phaseEnd === phaseStart ? phaseStart : phaseEnd + TIMING.startPhase;
    tl.at(begin, () => {
      for (const s of order) {
        const c = serviceContainer(tl.world, project.name, s.name);
        if (!c || c.state.status === 'running') {
          started.mark(s.name);
          continue;
        }
        const deps = s.dependsOn.filter((d) => targets.has(d));
        started.when(deps, () => {
          const resource = `Container ${c.name}`;
          event(resource, 'Starting', false);
          tl.startContainer(c.id, (error) => {
            if (error) errors.push(`Error response from daemon: ${error}\n`);
            else event(resource, 'Started', true);
            started.mark(s.name);
          });
        });
      }
    });
  }

  for (const s of order) {
    const plan = plans.get(s.name);
    if (plan === 'create' || plan === 'recreate') pending.add(s.name);
  }
  for (const s of order) {
    if (!pending.has(s.name)) converged.mark(s.name);
  }
  if (pending.size === 0) beginStarts();
  else {
    for (const s of order) {
      if (!pending.has(s.name)) continue;
      // A service is recreated after the services it depends on.
      converged.when(
        s.dependsOn.filter((d) => targets.has(d)),
        () => tl.at(tl.now, () => converge(s)),
      );
    }
  }
  tl.run();
  const drawn = finish(tl, events, 'up', env, options, out);
  if (errors.length) {
    out.write('stderr', errors.join(''), tl.now);
    return 1;
  }
  if (flagBool(flags, 'wait')) {
    const seconds = Number.parseInt(flagValue(flags, 'wait-timeout') ?? '', 10);
    const names = order
      .map((s) => serviceContainer(tl.world, project.name, s.name)?.name)
      .filter((n): n is string => n !== undefined);
    const begun = beginWait(
      names,
      [...events].sort((a, b) => a.at - b.at),
      {
        at: tl.now,
        ...(Number.isFinite(seconds) && seconds > 0 ? { timeout: seconds * 1000 } : {}),
        tty: drawn.tty,
        columns: drawn.columns,
        frame: drawn.frame,
      },
    );
    for (const chunk of begun.output) out.write(chunk.stream, chunk.text, chunk.at);
    const first = stepWait(out.world, begun.state);
    for (const chunk of first.output) out.write(chunk.stream, chunk.text, chunk.at);
    if (first.state.exitCode !== undefined) return first.state.exitCode;
    out.stream = { sources: [], timestamps: false, wait: first.state };
    return 0;
  }
  if (!flagBool(flags, 'detach')) attach(tl, project, targets, printedBefore, env, options, out);
  return 0;
}

/**
 * `up` without `-d`: Compose stays attached to the services' output, each line after the
 * container's name (as `compose logs`), until Ctrl+C (`stopAttached`).
 * TODO(reference): capture an attached `docker compose up` on Compose v5.
 */
function attach(
  tl: Timeline,
  project: ComposeProject,
  targets: Set<string>,
  printedBefore: Map<string, number>,
  env: CommandEnv,
  options: ComposeOptions,
  out: Out,
): void {
  const members = tl.world.containers
    .filter((c) => projectOf(c) === project.name && targets.has(serviceOf(c)))
    .filter((c) => c.state.status === 'running' || c.state.status === 'restarting')
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  if (members.length === 0) return;
  out.write('stdout', `Attaching to ${members.map((c) => c.name).join(', ')}\n`, tl.now);
  const width = Math.max(...members.map((c) => c.name.length));
  const prefix = (c: Container) => `${c.name.padEnd(width + 1)} | `;
  for (const c of members) {
    for (const line of writtenBy(c, tl.now).slice(printedBefore.get(c.id) ?? 0)) {
      out.write(line.stream, `${prefix(c)}${line.text}\n`, tl.now);
    }
  }
  const mode = options.progress ?? 'auto';
  out.stream = {
    sources: members.map((c) => ({
      containerId: c.id,
      printed: writtenBy(c, tl.now).length,
      prefix: prefix(c),
    })),
    timestamps: false,
    compose: {
      project: project.name,
      tty: mode === 'tty' || (mode === 'auto' && env.tty && env.context.stderrIsTTY),
      columns: Number(env.shell.env.COLUMNS) || 80,
    },
  };
}

/**
 * Ctrl+C on an attached `docker compose up`: Compose stops the project's containers, dependents
 * first, and prints its progress. TODO(reference): the exact lines, not captured.
 */
export function stopAttached(
  world: DockerWorld,
  behaviors: Behaviors,
  compose: { project: string; tty: boolean; columns: number },
): { world: DockerWorld; output: OutputChunk[]; events: SimEvent[] } {
  const out = new Out(world);
  out.write('stdout', 'Gracefully stopping... (press Ctrl+C again to force)\n', world.now);
  const tl = new Timeline(world, behaviors);
  const events: ProgressEvent[] = [];
  const containers = world.containers
    .filter((c) => projectOf(c) === compose.project)
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  stopInReverseOrder(tl, containers, events, 10, () => undefined);
  tl.run();
  const sorted = events.map((e, i) => ({ e, i })).sort((a, b) => a.e.at - b.e.at || a.i - b.i);
  writeProgress(
    out,
    sorted.map((x) => x.e),
    { tty: compose.tty, title: 'stop', start: tl.start, end: tl.now, columns: compose.columns },
  );
  return { world: tl.world, output: out.chunks, events: tl.events };
}

// --- restart, stop, start, down: they work from the containers' labels ---

interface Members {
  project: string;
  containers: Container[];
  /** The services the file declares; undefined with `-p` and no file. */
  declared?: string[];
  /** The volumes the file declares (its top-level `volumes:` keys). */
  volumes?: string[];
}

/**
 * The project's containers (by label), for the selected services. Like Compose, `-p` alone is
 * enough: then every container of the project counts (reference act2-14). With a file, only
 * the containers of the services it declares: the project's other containers are orphans, which
 * these commands leave alone unless `orphans` (`down --remove-orphans`).
 */
function members(
  env: CommandEnv,
  options: ComposeOptions,
  names: string[],
  out: Out,
  orphans = false,
): Members | number {
  const resolved = resolveCompose(env, options, out);
  if (!resolved) return 1;
  const declared = resolved.file ? serviceNames(resolved.file.content) : undefined;
  const all = out.world.containers.filter((c) => projectOf(c) === resolved.project);
  for (const name of names) {
    if (!all.some((c) => serviceOf(c) === name)) return unknownService(out, name);
  }
  const containers = all
    .filter((c) => names.length === 0 || names.includes(serviceOf(c)))
    .filter((c) => orphans || declared === undefined || declared.includes(serviceOf(c)))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  return {
    project: resolved.project,
    containers,
    ...(declared ? { declared } : {}),
    ...(resolved.file ? { volumes: fileVolumes(resolved.file.content) } : {}),
  };
}

/** Services a container depends on, from its label (`db:service_started:false,redis:…`). */
const dependsOnLabel = (c: Container): string[] =>
  (c.config.labels['com.docker.compose.depends_on'] ?? '')
    .split(',')
    .filter(Boolean)
    .map((d) => d.split(':')[0] ?? '');

const RESTART_SPEC: CommandSpec = {
  path: 'docker compose restart',
  flags: [{ long: 'timeout', short: 't', value: true }, { long: 'no-deps' }],
  unsupported: ['dry-run'],
};

/**
 * Restarts each container in place (same container, same configuration), all at once
 * (reference act2-07): `Restarting`, then `Started` as each one is back. A job that had ended
 * (`migrations`) runs again. It applies nothing from the file: it only reads which containers
 * are the project's.
 */
export function composeRestart(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const flags = parse('restart', RESTART_SPEC, args, env, out);
    if (typeof flags === 'number') return flags;
    const found = members(env, options, flags.operands, out);
    if (typeof found === 'number') return found;
    const timeout = Number.parseInt(flagValue(flags, 'timeout') ?? '10', 10) || 10;
    const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
    const events: ProgressEvent[] = [];
    for (const c of found.containers) {
      events.push({
        at: tl.now,
        resource: `Container ${c.name}`,
        status: 'Restarting',
        done: false,
      });
    }
    for (const c of found.containers) {
      tl.stop(
        c.id,
        () =>
          tl.startContainer(c.id, (error) => {
            if (error) return;
            tl.events.push({ type: 'container.restarted', id: c.id, name: c.name, policy: false });
            events.push({
              at: tl.now,
              resource: `Container ${c.name}`,
              status: 'Started',
              done: true,
            });
          }),
        timeout,
      );
    }
    tl.run();
    finish(tl, events, 'restart', env, options, out);
    return 0;
  };
}

const STOP_SPEC: CommandSpec = {
  path: 'docker compose stop',
  flags: [{ long: 'timeout', short: 't', value: true }],
  unsupported: ['dry-run'],
};

/** Stops dependents before what they depend on: `Stopping`, `Stopped`. */
export function composeStop(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const flags = parse('stop', STOP_SPEC, args, env, out);
    if (typeof flags === 'number') return flags;
    const found = members(env, options, flags.operands, out);
    if (typeof found === 'number') return found;
    const timeout = Number.parseInt(flagValue(flags, 'timeout') ?? '10', 10) || 10;
    const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
    const events: ProgressEvent[] = [];
    stopInReverseOrder(tl, found.containers, events, timeout, () => undefined);
    tl.run();
    finish(tl, events, 'stop', env, options, out);
    return 0;
  };
}

/** Stops the running containers, each after the ones that depend on it. */
function stopInReverseOrder(
  tl: Timeline,
  containers: Container[],
  events: ProgressEvent[],
  timeout: number,
  each: (c: Container) => void,
): void {
  const stopped = new Barrier();
  for (const c of containers) {
    const dependents = containers
      .filter((d) => dependsOnLabel(d).includes(serviceOf(c)))
      .map((d) => d.id);
    stopped.when(dependents, () =>
      tl.at(tl.now, () => {
        const live = tl.find(c.id);
        if (!live || (live.state.status !== 'running' && live.state.status !== 'restarting')) {
          each(c);
          stopped.mark(c.id);
          return;
        }
        events.push({
          at: tl.now,
          resource: `Container ${c.name}`,
          status: 'Stopping',
          done: false,
        });
        tl.stop(
          c.id,
          () => {
            events.push({
              at: tl.now,
              resource: `Container ${c.name}`,
              status: 'Stopped',
              done: true,
            });
            each(c);
            stopped.mark(c.id);
          },
          timeout,
        );
      }),
    );
  }
}

const START_SPEC: CommandSpec = {
  path: 'docker compose start',
  flags: [],
  unsupported: ['dry-run', 'wait', 'wait-timeout'],
};

/** Starts the project's containers that are not running, dependencies first. */
export function composeStart(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const flags = parse('start', START_SPEC, args, env, out);
    if (typeof flags === 'number') return flags;
    const found = members(env, options, flags.operands, out);
    if (typeof found === 'number') return found;
    const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
    const events: ProgressEvent[] = [];
    const errors: string[] = [];
    const started = new Barrier();
    const services = new Set(found.containers.map(serviceOf));
    for (const c of found.containers) {
      if (c.state.status === 'running') started.mark(serviceOf(c));
    }
    for (const c of found.containers) {
      if (c.state.status === 'running') continue;
      started.when(
        dependsOnLabel(c).filter((d) => services.has(d)),
        () =>
          tl.at(tl.now, () => {
            events.push({
              at: tl.now,
              resource: `Container ${c.name}`,
              status: 'Starting',
              done: false,
            });
            tl.startContainer(c.id, (error) => {
              if (error) errors.push(`Error response from daemon: ${error}\n`);
              else
                events.push({
                  at: tl.now,
                  resource: `Container ${c.name}`,
                  status: 'Started',
                  done: true,
                });
              started.mark(serviceOf(c));
            });
          }),
      );
    }
    tl.run();
    finish(tl, events, 'start', env, options, out);
    if (errors.length) {
      out.write('stderr', errors.join(''), tl.now);
      return 1;
    }
    return 0;
  };
}

const DOWN_SPEC: CommandSpec = {
  path: 'docker compose down',
  flags: [
    { long: 'timeout', short: 't', value: true },
    { long: 'volumes', short: 'v' },
    { long: 'remove-orphans' },
  ],
  unsupported: ['rmi', 'dry-run'],
};

/**
 * Stops and removes the containers of the file's services (dependents first; the project's other
 * containers only with `--remove-orphans`), then its default network and, with `-v`, its
 * volumes. A network that other containers still use stays: Compose v5 reports it as a warning
 * (`Resource is still in use`) and the command still exits 0 (act7-01). With nothing to remove
 * it prints nothing (act7-20/21).
 */
export function composeDown(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const flags = parse('down', DOWN_SPEC, args, env, out);
    if (typeof flags === 'number') return flags;
    const found = members(env, options, flags.operands, out, flagBool(flags, 'remove-orphans'));
    if (typeof found === 'number') return found;
    const timeout = Number.parseInt(flagValue(flags, 'timeout') ?? '10', 10) || 10;
    const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
    const events: ProgressEvent[] = [];
    // `-v`: the project's named volumes, and each container's anonymous ones (removed with the
    // container, without a line of their own: act6-28/29).
    const removeVolumes = flagBool(flags, 'volumes');
    let left = found.containers.length;
    const removeNetwork = () => {
      const name = `${found.project}_default`;
      const world: DockerWorld = tl.world;
      const network = world.networks.find((n) => n.name === name);
      if (removeVolumes && flags.operands.length === 0) {
        // act6-28: the volumes' lines come before the network's, removed in parallel.
        for (const v of world.volumes.filter(
          (x) =>
            x.labels['com.docker.compose.project'] === found.project &&
            (found.volumes === undefined ||
              found.volumes.includes(x.labels['com.docker.compose.volume'] ?? '')),
        )) {
          events.push({
            at: tl.now,
            resource: `Volume ${v.name}`,
            status: 'Removing',
            done: false,
          });
          tl.after(TIMING.remove, () => {
            const dropped = dropVolumes(tl.world, [v.name]);
            tl.world = dropped.world;
            tl.events.push(...dropped.events);
            events.push({
              at: tl.now,
              resource: `Volume ${v.name}`,
              status: 'Removed',
              done: true,
            });
          });
        }
      }
      if (flags.operands.length === 0 && network) {
        events.push({ at: tl.now, resource: `Network ${name}`, status: 'Removing', done: false });
        tl.after(TIMING.network, () => {
          // Compose v5 looks at the network's endpoints first: containers of other files (or
          // orphans left running) keep it, and that is a warning, not an error.
          if (activeEndpointsError(tl.world, network)) {
            events.push({
              at: tl.now,
              resource: `Network ${name}`,
              status: 'Resource is still in use',
              done: true,
              warning: true,
            });
            return;
          }
          tl.world = { ...tl.world, networks: tl.world.networks.filter((n) => n.name !== name) };
          tl.events.push({ type: 'network.removed', name });
          events.push({ at: tl.now, resource: `Network ${name}`, status: 'Removed', done: true });
        });
      }
    };
    stopInReverseOrder(tl, found.containers, events, timeout, (c) => {
      events.push({ at: tl.now, resource: `Container ${c.name}`, status: 'Removing', done: false });
      tl.after(TIMING.remove, () => {
        tl.remove(c.id, removeVolumes);
        events.push({ at: tl.now, resource: `Container ${c.name}`, status: 'Removed', done: true });
        left -= 1;
        if (left === 0) removeNetwork();
      });
    });
    if (left === 0) removeNetwork();
    tl.run();
    finish(tl, events, 'down', env, options, out);
    return 0;
  };
}
