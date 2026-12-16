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
import { projectVars } from './compose';
import { beginWait, stepWait } from './compose-wait';
import { resolveCompose } from './commands';
import {
  COMPOSE_VERSION,
  composeServices,
  containerSpec,
  dependencyOrder,
  loadProject,
  projectNetwork,
  projectOf,
  serviceContainer,
  serviceOf,
  withDependencies,
  type ComposeProject,
  type ProjectNetwork,
  type ServiceModel,
} from './compose-project';
import { connectStopped, disconnectStopped, newContainer, removeNetwork } from './daemon';
import { lookupRegistry } from './pull';
import { findImage } from './world';
import { hexId } from './format';
import { dropVolumes, isAnonymous } from './volumes';
import type { OutputChunk } from '../shell';
import { Out, type CommandEnv, type DockerCommand } from './output';
import { writePlain, writeProgress, type ProgressEvent } from './progress';
import { composeWarning } from './logrus';
import { activeEndpointsError, allNetworks } from './network-model';
import {
  hasNetworkMismatch,
  planNetworks,
  resolveNetworks,
  type NetworkPlan,
} from './compose-networks';
import { Timeline } from './timeline';
import { asMap, parseYaml, serviceNames } from './yaml';
import type { Behaviors, Container, DockerWorld, Network, SimEvent } from './types';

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
        {
          flag: '      --no-recreate',
          usage:
            "If containers already exist, don't recreate them. Incompatible with --force-recreate.",
        },
      ],
      37,
      env,
      'esta ayuda está recortada: la real lista más opciones. En este escenario funcionan -d, --force-recreate, --no-deps y --no-recreate',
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

/** A warning Compose logs while its plan runs, at the time it logs it. */
interface CommandLog {
  at: number;
  message: string;
}

function finish(
  tl: Timeline,
  events: ProgressEvent[],
  title: string,
  env: CommandEnv,
  options: ComposeOptions,
  out: Out,
  logs: CommandLog[] = [],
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
  const log = (l: CommandLog) => composeWarning(env, out, l.message, l.at);
  // Compose draws its live view only when stderr is a terminal.
  const tty = mode === 'tty' || (mode === 'auto' && env.tty && env.context.stderrIsTTY);
  if (mode === 'quiet' || (!tty && logs.length)) {
    // Plain lines and logrus's share stderr in the order they happen; a warning goes before the
    // event its operation then reports at the same instant.
    const lines = [
      ...logs.map((l, i) => ({ at: l.at, rank: 0, i, run: () => log(l) })),
      ...(mode === 'quiet'
        ? []
        : sorted.map((x, i) => ({
            at: x.e.at,
            rank: 1,
            i,
            run: () => writePlain(out, [x.e]),
          }))),
    ].sort((a, b) => a.at - b.at || a.rank - b.rank || a.i - b.i);
    for (const line of lines) line.run();
    return { frame: [], tty: false, columns };
  }
  const frame = writeProgress(
    out,
    sorted.map((x) => x.e),
    { tty, title, start: tl.start, end: tl.now, columns },
  );
  // TODO(reference): C7-17, where a warning logged while the live view draws lands (here, after
  // its last frame).
  for (const l of logs) log({ ...l, at: tl.now });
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

// --- networks ---

/**
 * The aliases Compose gives a service's container on its network (`getAliases`): the container's
 * name and the service's.
 */
function aliasesOf(project: ComposeProject, c: Container): string[] {
  const service = project.services.find((s) => s.name === serviceOf(c));
  return service ? [service.containerName, service.name] : [c.name];
}

/** Compose creates a network of the file (` Network <name> Creating`, ` Created`). */
function createNetwork(
  tl: Timeline,
  project: ComposeProject,
  network: ProjectNetwork,
  event: (resource: string, status: string, done: boolean) => void,
): Network {
  const created = projectNetwork(tl.world, project.name, network);
  event(`Network ${created.name}`, 'Creating', false);
  tl.world = { ...tl.world, networks: [...tl.world.networks, created] };
  tl.events.push({ type: 'network.created', name: created.name });
  // The daemon's call takes milliseconds: `Created` comes at once.
  // TODO(reference): C7-17, the network lines' timing in a terminal.
  event(`Network ${created.name}`, 'Created', true);
  return created;
}

/**
 * Runs the networks' part of the plan (Compose v5.8.2, `planCreateNetwork` and
 * `planRecreateNetworks`): the missing networks are created; for a diverged one, each container
 * that uses it is stopped (` Container <name> Stopping`, ` Stopped`, an exited one too: the
 * daemon's stop of a stopped container succeeds), disconnected from it and connected to the new
 * one with the aliases it got at creation (no output for either; Compose 5.8.2, the fix of
 * docker/compose#14584: 5.8.1 reconnected it with none). On a rename the new network is created at once and the old one's
 * removal is best-effort, once every container left it: still in use (a container outside the plan
 * on it), Compose logs a warning and goes on, and its row still ends `Removed` (the operation did
 * not fail). On the same name, the old network is removed first. The containers keep their IDs;
 * the start phase starts them again. TODO(reference): C7-17, the interleaving and the failed
 * removal's row, never captured (here: the stops, the new network, the old one's removal).
 */
function runNetworkPlan(
  tl: Timeline,
  project: ComposeProject,
  plan: NetworkPlan,
  event: (resource: string, status: string, done: boolean) => void,
  logs: CommandLog[],
  timeout: number,
): void {
  for (const n of plan.creates) createNetwork(tl, project, n, event);
  for (const r of plan.recreates) {
    for (const c of r.containers) event(`Container ${c.name}`, 'Stopping', false);
  }
  for (const r of plan.recreates) {
    let target: Network | undefined = r.rename
      ? createNetwork(tl, project, r.to, event)
      : undefined;
    const removeOld = () => {
      const resource = `Network ${r.from.name}`;
      event(resource, 'Removing', false);
      tl.after(TIMING.network, () => {
        const old = tl.world.networks.find((n) => n.id === r.from.id);
        if (old && activeEndpointsError(tl.world, old)) {
          logs.push({
            at: tl.now,
            message: `network ${old.name} is still in use and was left in place; remove it manually once no container is attached`,
          });
        } else if (old) {
          tl.apply(removeNetwork(tl.world, old));
        }
        event(resource, 'Removed', true);
        if (!target) {
          target = createNetwork(tl, project, r.to, event);
          for (const c of r.containers) {
            tl.world = connectStopped(tl.world, c.id, target, aliasesOf(project, c));
          }
        }
      });
    };
    let left = r.containers.length;
    for (const c of r.containers) {
      tl.stop(
        c.id,
        () => {
          event(`Container ${c.name}`, 'Stopped', true);
          // `planNetworks` checked that every one is on the old network.
          const disconnected = disconnectStopped(tl.world, c.id, r.from);
          if (disconnected.ok) tl.world = disconnected.world;
          if (target) tl.world = connectStopped(tl.world, c.id, target, aliasesOf(project, c));
          left -= 1;
          if (left === 0) removeOld();
        },
        timeout,
      );
    }
    if (r.containers.length === 0) removeOld();
  }
}

// --- up ---

const UP_SPEC: CommandSpec = {
  path: 'docker compose up',
  flags: [
    { long: 'detach', short: 'd' },
    { long: 'force-recreate' },
    { long: 'no-recreate' },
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
    if (flagBool(flags, 'force-recreate') && flagBool(flags, 'no-recreate')) {
      out.err('--force-recreate and --no-recreate are incompatible\n');
      return 1;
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
  // `--no-recreate` holds for the named services and their dependencies alike.
  const noRecreate = flagBool(flags, 'no-recreate');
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

  // What Compose decides before it touches anything (Compose v5.8.2, `preparePlan` and
  // `reconcile`): the networks it finds for the file, its warnings, and each service's plan.
  const used = project.networks.filter((x) => order.some((s) => s.network === x.key));
  const resolution = resolveNetworks(tl.world, project, used);
  if (!resolution.ok) {
    out.write('stderr', resolution.error, tl.now);
    return 1;
  }
  const networkPlan = planNetworks(tl.world, project, used, resolution, order);
  if (!networkPlan.ok) {
    out.err(networkPlan.error);
    return 1;
  }
  for (const w of resolution.unmanaged) composeWarning(env, out, w, tl.now);
  // Orphans: containers labelled with this project whose service the file does not have, wherever
  // they were created from (act7-01/02). Compose warns about them, or removes them with
  // `--remove-orphans`, before it converges the services.
  const orphans = orphansOf(tl.world, project);
  const removeOrphans = orphans.length > 0 && flagBool(flags, 'remove-orphans');
  if (orphans.length && !removeOrphans) {
    composeWarning(env, out, orphanWarning(orphans), tl.now);
    tl.events.push({
      type: 'compose.orphans',
      project: project.name,
      containers: orphans.map((c) => c.name),
      action: 'warned',
    });
  }
  for (const w of [...resolution.leftovers, ...networkPlan.warnings]) {
    composeWarning(env, out, w, tl.now);
  }

  // Each service's plan (Compose v5.8.2's `mustRecreate`): never with `--no-recreate`; always when
  // forced, or when the configuration hash or the image changed, or when the container, whatever
  // its state, is not on the network selected for its key (the network's name is not in the
  // hash). A recreated network does not count: its containers are moved, not recreated.
  const moved = new Set(networkPlan.recreates.flatMap((r) => r.containers.map((c) => c.id)));
  type Plan = 'running' | 'start' | 'create' | 'recreate';
  const plans = new Map<string, Plan>();
  for (const s of order) {
    const c = serviceContainer(tl.world, project.name, s.name);
    const image = c
      ? tl.world.images.find((i) => i.tags.includes(s.config.image as string))
      : undefined;
    const imageChanged = c !== undefined && image !== undefined && c.imageId !== image.id;
    // A running container the network's recreation stops is started again: not `Running`.
    const running = c?.state.status === 'running' && !moved.has(c.id);
    const plan: Plan = !c
      ? 'create'
      : noRecreate
        ? running
          ? 'running'
          : 'start'
        : forced(s) ||
            c.config.labels['com.docker.compose.config-hash'] !== s.hash ||
            imageChanged ||
            hasNetworkMismatch(tl.world, project, resolution, s, c)
          ? 'recreate'
          : running
            ? 'running'
            : 'start';
    plans.set(s.name, plan);
  }
  // Unchanged running services report before the plan runs (`emitRunningEvents`): those without
  // dependencies first, then the rest, each group in the file's order (the order of
  // reference/outputs 36, 40 and 42; Compose checks them in parallel, so the real order varies
  // between runs).
  const reportOrder = [...order].sort(
    (a, b) =>
      Number(a.dependsOn.length > 0) - Number(b.dependsOn.length > 0) ||
      project.services.indexOf(a) - project.services.indexOf(b),
  );
  for (const s of reportOrder) {
    const current = serviceContainer(tl.world, project.name, s.name);
    if (plans.get(s.name) === 'running') event(`Container ${current?.name ?? ''}`, 'Running', true);
  }

  // The plan runs. Networks first: the missing ones and those recreated.
  const logs: CommandLog[] = [];
  const networkWork = networkPlan.recreates.length > 0;
  runNetworkPlan(tl, project, networkPlan, event, logs, timeout);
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
  tl.run();

  if (removeOrphans) {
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
  }
  const phaseStart = tl.now;

  // Phase 1: converge each service's container to the configuration.
  const converged = new Barrier();
  const pending = new Set<string>();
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
    // The daemon refuses a container on a network it does not have (a file whose network was
    // renamed while the old one, without a config hash, was kept). TODO(reference): capture it.
    const wanted = spec.spec.config.networks[0]?.name;
    if (wanted !== undefined && !allNetworks(tl.world).some((n) => n.name === wanted)) {
      errors.push(`Error response from daemon: network ${wanted} not found\n`);
      done();
      return;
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
    const begin =
      phaseEnd === phaseStart && !networkWork ? phaseStart : phaseEnd + TIMING.startPhase;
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
  const drawn = finish(tl, events, 'up', env, options, out, logs);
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
  /** The networks the file's services use; undefined with `-p` and no file. */
  networks?: ProjectNetwork[];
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
  let networks: ProjectNetwork[] | undefined;
  if (resolved.file) {
    const model = composeServices(
      resolved.project,
      resolved.file.content,
      projectVars(env, resolved.dir, options.envFiles),
      resolved.dir,
    );
    if (model.networkError !== undefined) {
      out.err(model.networkError);
      return 1;
    }
    networks = model.networks;
  }
  return {
    project: resolved.project,
    containers,
    ...(declared ? { declared } : {}),
    ...(resolved.file ? { volumes: fileVolumes(resolved.file.content) } : {}),
    ...(networks ? { networks } : {}),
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
    const removeNetworks = () => {
      const world: DockerWorld = tl.world;
      // The file's networks (its external ones are not the project's to remove); with `-p` and no
      // file, every network labelled with the project. Each only if it carries this project's
      // and this key's labels (Compose v5.0.0, `removeNetwork`): a network another project
      // created, even one the file joined by its name, is left alone.
      const wanted: { key: string; name: string }[] =
        found.networks?.filter((n) => !n.external) ??
        world.networks
          .filter((n) => n.labels['com.docker.compose.project'] === found.project)
          .map((n) => ({ key: n.labels['com.docker.compose.network'] ?? '', name: n.name }));
      const networks = wanted.flatMap((w) =>
        world.networks.filter(
          (n) =>
            n.name === w.name &&
            n.labels['com.docker.compose.project'] === found.project &&
            n.labels['com.docker.compose.network'] === w.key,
        ),
      );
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
      if (flags.operands.length > 0) return;
      for (const network of networks) {
        const resource = `Network ${network.name}`;
        events.push({ at: tl.now, resource, status: 'Removing', done: false });
        tl.after(TIMING.network, () => {
          // Compose v5 looks at the network's endpoints first: containers of other files (or
          // orphans left running) keep it, and that is a warning, not an error.
          if (activeEndpointsError(tl.world, network)) {
            events.push({
              at: tl.now,
              resource,
              status: 'Resource is still in use',
              done: true,
              warning: true,
            });
            return;
          }
          tl.apply(removeNetwork(tl.world, network));
          events.push({ at: tl.now, resource, status: 'Removed', done: true });
        });
      }
    };
    stopInReverseOrder(tl, found.containers, events, timeout, (c) => {
      events.push({ at: tl.now, resource: `Container ${c.name}`, status: 'Removing', done: false });
      tl.after(TIMING.remove, () => {
        tl.remove(c.id, removeVolumes);
        events.push({ at: tl.now, resource: `Container ${c.name}`, status: 'Removed', done: true });
        left -= 1;
        if (left === 0) removeNetworks();
      });
    });
    if (left === 0) removeNetworks();
    tl.run();
    finish(tl, events, 'down', env, options, out);
    return 0;
  };
}
