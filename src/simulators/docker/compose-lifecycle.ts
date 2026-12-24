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
import { logConfigError, unmodeledLogConfig, writtenBy } from './logs';
import { simulatorMessage } from '../shell';
import { help } from './help';
import { flagBool, flagValue, parseFlags, type CommandSpec, type ParsedFlags } from './args';
import type { ComposeOptions } from './commands';
import { projectVars } from './compose-vars';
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
  type ContainerSpec,
  type ProjectNetwork,
  type ServiceModel,
} from './compose-project';
import {
  connectStopped,
  disconnectStopped,
  newContainer,
  removeNetwork,
  startContainer,
  stopPlan,
} from './daemon';
import { lookupRegistry } from './pull';
import { MIN_MEMORY, MIN_MEMORY_ERROR } from './run';
import { findImage } from './world';
import { hexId, shortId } from './format';
import { dropVolumes, isAnonymous } from './volumes';
import type { OutputChunk } from '../shell';
import { Out, type CommandEnv, type DockerCommand } from './output';
import { writePlain, writeProgress, type ProgressEvent } from './progress';
import { composeWarning } from './logrus';
import { activeEndpointsError, allNetworks, endpointsOf } from './network-model';
import {
  hasNetworkMismatch,
  planNetworks,
  resolveNetworks,
  type NetworkRecreation,
} from './compose-networks';
import {
  byList,
  renamePlanOrder,
  RESTART_ORDER,
  START_FAILURE_ORDERS,
  type PlanStep,
  type StartFailureOrder,
} from './compose-races';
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

/** Compose's progress event, at the timeline's present. */
type Emit = (resource: string, status: string, done: boolean, error?: boolean) => void;

/** Compose creates a network of the file (` Network <name> Creating`, ` Created`). */
function createNetwork(
  tl: Timeline,
  project: ComposeProject,
  network: ProjectNetwork,
  event: Emit,
): Network {
  const created = projectNetwork(tl.world, project.name, network);
  event(`Network ${created.name}`, 'Creating', false);
  tl.world = { ...tl.world, networks: [...tl.world.networks, created] };
  tl.events.push({ type: 'network.created', name: created.name });
  // The daemon's call takes milliseconds: `Created` comes at once.
  event(`Network ${created.name}`, 'Created', true);
  return created;
}

/**
 * Compose 5.8.1 moves a stopped container from the old network to the new one: disconnect, then
 * connect with no endpoint settings, so without aliases and without DNS names
 * (docker/compose#14584), its `NetworkMode` still the old network (act7-net-05, -25, -73).
 */
function moveStopped(tl: Timeline, id: string, from: Network, to: Network): void {
  const disconnected = disconnectStopped(tl.world, id, from);
  if (!disconnected.ok) return;
  tl.world = connectStopped(disconnected.world, id, to, { aliases: [], dnsNames: [] });
}

/**
 * A network recreated under the same name (its config hash diverged without a rename; only a
 * snapshot's label can make it so): its containers are stopped, the old network removed, the new
 * one created and the containers reconnected as on a rename (`moveStopped`).
 * TODO(reference): never captured; `planNetworks` refuses it when something else holds it.
 */
function recreateSameName(
  tl: Timeline,
  project: ComposeProject,
  r: NetworkRecreation,
  event: Emit,
  timeout: number,
): void {
  for (const c of r.containers) event(`Container ${c.name}`, 'Stopping', false);
  let left = r.containers.length;
  const removeOld = () => {
    const resource = `Network ${r.from.name}`;
    event(resource, 'Removing', false);
    tl.after(TIMING.network, () => {
      tl.apply(removeNetwork(tl.world, r.from));
      event(resource, 'Removed', true);
      const target = createNetwork(tl, project, r.to, event);
      for (const c of r.containers) {
        tl.world = connectStopped(tl.world, c.id, target, { aliases: [], dnsNames: [] });
      }
    });
  };
  for (const c of r.containers) {
    tl.stop(
      c.id,
      () => {
        event(`Container ${c.name}`, 'Stopped', true);
        const disconnected = disconnectStopped(tl.world, c.id, r.from);
        if (disconnected.ok) tl.world = disconnected.world;
        left -= 1;
        if (left === 0) removeOld();
      },
      timeout,
    );
  }
  if (r.containers.length === 0) removeOld();
}

/** The outcome of a rename plan, known once the timeline ran it. */
interface RenameOutcome {
  failed: boolean;
  /** Services whose container the plan recreated (each now `Created`, or left half-done). */
  recreated: string[];
}

/**
 * Compose 5.8.1's rename plan (`planRecreateNetworks`, as it behaves on Engine 29.10; D223,
 * act7-net-*): every existing container of the plan that uses the old network is stopped (an
 * exited one too), the new network is created, each stopped container is moved onto it
 * (`moveStopped`), those to recreate are recreated on it (Compose's recreation: the new container
 * under the temporary name `<12-hex of the old>_<name>` first, then the old one removed and the new
 * one renamed), and the old network is removed. A running container still attached (one outside
 * the plan) makes that removal fail: Compose prints the daemon's error on the network's line and
 * stops there, with whatever was done, half-done recreations included (state D). There is no
 * best-effort branch: on Engine 29.10 the daemon's `has active endpoints` is not a conflict.
 * The lines come in the order of the capture `renamePlanOrder` picks (races fixed, D223).
 */
function runRenamePlan(
  tl: Timeline,
  project: ComposeProject,
  r: NetworkRecreation,
  recreate: Set<string>,
  options: { force: boolean; wait: boolean; timeout: number },
  event: Emit,
  errors: string[],
): RenameOutcome {
  const outcome: RenameOutcome = { failed: false, recreated: [] };
  const byService = new Map(r.containers.map((c) => [serviceOf(c), c]));
  const services = [...byService.keys()];
  const planIds = new Set(r.containers.map((c) => c.id));
  const outside = endpointsOf(tl.world, r.from.name).filter((c) => !planIds.has(c.id));
  const order = renamePlanOrder(
    services,
    services.filter((s) => recreate.has(s)),
    { force: options.force, fails: outside.length > 0, wait: options.wait },
  );
  const t0 = tl.now;
  const exitAt = new Map<string, number>();
  for (const c of r.containers) {
    exitAt.set(
      serviceOf(c),
      c.state.status === 'running' ? t0 + stopPlan(tl.behaviors, c, options.timeout).after : t0,
    );
  }
  const recreateAt = new Map<string, number>();
  const temporary = new Map<string, Container>();
  const moved = new Set<string>();
  let target: Network | undefined;
  let removingAt = t0;
  let prev = t0;

  const move = (c: Container) => {
    const live = tl.find(c.id);
    if (!target || !live || moved.has(c.id) || live.state.status === 'running') return;
    moved.add(c.id);
    moveStopped(tl, c.id, r.from, target);
  };
  const service = (name: string) => project.services.find((s) => s.name === name);

  const readyAt = (step: PlanStep): number => {
    switch (step.kind) {
      case 'T':
        return exitAt.get(step.service) ?? t0;
      case 'D':
        return (
          Math.max(exitAt.get(step.service) ?? t0, recreateAt.get(step.service) ?? t0) +
          TIMING.recreateCreate
        );
      case 'RM':
        return Math.max(t0, ...exitAt.values());
      case 'RR':
        return removingAt + TIMING.network;
      default:
        return t0;
    }
  };

  const run = (step: PlanStep): boolean => {
    switch (step.kind) {
      case 'S': {
        const c = byService.get(step.service);
        if (!c) return true;
        event(`Container ${c.name}`, 'Stopping', false);
        tl.stop(c.id, () => undefined, options.timeout);
        return true;
      }
      case 'T': {
        const c = byService.get(step.service);
        if (!c) return true;
        event(`Container ${c.name}`, 'Stopped', true);
        move(c);
        return true;
      }
      case 'NC': {
        target = projectNetwork(tl.world, project.name, r.to);
        event(`Network ${target.name}`, 'Creating', false);
        tl.world = { ...tl.world, networks: [...tl.world.networks, target] };
        tl.events.push({ type: 'network.created', name: target.name });
        return true;
      }
      case 'ND': {
        if (target) event(`Network ${target.name}`, 'Created', true);
        for (const c of r.containers) move(c);
        return true;
      }
      case 'R': {
        const c = byService.get(step.service);
        const s = service(step.service);
        if (!c || !s) return true;
        event(`Container ${c.name}`, 'Recreate', false);
        recreateAt.set(step.service, tl.now);
        const spec = containerSpec(tl.world, project, s);
        if (!spec.ok) {
          errors.push(spec.error);
          return true;
        }
        const created = newContainer(
          { ...withInherited(tl.world, spec.spec, c), name: `${shortId(c.id)}_${s.containerName}` },
          tl.now,
        );
        tl.add(created);
        temporary.set(step.service, created);
        outcome.recreated.push(step.service);
        return true;
      }
      case 'D': {
        const c = byService.get(step.service);
        const created = temporary.get(step.service);
        const s = service(step.service);
        if (!c || !created || !s) return true;
        tl.remove(c.id);
        tl.world = {
          ...tl.world,
          containers: tl.world.containers.map((x) =>
            x.id === created.id ? { ...x, name: s.containerName } : x,
          ),
        };
        tl.events.push({
          type: 'container.recreated',
          oldId: c.id,
          newId: created.id,
          name: s.containerName,
          project: project.name,
          service: s.name,
        });
        event(`Container ${c.name}`, 'Recreated', true);
        return true;
      }
      case 'RM': {
        for (const c of r.containers) move(c);
        removingAt = tl.now;
        event(`Network ${r.from.name}`, 'Removing', false);
        return true;
      }
      case 'RR': {
        const resource = `Network ${r.from.name}`;
        const old = tl.world.networks.find((n) => n.id === r.from.id);
        const error = old ? activeEndpointsError(tl.world, old) : undefined;
        if (error) {
          event(resource, `Error response from daemon: ${error}`, true, true);
          errors.push(`Error response from daemon: ${error}\n`);
          outcome.failed = true;
          return false;
        }
        if (old) tl.apply(removeNetwork(tl.world, old));
        event(resource, 'Removed', true);
        return true;
      }
    }
  };

  const step = (i: number) => {
    const next = order.steps[i];
    if (!next) return;
    const at = Math.max(prev, readyAt(next));
    tl.at(at, () => {
      prev = at;
      if (run(next)) step(i + 1);
    });
  };
  step(0);
  return outcome;
}

/**
 * A recreated container keeps the anonymous volumes of the one it replaces (Compose's default;
 * `-V` would renew them).
 */
function withInherited(
  world: DockerWorld,
  spec: ContainerSpec,
  previous: Container,
): ContainerSpec {
  const inherited = previous.config.mounts.filter(
    (m) =>
      m.type === 'volume' &&
      world.volumes.some((v) => v.name === m.name && isAnonymous(v)) &&
      !spec.config.mounts.some((x) => x.destination === m.destination),
  );
  if (!inherited.length) return spec;
  return { ...spec, config: { ...spec.config, mounts: [...spec.config.mounts, ...inherited] } };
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

/**
 * Target services whose image is not on the server and the registry refuses (not built here): one
 * entry per service, also when several use the same image (Compose pulls per service).
 */
function missingImages(
  world: DockerWorld,
  services: ServiceModel[],
): { ref: string; error: string }[] {
  const out: { ref: string; error: string }[] = [];
  for (const s of services) {
    const ref = typeof s.config.image === 'string' ? s.config.image : '';
    if (!ref || s.config.build !== undefined || findImage(world, ref)) continue;
    const found = lookupRegistry(world, ref);
    if (!found.ok && 'error' in found) out.push({ ref, error: found.error });
  }
  return out;
}

/**
 * Compose's pull of images that do not exist (C9-15, without a terminal): each service's
 * `Pulling` and `Error` lines, then the first one's error; about a second; nothing else happens.
 * TODO(reference): two services with the same missing image (the captures have one), and the same
 * failure in a terminal (Compose's progress view).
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
  // A log configuration the simulator cannot run answers honestly before anything is touched.
  for (const s of order) {
    const spec = containerSpec(out.world, project, s);
    const unmodeled =
      spec.ok && spec.spec.config.logConfig
        ? unmodeledLogConfig(spec.spec.config.logConfig)
        : undefined;
    if (unmodeled !== undefined) {
      out.err(simulatorMessage(`${unmodeled} (servicio ${s.name})`));
      return 1;
    }
  }

  const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
  const printedBefore = new Map(out.world.containers.map((c) => [c.id, c.logs.length]));
  const events: ProgressEvent[] = [];
  const event: Emit = (resource, status, done, error) =>
    events.push({ at: tl.now, resource, status, done, ...(error ? { error } : {}) });
  const errors: string[] = [];

  // What Compose decides before it touches anything (Compose v5.8.1, `preparePlan` and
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

  // A rename of a network moves the containers that use it (`runRenamePlan`).
  const rename = networkPlan.recreates.find((r) => r.rename);
  const inRename = new Set(rename?.containers.map(serviceOf) ?? []);

  // A service with more containers than its one (a recreation cut halfway left the old one and
  // one under the temporary name): Compose keeps the newest and removes the others (act7-net-41,
  // -47, -61, -74), and does not start the one it keeps in this `up` (it starts what it planned to
  // start, the removed one), though what depends on it goes on.
  const surplus = new Map<string, Container[]>();
  for (const s of order) {
    const all = containersOfService(tl.world, project.name, s.name);
    if (all.length > 1) surplus.set(s.name, all.slice(0, -1));
  }

  // Each service's plan (Compose v5.8.1's `mustRecreate`): never with `--no-recreate`; always when
  // forced, or when the configuration hash or the image changed, or when the container, whatever
  // its state, is not connected to the network the file gives it (by ID; `NetworkMode` and the
  // aliases do not count: act7-net-08, -19, -74). Inside a rename plan, the recreations run in the
  // plan, and the others are moved: either way they are only started afterwards.
  type Plan = 'running' | 'start' | 'create' | 'recreate';
  const plans = new Map<string, Plan>();
  const recreateInPlan = new Set<string>();
  for (const s of order) {
    const c = serviceContainer(tl.world, project.name, s.name);
    const image = c
      ? tl.world.images.find((i) => i.tags.includes(s.config.image as string))
      : undefined;
    const imageChanged = c !== undefined && image !== undefined && c.imageId !== image.id;
    const recreate =
      c !== undefined &&
      !noRecreate &&
      (forced(s) ||
        c.config.labels['com.docker.compose.config-hash'] !== s.hash ||
        imageChanged ||
        (!inRename.has(s.name) && hasNetworkMismatch(tl.world, project, resolution, s, c)));
    if (inRename.has(s.name)) {
      if (recreate) recreateInPlan.add(s.name);
      plans.set(s.name, 'start');
      continue;
    }
    plans.set(
      s.name,
      !c ? 'create' : recreate ? 'recreate' : c.state.status === 'running' ? 'running' : 'start',
    );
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
  const networkWork = networkPlan.recreates.length > 0;
  for (const n of networkPlan.creates) createNetwork(tl, project, n, event);
  for (const r of networkPlan.recreates.filter((x) => !x.rename)) {
    recreateSameName(tl, project, r, event, timeout);
  }
  const renamed = rename
    ? runRenamePlan(
        tl,
        project,
        rename,
        recreateInPlan,
        { force: flagBool(flags, 'force-recreate'), wait: flagBool(flags, 'wait'), timeout },
        event,
        errors,
      )
    : undefined;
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
  if (renamed?.failed) {
    // The plan stopped at the old network's removal: nothing else runs (act7-net-02, -45).
    finish(tl, events, 'up', env, options, out);
    out.write('stderr', errors.join(''), tl.now);
    return 1;
  }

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
    if (previous) spec.spec = withInherited(tl.world, spec.spec, previous);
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

  /**
   * The daemon refuses the container Compose asks for (an unknown log option, a memory limit
   * under 6 MB): Compose creates
   * the new container before it stops the old one, so the old one keeps running untouched. The
   * service never converges, so what depends on it is not converged and nothing is started (the
   * services already being recreated finish, and stay `Created`). TODO(reference): C9-E2, the
   * plain and TTY lines of a refused create.
   */
  const refused = (s: ServiceModel, resource: string): boolean => {
    const spec = containerSpec(tl.world, project, s);
    if (!spec.ok) return false;
    const { memoryLimit, logConfig } = spec.spec.config;
    const error =
      memoryLimit > 0 && memoryLimit < MIN_MEMORY
        ? MIN_MEMORY_ERROR
        : logConfig && logConfigError(logConfig);
    if (error === undefined) return false;
    tl.after(TIMING.create, () => {
      const text = `Error response from daemon: ${error}`;
      event(resource, text, true, true);
      errors.push(`${text}\n`);
    });
    return true;
  };

  const converge = (s: ServiceModel) => {
    const old = serviceContainer(tl.world, project.name, s.name);
    // A recreation reports under the old container's name: a container adopted from another
    // folder, or one under Compose's temporary name, keeps it until the new one replaces it
    // (act7-01, act7-net-47, -67).
    const resource = `Container ${old?.name ?? s.containerName}`;
    if (plans.get(s.name) === 'create' || !old) {
      event(resource, 'Creating', false);
      if (refused(s, resource)) return;
    } else {
      event(resource, 'Recreate', false);
      if (refused(s, resource)) return;
    }
    if (plans.get(s.name) === 'create' || !old) {
      tl.after(TIMING.create, () =>
        create(s, (c) => {
          if (c) event(resource, 'Created', true);
          convergedOne(s);
        }),
      );
      return;
    }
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

  /** Removes a service's surplus containers (` Stopping`/` Stopped`, an exited one too). */
  const dropSurplus = (s: ServiceModel, then: () => void) => {
    const extra = surplus.get(s.name) ?? [];
    let left = extra.length;
    if (left === 0) {
      then();
      return;
    }
    for (const c of extra) {
      event(`Container ${c.name}`, 'Stopping', false);
      tl.stop(
        c.id,
        () => {
          event(`Container ${c.name}`, 'Stopped', true);
          event(`Container ${c.name}`, 'Removing', false);
          tl.after(TIMING.remove, () => {
            tl.remove(c.id);
            event(`Container ${c.name}`, 'Removed', true);
            left -= 1;
            if (left === 0) then();
          });
        },
        timeout,
      );
    }
  };

  // Phase 2: start what is not running, dependencies first.
  let startsBegun = false;
  function beginStarts() {
    if (startsBegun) return;
    startsBegun = true;
    const begin =
      phaseEnd === phaseStart && !networkWork ? phaseStart : phaseEnd + TIMING.startPhase;
    tl.at(begin, () => {
      const items: StartItem[] = order.map((s) => ({
        service: s.name,
        container: serviceContainer(tl.world, project.name, s.name),
        deps: s.dependsOn.filter((d) => targets.has(d)),
        hold: surplus.has(s.name),
      }));
      const failure = renamed
        ? renamed.recreated.length
          ? START_FAILURE_ORDERS.planRecreated
          : START_FAILURE_ORDERS.plan
        : START_FAILURE_ORDERS.up;
      startInOrder(tl, items, failure, event, errors);
    });
  }

  for (const s of order) {
    const plan = plans.get(s.name);
    if (plan === 'create' || plan === 'recreate' || surplus.has(s.name)) pending.add(s.name);
  }
  for (const s of order) {
    if (!pending.has(s.name)) converged.mark(s.name);
  }
  if (pending.size === 0) beginStarts();
  else {
    for (const s of order) {
      if (!pending.has(s.name)) continue;
      dropSurplus(s, () => {
        const plan = plans.get(s.name);
        if (plan !== 'create' && plan !== 'recreate') {
          tl.at(tl.now, () => convergedOne(s));
          return;
        }
        // A service is recreated after the services it depends on.
        converged.when(
          s.dependsOn.filter((d) => targets.has(d)),
          () => tl.at(tl.now, () => converge(s)),
        );
      });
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
  if (!flagBool(flags, 'detach')) {
    const followed = names.length ? new Set(names) : targets;
    attach(tl, project, followed, printedBefore, out);
  }
  return 0;
}

/** The project's containers of a service, oldest first (one-off containers aside). */
function containersOfService(world: DockerWorld, project: string, service: string): Container[] {
  return world.containers
    .filter(
      (c) =>
        projectOf(c) === project &&
        serviceOf(c) === service &&
        c.config.labels['com.docker.compose.oneoff'] !== 'True',
    )
    .sort((a, b) => a.created - b.created);
}

/** A service's container in a start phase. */
interface StartItem {
  service: string;
  /** Undefined: nothing to start. */
  container: Container | undefined;
  /** The services it waits for (those in the same command). */
  deps: string[];
  /** Converged but not started by this command; what depends on it goes on. */
  hold?: boolean;
}

/**
 * Compose's start phase (`up`, `compose start`): each container that is not running starts once
 * what it depends on started, through the daemon (one start at a time, `START_LATENCY`).
 * Those ready at once go first if this command created them, then in name order; those that
 * wait, as each becomes ready (fewer dependencies first, then by name): the order of the captures
 * (act7-net-08, -47, -49, -57, -61) and of the script's Act 2 challenge.
 *
 * A failed start cancels the rest (errgroup): the failing container's line carries the daemon's
 * error, every container not begun gets ` not started: interrupted by the failure of Container
 * <c>`, a start in flight ` interrupted by the failure of Container <c>` (and does not happen),
 * and the error is printed alone at the end. Which of two parallel starts fails first, and the
 * order of the "not started" lines, are races: `failure` fixes them (act7-net-14, -26, -58).
 */
function startInOrder(
  tl: Timeline,
  items: StartItem[],
  failure: StartFailureOrder,
  event: Emit,
  errors: string[],
): void {
  const started = new Barrier();
  const live = (i: StartItem) => (i.container ? tl.find(i.container.id) : undefined);
  const toStart = items.filter((i) => {
    const c = live(i);
    return c !== undefined && c.state.status !== 'running';
  });
  for (const i of items) if (!toStart.includes(i)) started.mark(i.service);
  const byService = new Map(items.map((i) => [i.service, i]));
  const levels = new Map<string, number>();
  const level = (i: StartItem, seen: string[] = []): number => {
    const known = levels.get(i.service);
    if (known !== undefined) return known;
    const deps = i.deps.flatMap((d) => {
      const dep = byService.get(d);
      return dep && !seen.includes(d) ? [dep] : [];
    });
    const value = deps.length
      ? 1 + Math.max(...deps.map((d) => level(d, [...seen, i.service])))
      : 0;
    levels.set(i.service, value);
    return value;
  };
  const byName = (a: StartItem, b: StartItem) =>
    a.service < b.service ? -1 : a.service > b.service ? 1 : 0;

  const begun = new Set<string>();
  const inFlight = new Map<string, StartItem>();
  let failed = false;
  const nameOf = (i: StartItem) => live(i)?.name ?? i.container?.name ?? i.service;

  const fail = (i: StartItem, error: string) => {
    failed = true;
    // The others in flight that would fail too: the race decides which one reports.
    const others = [...inFlight.values()].filter((x) => {
      const c = live(x);
      return c !== undefined && !startContainer(tl.world, tl.behaviors, c.id).ok;
    });
    const first = [i, ...others].sort(byList(failure.first, (x) => x.service))[0] ?? i;
    const firstError =
      first === i
        ? error
        : (() => {
            const c = live(first);
            const r = c ? startContainer(tl.world, tl.behaviors, c.id) : undefined;
            return r && !r.ok ? r.error : error;
          })();
    const by = `Container ${nameOf(first)}`;
    event(by, `Error response from daemon: ${firstError}`, true, true);
    for (const x of toStart
      .filter((x) => !begun.has(x.service) && !x.hold)
      .sort(byList(failure.notStarted, (y) => y.service))) {
      event(
        `Container ${nameOf(x)}`,
        `not started: interrupted by the failure of ${by}`,
        true,
        true,
      );
    }
    for (const x of [i, ...inFlight.values()].filter((y) => y !== first).sort(byName)) {
      event(`Container ${nameOf(x)}`, `interrupted by the failure of ${by}`, true, true);
    }
    inFlight.clear();
    errors.push(`Error response from daemon: ${firstError}\n`);
  };

  const launch = (i: StartItem) => {
    if (failed) return;
    begun.add(i.service);
    const c = live(i);
    if (i.hold || !c) {
      started.mark(i.service);
      return;
    }
    const resource = `Container ${c.name}`;
    event(resource, 'Starting', false);
    inFlight.set(i.service, i);
    tl.startContainer(
      c.id,
      (error) => {
        inFlight.delete(i.service);
        if (error) {
          fail(i, error);
          return;
        }
        event(resource, 'Started', true);
        started.mark(i.service);
      },
      true,
      () => !failed,
    );
  };

  const ready = (i: StartItem) => i.deps.every((d) => started.has(d) || !byService.has(d));
  const waiting = toStart
    .filter((i) => !ready(i))
    .sort((a, b) => level(a) - level(b) || a.deps.length - b.deps.length || byName(a, b));
  for (const i of waiting) {
    started.when(
      i.deps.filter((d) => byService.has(d)),
      () => launch(i),
    );
  }
  // Among those ready at once, the containers this command created go first (the Act 2
  // challenge's recreated worker before `migrations`, script section 3), then by name.
  const fresh = (i: StartItem) => ((live(i)?.created ?? -Infinity) >= tl.start ? 0 : 1);
  for (const i of toStart.filter(ready).sort((a, b) => fresh(a) - fresh(b) || byName(a, b))) {
    launch(i);
  }
}

/**
 * `up` without `-d`: Compose stays attached to the services' output, each line after the
 * container's name, until Ctrl+C (`stopAttached`). It follows the services named (not their
 * dependencies), or all of them, one-off jobs that already finished included (up-attached-01, -05).
 * Its menu at the bottom (`w Enable Watch   d Detach`) is not simulated.
 */
function attach(
  tl: Timeline,
  project: ComposeProject,
  services: Set<string>,
  printedBefore: Map<string, number>,
  out: Out,
): void {
  const members = tl.world.containers
    .filter((c) => projectOf(c) === project.name && services.has(serviceOf(c)))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const alive = members.filter(
    (c) => c.state.status === 'running' || c.state.status === 'restarting',
  );
  if (alive.length === 0) return;
  out.write('stdout', `Attaching to ${members.map((c) => c.name).join(', ')}\n`, tl.now);
  const prefix = (c: Container) => `${c.name}  | `;
  for (const c of members) {
    for (const line of writtenBy(c, tl.now).slice(printedBefore.get(c.id) ?? 0)) {
      out.write(line.stream, `${prefix(c)}${line.text}\n`, tl.now);
    }
    // A job this `up` ran to its end.
    if (c.state.status === 'exited' && c.state.startedAt >= tl.start) {
      out.write('stdout', `${c.name} exited with code ${c.state.exitCode}\n`, tl.now);
    }
  }
  out.stream = {
    sources: alive.map((c) => ({
      containerId: c.id,
      printed: writtenBy(c, tl.now).length,
      prefix: prefix(c),
    })),
    timestamps: false,
    compose: { project: project.name, services: [...services] },
  };
}

/**
 * Ctrl+C on an attached `docker compose up`: Compose stops the services it was following (all, or
 * the ones named: their dependencies stay up), dependents first, one plain line per step, and each
 * one's `exited with code` (up-attached-01, -05).
 */
export function stopAttached(
  world: DockerWorld,
  behaviors: Behaviors,
  compose: { project: string; services: string[] },
): { world: DockerWorld; output: OutputChunk[]; events: SimEvent[] } {
  const out = new Out(world);
  out.write('stdout', 'Gracefully Stopping... press Ctrl+C again to force\n', world.now);
  const tl = new Timeline(world, behaviors);
  const events: ProgressEvent[] = [];
  const containers = world.containers
    .filter((c) => projectOf(c) === compose.project && compose.services.includes(serviceOf(c)))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  stopInReverseOrder(tl, containers, events, 10, () => undefined);
  tl.run();
  const sorted = events.map((e, i) => ({ e, i })).sort((a, b) => a.e.at - b.e.at || a.i - b.i);
  for (const { e } of sorted) {
    out.write('stderr', `${e.resource} ${e.status}\n`, e.at);
    const name = e.resource.replace(/^Container /, '');
    const c = tl.world.containers.find((x) => x.name === name);
    if (e.status === 'Stopped' && c) {
      out.write('stdout', `${name} exited with code ${c.state.exitCode}\n`, e.at);
    }
  }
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
    // All at once: the lines' order is a race, fixed to act7-net-44's.
    const ordered = [...found.containers].sort(byList(RESTART_ORDER.lines, serviceOf));
    for (const c of ordered) {
      events.push({
        at: tl.now,
        resource: `Container ${c.name}`,
        status: 'Restarting',
        done: false,
      });
    }
    const failures: { c: Container; error: string }[] = [];
    for (const c of ordered) {
      tl.stop(
        c.id,
        () =>
          tl.startContainer(c.id, (error) => {
            if (error) {
              failures.push({ c, error });
              return;
            }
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
    // The daemon's error for one of them, by its full ID (act7-net-44); which one is a race.
    const first = [...failures].sort(byList(RESTART_ORDER.first, (f) => serviceOf(f.c)))[0];
    if (first) {
      out.write(
        'stderr',
        `Error response from daemon: Cannot restart container ${first.c.id}: ${first.error}\n`,
        tl.now,
      );
      return 1;
    }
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

/**
 * Starts the project's containers that are not running, dependencies first (`startInOrder`; a
 * failed start as in `up`, act7-net-57, -58).
 */
export function composeStart(options: ComposeOptions): DockerCommand {
  return (args, env, out) => {
    const flags = parse('start', START_SPEC, args, env, out);
    if (typeof flags === 'number') return flags;
    const found = members(env, options, flags.operands, out);
    if (typeof found === 'number') return found;
    const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
    const events: ProgressEvent[] = [];
    const event: Emit = (resource, status, done, error) =>
      events.push({ at: tl.now, resource, status, done, ...(error ? { error } : {}) });
    const errors: string[] = [];
    const services = new Set(found.containers.map(serviceOf));
    const items: StartItem[] = found.containers.map((c) => ({
      service: serviceOf(c),
      container: c,
      deps: dependsOnLabel(c).filter((d) => services.has(d)),
    }));
    startInOrder(tl, items, START_FAILURE_ORDERS.start, event, errors);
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
