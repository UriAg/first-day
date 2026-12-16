/**
 * The Docker daemon's rules for a container's life: start, exit, remove, create. Pure functions
 * over the world, applied at `world.now`; commands that take time chain them with a `Timeline`.
 *
 * The rules that make the chapters work live here, not in the commands:
 * - `config` is fixed at creation: starting again never reads anything new.
 * - A starting container gets the lowest free address of its network; exiting frees it.
 * - A container's network is the one it was created on (by ID): a removed network cannot be
 *   replaced under it, so the container cannot start until it is recreated (or, stopped, connected
 *   to another network: Compose's network recreation, with the aliases it had).
 * - A manual start resets `RestartCount` (and the restart manager) and the health goes back to
 *   `starting`.
 * - A published port that another running container holds fails the start: the container stays
 *   as it was (`Created`, for a new one).
 * - Creating a container creates the volumes it needs (see `volumes.ts`); removing it keeps them
 *   unless asked to (`rm -v`, `--rm`: its anonymous ones).
 * - When a process ends on its own, the restart policy decides (Docker's restart manager): wait
 *   100 ms, doubling up to 1 minute, back to 100 ms after a run of 10 s or more. `RestartCount`
 *   goes up when the container enters `Restarting`. A container the user stopped or killed is
 *   never restarted by its policy.
 */
import { nodeAt, type VirtualFS } from '../shell';
import { containerView } from './container-fs';
import { bindContext } from './context';
import { hexId } from './format';
import {
  allocateStart,
  attachContainer,
  detachContainer,
  scopeStarted,
  scopeStopped,
  type OomCause,
} from './kernel';
import { closeLog, openLog } from './logs';
import { MYSQL_INITDB, mysqlEntrypoint, mysqlStoreKey } from './mysql';
import { configuredNetwork, findNetwork } from './network-model';
import type {
  Behaviors,
  Container,
  ContainerConfig,
  DockerWorld,
  Image,
  Network,
  SimEvent,
} from './types';
import { anonymousVolumesOf, dropVolumes, provisionVolumes } from './volumes';
import { imageOf } from './world';

export interface Applied {
  world: DockerWorld;
  events: SimEvent[];
}

/**
 * Statuses in which a container holds its address and its published ports. A `restarting`
 * container has no process: the daemon released its network when it died (PORTS is empty in
 * `docker ps`, act3-04) and takes the lowest free address again when it starts.
 */
const HOLDS_NETWORK = new Set(['running', 'paused']);

/** The restart manager's first wait and its cap (moby's restartmanager). */
export const RESTART_FIRST_WAIT = 100;
/**
 * What runc takes to start a process again after the restart manager's wait, on a host with a
 * kernel model (Act 9): C9-04 measured 0.3 to 0.5 s between `FinishedAt` and `StartedAt` after
 * the first 100 ms wait; implementation data inside that range. Hosts without the model (Acts 1
 * to 8) keep the start at the end of the wait.
 */
export const KERNEL_START_LATENCY = 241;
export const RESTART_MAX_WAIT = 60_000;
/** A run at least this long resets the wait to the first one. */
export const RESTART_RESET_RUN = 10_000;

export const ipToNumber = (ip: string): number =>
  ip.split('.').reduce((n, part) => n * 256 + Number(part), 0);
const numberToIp = (n: number): string =>
  [24, 16, 8, 0].map((shift) => Math.floor(n / 2 ** shift) % 256).join('.');

/** Docker's default bridge, which every daemon has even if the snapshot does not list it. */
export const DEFAULT_BRIDGE: Network = {
  id: hexId('network/bridge'),
  name: 'bridge',
  driver: 'bridge',
  created: 0,
  subnet: '172.17.0.0/16',
  gateway: '172.17.0.1',
  labels: {},
};

export function networkOf(world: DockerWorld, name: string): Network | undefined {
  return (
    world.networks.find((n) => n.name === name) ?? (name === 'bridge' ? DEFAULT_BRIDGE : undefined)
  );
}

/**
 * The lowest free address of the network: Docker's IPAM hands out the first address that no
 * container on the network holds (verified against Engine 29, reference/outputs/act2-*).
 */
export function lowestFreeIp(world: DockerWorld, networkName: string, except?: string): string {
  const network = networkOf(world, networkName);
  const [base = '172.17.0.0', bits = '16'] = (network?.subnet ?? '172.17.0.0/16').split('/');
  const first = ipToNumber(base);
  const size = 2 ** (32 - Number(bits));
  const taken = new Set<number>([ipToNumber(network?.gateway ?? numberToIp(first + 1))]);
  for (const c of world.containers) {
    if (c.id === except || !HOLDS_NETWORK.has(c.state.status) || !c.ipAddress) continue;
    if (c.config.networks[0]?.name === networkName) taken.add(ipToNumber(c.ipAddress));
  }
  for (let n = first + 1; n < first + size - 1; n++) if (!taken.has(n)) return numberToIp(n);
  return '';
}

/**
 * The configuration with the ID of each network it names. The daemon holds that ID all along;
 * the simulator writes it down only when it matters, when the network is removed (see
 * `removeNetwork`): until then the name finds the same network. An ID already recorded is kept.
 */
export function withNetworkIds(world: DockerWorld, config: ContainerConfig): ContainerConfig {
  if (config.networks.every((n) => n.id !== undefined)) return config;
  return {
    ...config,
    networks: config.networks.map((n) => {
      if (n.id !== undefined) return n;
      const found = configuredNetwork(world, n);
      return found ? { ...n, id: found.id } : n;
    }),
  };
}

/** The behavior an image's app has for this command (see `Image.apps`). */
export function behaviorFor(image: Image | undefined, cmd: string[]): string | undefined {
  const app = image?.apps?.find(
    (a) =>
      a.cmd === undefined || (a.cmd.length === cmd.length && a.cmd.every((w, i) => w === cmd[i])),
  );
  return app?.behavior;
}

const replace = (
  world: DockerWorld,
  id: string,
  update: (c: Container) => Container,
): DockerWorld => ({
  ...world,
  containers: world.containers.map((c) => (c.id === id ? update(c) : c)),
});

/** A deterministic PID for a process started at `time`. */
const pidFor = (id: string, time: number): number =>
  1000 + (Number.parseInt(hexId(`pid/${id}/${time}`).slice(0, 6), 16) % 30000);

/** The endpoint ID Docker shows in `inspect`; each attempt to start gets a new one (act3-21/24). */
export const endpointId = (container: Container, attempt?: number): string =>
  hexId(`${container.id}/endpoint${attempt === undefined ? '' : `/${attempt}`}`);

/** The real daemon text when a published port is taken (`at`: the start attempt's time). */
export function portTakenError(
  container: Container,
  port: number,
  hostIp = '0.0.0.0',
  at?: number,
): string {
  return `failed to set up container networking: driver failed programming external connectivity on endpoint ${container.name} (${endpointId(container, at)}): Bind for ${hostIp}:${port} failed: port is already allocated`;
}

export type StartOutcome =
  | (Applied & { ok: true })
  | { ok: false; error: string; port?: number; world: DockerWorld; events: SimEvent[] };

/**
 * The process starts now. Runs the app's `onStart` (start-up logs, when it listens, whether it is
 * a job that ends, its memory). `manual` (a user's start/restart, Compose): `RestartCount` and
 * the restart manager go back to 0, and a container that is `restarting` is left as it is (the
 * daemon takes it as already running: act3-07). Not manual: the restart policy's own start.
 */
export function startContainer(
  world: DockerWorld,
  behaviors: Behaviors,
  id: string,
  manual = true,
  host?: VirtualFS,
): StartOutcome {
  const container = world.containers.find((c) => c.id === id);
  if (!container) return { ok: false, error: `No such container: ${id}`, world, events: [] };
  if (HOLDS_NETWORK.has(container.state.status)) return { ok: true, world, events: [] };
  if (container.state.status === 'restarting' && manual) return { ok: true, world, events: [] };

  // First the network it was created for (`HostConfig.NetworkMode`), by name: once that network
  // is gone (`docker network rm` only refuses active endpoints), the container cannot start,
  // whatever it is connected to now (act7-net-43, -58, -59). Only a new container fixes it.
  const mode = networkModeOf(container.config);
  if (!['bridge', 'host', 'none', 'default'].includes(mode) && !mode.startsWith('container:')) {
    if (!findNetwork(world, mode)) {
      return {
        ok: false,
        error: `failed to set up container networking: could not find a network matching network mode ${mode}: network ${mode} not found`,
        world,
        events: [
          { type: 'network.missing', id, name: container.name, network: mode, networkId: mode },
        ],
      };
    }
  }

  // Then each endpoint's network, by the ID it recorded: a network removed and created again
  // with the same name is not the same one. TODO(reference): capture that start.
  const entry = container.config.networks[0];
  const attached = configuredNetwork(world, entry);
  if (!attached) {
    const missing = entry?.id ?? entry?.name ?? 'bridge';
    return {
      ok: false,
      error: `failed to set up container networking: network ${missing} not found`,
      world,
      events: [
        {
          type: 'network.missing',
          id,
          name: container.name,
          network: entry?.name ?? 'bridge',
          networkId: missing,
        },
      ],
    };
  }

  for (const binding of container.config.ports) {
    const holder = world.containers.find(
      (c) =>
        c.id !== id &&
        HOLDS_NETWORK.has(c.state.status) &&
        c.config.ports.some(
          (p) =>
            p.hostPort === binding.hostPort &&
            p.protocol === binding.protocol &&
            (p.hostIp === binding.hostIp || p.hostIp === '0.0.0.0' || binding.hostIp === '0.0.0.0'),
        ),
    );
    if (holder) {
      return {
        ok: false,
        error: portTakenError(container, binding.hostPort, binding.hostIp, world.now),
        port: binding.hostPort,
        world,
        events: [{ type: 'port.bind.failed', port: binding.hostPort, container: container.name }],
      };
    }
  }

  const now = world.now;
  const network = attached.name;
  // A host with a kernel model hands out its PIDs in order; otherwise a stable stand-in.
  const allocated = world.kernel ? allocateStart(world.kernel, now) : undefined;
  const base = allocated ? { ...world, kernel: allocated.kernel } : world;
  const cell = {
    world: replace(base, id, (c) => {
      const state = {
        ...c.state,
        status: 'running' as const,
        exitCode: 0,
        oomKilled: false,
        pid: allocated?.pid ?? pidFor(id, now),
        startedAt: now,
        restartCount: manual ? 0 : c.state.restartCount,
        ...(c.config.healthcheck ? { health: 'starting' as const, failingStreak: 0 } : {}),
      };
      delete state.restartAt;
      if (manual) {
        delete state.restartDelay;
        delete state.manuallyStopped;
      }
      // The daemon opens the log file again (a removed one starts afresh).
      return {
        ...openLog(c, now),
        ipAddress: lowestFreeIp(world, network, id),
        state,
        process: {},
      };
    }),
  };

  const started = cell.world.containers.find((c) => c.id === id) as Container;
  if (cell.world.kernel) {
    cell.world = scopeStarted(attachContainer(cell.world, started, now), started, now);
  }
  const behavior = started.behavior ? behaviors[started.behavior] : undefined;
  if (behavior?.datastore === 'mysql') runMysqlEntrypoint(cell, behaviors, started, now, host);
  if (behavior?.onStart) {
    const bound = bindContext(cell, behaviors, started, () => now, undefined, host);
    const result = behavior.onStart(bound.ctx);
    bound.flush();
    if (result) {
      cell.world = replace(cell.world, id, (c) => ({
        ...c,
        process: {
          ...c.process,
          ...(result.readyAfter !== undefined ? { readyAt: now + result.readyAfter } : {}),
          ...(result.exit ? { exit: { at: now + result.exit.after, code: result.exit.code } } : {}),
          ...(result.memory
            ? {
                memory: result.memory
                  .map((p) => ({ at: now + p.after, bytes: p.bytes }))
                  .sort((a, b) => a.at - b.at),
              }
            : {}),
        },
      }));
    }
  }
  const events: SimEvent[] = [{ type: 'container.started', id, name: container.name }];
  if (!manual) events.push({ type: 'container.restarted', id, name: container.name, policy: true });
  return { ok: true, world: cell.world, events };
}

/**
 * The `mysql` image's entrypoint (script D137): it initializes an empty data directory (users,
 * database, `/docker-entrypoint-initdb.d`) or starts on the existing one. Its logs, when the
 * server is ready and whether it exits are the image's, not the chapter's: they follow from the
 * container's environment, its mounts and what the volume holds.
 */
function runMysqlEntrypoint(
  cell: { world: DockerWorld },
  behaviors: Behaviors,
  container: Container,
  now: number,
  host: VirtualFS | undefined,
): void {
  const key = mysqlStoreKey(container);
  const existing = key === undefined ? undefined : cell.world.mysql?.[key];
  const view = containerView(cell.world, container, host).fs;
  const folder = nodeAt(view, MYSQL_INITDB);
  const initFiles =
    folder?.kind === 'dir'
      ? Object.entries(folder.children)
          .filter(([, node]) => node.kind === 'file')
          .map(([name, node]) => ({ name, content: node.kind === 'file' ? node.content : '' }))
      : [];
  const start = mysqlEntrypoint(
    container,
    imageOf(cell.world, container),
    existing,
    now,
    initFiles,
  );
  const bound = bindContext(cell, behaviors, container, () => now, undefined, host);
  for (const line of start.logs) bound.ctx.log(line.text, line.stream, line.time);
  bound.flush();
  cell.world = replace(cell.world, container.id, (c) => ({
    ...c,
    process: {
      ...c.process,
      ...(start.readyAt !== undefined ? { readyAt: start.readyAt } : {}),
      ...(start.exit ? { exit: start.exit } : {}),
    },
  }));
  if (start.initialized && key !== undefined) {
    cell.world = {
      ...cell.world,
      mysql: { ...(cell.world.mysql ?? {}), [key]: start.initialized },
    };
  }
}

/** Whether the restart policy starts the container again after its process ended with `code`. */
function policyRestarts(c: Container, code: number): boolean {
  if (c.state.manuallyStopped) return false;
  const { name, maximumRetryCount } = c.config.restartPolicy;
  if (name === 'always' || name === 'unless-stopped') return true;
  if (name === 'on-failure') {
    return code !== 0 && (maximumRetryCount === 0 || c.state.restartCount < maximumRetryCount);
  }
  return false;
}

/** The restart manager's next wait after a run of `ran` ms. */
function nextWait(previous: number | undefined, ran: number): number {
  const base = ran >= RESTART_RESET_RUN ? 0 : (previous ?? 0);
  const wait = base === 0 ? RESTART_FIRST_WAIT : base < RESTART_MAX_WAIT ? base * 2 : base;
  return Math.min(wait, RESTART_MAX_WAIT);
}

/**
 * The main process ended now with `exitCode` (on its own, by a signal or killed by the kernel
 * for its memory: `oom`). The container frees its address and its log keeps only what the
 * process wrote until now. Then the restart policy decides: `Restarting` (with `RestartCount` +1
 * and the restart scheduled) or `Exited` (removed if it was run with `--rm`).
 */
export function exitContainer(
  world: DockerWorld,
  id: string,
  exitCode: number,
  oom = false,
  cause?: OomCause,
): Applied {
  const container = world.containers.find((c) => c.id === id);
  if (!container || !HOLDS_NETWORK.has(container.state.status)) return { world, events: [] };
  const now = world.now;
  const events: SimEvent[] = [];
  if (oom) {
    events.push({
      type: 'container.oom',
      id,
      name: container.name,
      at: now,
      ...(world.kernel && cause ? { cause } : {}),
    });
  }
  // The kernel takes its veth off the bridge; systemd ends its scope.
  if (world.kernel)
    world = scopeStopped(detachContainer(world, container, now), container, now, oom);
  const restarts = policyRestarts(container, exitCode);
  const wait = nextWait(container.state.restartDelay, now - container.state.startedAt);
  const next = replace(world, id, (c) => {
    // The daemon closes the log file: a removed one lets its bytes go.
    const rest = closeLog({ ...c, ipAddress: '', logs: c.logs.filter((l) => l.time <= now) });
    delete rest.process;
    const state = {
      ...c.state,
      exitCode,
      oomKilled: oom,
      pid: 0,
      finishedAt: now,
      restartDelay: wait,
    };
    if (restarts) {
      return {
        ...rest,
        state: {
          ...state,
          status: 'restarting' as const,
          restartCount: c.state.restartCount + 1,
          // On a host with a kernel model, runc's start comes on top of the wait (C9-04).
          restartAt: now + wait + (world.kernel ? KERNEL_START_LATENCY : 0),
        },
      };
    }
    return { ...rest, state: { ...state, status: 'exited' as const } };
  });
  if (restarts) return { world: next, events };
  events.push({ type: 'container.stopped', id, name: container.name });
  if (container.config.autoRemove) {
    // `--rm` also removes the container's anonymous volumes.
    const removed = removeContainer(next, id, true);
    return { world: removed.world, events: [...events, ...removed.events] };
  }
  return { world: next, events };
}

/**
 * The user stops or kills the container (`docker stop`, `kill`, `compose stop`): from now on its
 * policy does not restart it. A `restarting` one has no process to signal: it is `Exited` at
 * once, keeping its last death (code, `OOMKilled`, times; act3-14/15/16).
 */
export function stopByUser(world: DockerWorld, id: string): Applied {
  const container = world.containers.find((c) => c.id === id);
  if (!container) return { world, events: [] };
  if (container.state.status !== 'restarting') {
    return {
      world: replace(world, id, (c) => ({ ...c, state: { ...c.state, manuallyStopped: true } })),
      events: [],
    };
  }
  const next = replace(world, id, (c) => {
    const state = { ...c.state, status: 'exited' as const, manuallyStopped: true };
    delete state.restartAt;
    return { ...c, state };
  });
  const events: SimEvent[] = [{ type: 'container.stopped', id, name: container.name }];
  if (container.config.autoRemove) {
    // `--rm` also removes the container's anonymous volumes.
    const removed = removeContainer(next, id, true);
    return { world: removed.world, events: [...events, ...removed.events] };
  }
  return { world: next, events };
}

/**
 * The restart the policy scheduled is due: the container starts again (whatever its policy says
 * now: a restart already scheduled happens, act3-10). If it cannot start (its port was taken in
 * the meantime), it stays `Exited`.
 */
export function scheduledRestart(world: DockerWorld, behaviors: Behaviors, id: string): Applied {
  const container = world.containers.find((c) => c.id === id);
  if (!container || container.state.status !== 'restarting') return { world, events: [] };
  const result = startContainer(world, behaviors, id, false);
  if (result.ok) return result;
  const next = replace(world, id, (c) => {
    const state = { ...c.state, status: 'exited' as const };
    delete state.restartAt;
    return { ...c, state };
  });
  return {
    world: next,
    events: [...result.events, { type: 'container.stopped', id, name: container.name }],
  };
}

/**
 * Removes the container. Its volumes stay, unless `volumes` (`rm -v`, `--rm`, `down -v`): then
 * its anonymous volumes that no other container uses go with it (a named volume never does).
 */
export function removeContainer(world: DockerWorld, id: string, volumes = false): Applied {
  const container = world.containers.find((c) => c.id === id);
  if (!container) return { world, events: [] };
  const anonymous = volumes ? anonymousVolumesOf(world, container) : [];
  const next = { ...world, containers: world.containers.filter((c) => c.id !== id) };
  const dropped = dropVolumes(next, anonymous);
  return {
    world: dropped.world,
    events: [{ type: 'container.removed', id, name: container.name }, ...dropped.events],
  };
}

/**
 * The daemon creates the container: the named volumes it mounts that do not exist yet, and an
 * anonymous volume for each `VOLUME` of its image that nothing mounts.
 */
export function addContainer(world: DockerWorld, container: Container): Applied {
  const provisioned = provisionVolumes(world, container, imageOf(world, container));
  const created = provisioned.container;
  return {
    world: { ...provisioned.world, containers: [...provisioned.world.containers, created] },
    events: [
      ...provisioned.events,
      { type: 'container.created', id: created.id, name: created.name },
    ],
  };
}

/** How the app answers SIGTERM (see `AppBehavior.stop`). */
export function stopPlan(
  behaviors: Behaviors,
  container: Container,
  timeoutSeconds = 10,
): { after: number; exitCode: number } {
  const own = (container.behavior ? behaviors[container.behavior]?.stop : undefined) ?? {
    after: 300,
    exitCode: 0,
  };
  // Past the timeout the daemon sends SIGKILL: exit 137.
  if (own.after > timeoutSeconds * 1000) return { after: timeoutSeconds * 1000, exitCode: 137 };
  return own;
}

/** Fields of a new container that every creation shares. */
export function newContainer(
  fields: Omit<Container, 'id' | 'created' | 'state' | 'logs' | 'ipAddress'>,
  created: number,
): Container {
  return {
    id: hexId(`container/${fields.name}/${created}`),
    created,
    ...fields,
    state: {
      status: 'created',
      exitCode: 0,
      oomKilled: false,
      pid: 0,
      startedAt: 0,
      finishedAt: 0,
      restartCount: 0,
    },
    logs: [],
    ipAddress: '',
  };
}

/**
 * The daemon removes a network (`docker network rm`, Compose's `down`); the caller checked it has
 * no active endpoints. Stopped containers configured on it keep it in their configuration by its
 * ID (written down now, see `withNetworkIds`): they cannot start again until they are recreated,
 * even if another network with the same name appears.
 */
export function removeNetwork(world: DockerWorld, network: Network): Applied {
  return {
    world: {
      ...world,
      containers: world.containers.map((c) =>
        c.config.networks.some((n) => n.id === undefined && n.name === network.name)
          ? { ...c, config: withNetworkIds(world, c.config) }
          : c,
      ),
      networks: world.networks.filter((n) => n.id !== network.id),
    },
    events: [{ type: 'network.removed', name: network.name }],
  };
}

/**
 * The daemon disconnects a container that is not running from a network (`NetworkDisconnect`,
 * what Compose does before it recreates a network): the network leaves the container's
 * configuration. A container not configured on it is the daemon's error (Moby,
 * `DisconnectFromNetwork`). Running containers are not modelled here: Compose stops them first.
 */
/** `HostConfig.NetworkMode` (see `ContainerConfig.networkMode`). */
export const networkModeOf = (config: ContainerConfig): string =>
  config.networkMode ?? config.networks[0]?.name ?? 'bridge';

export function disconnectStopped(
  world: DockerWorld,
  id: string,
  network: Network,
): { ok: true; world: DockerWorld } | { ok: false; error: string } {
  const container = world.containers.find((c) => c.id === id);
  if (!container) return { ok: false, error: `No such container: ${id}` };
  const on = (n: ContainerConfig['networks'][number]) =>
    n.name === network.name && (n.id === undefined || n.id === network.id);
  if (!container.config.networks.some(on)) {
    // TODO(reference): capture it (Compose's network recreation over a container elsewhere).
    return {
      ok: false,
      error: `container ${id} is not connected to the network ${network.name}`,
    };
  }
  return {
    ok: true,
    world: {
      ...world,
      containers: world.containers.map((c) =>
        c.id === id
          ? {
              ...c,
              config: {
                ...c.config,
                networkMode: networkModeOf(c.config),
                networks: c.config.networks.filter((n) => !on(n)),
              },
            }
          : c,
      ),
    },
  };
}

/**
 * The daemon connects a container that is not running to a network (`NetworkConnect`), with the
 * endpoint settings the caller gives. Its network mode does not change. Compose 5.8.1's
 * reconnection after a rename passes none: no aliases and no DNS names, so neither the service
 * nor the container name resolves there (docker/compose#14584; act7-net-05, -25, -30). It gets an
 * address when it starts.
 */
export function connectStopped(
  world: DockerWorld,
  id: string,
  network: Network,
  endpoint: { aliases: string[]; dnsNames?: string[] },
): DockerWorld {
  return {
    ...world,
    containers: world.containers.map((c) =>
      c.id === id
        ? {
            ...c,
            config: {
              ...c.config,
              networkMode: networkModeOf(c.config),
              networks: [
                ...c.config.networks.filter((n) => n.name !== network.name),
                {
                  name: network.name,
                  aliases: endpoint.aliases,
                  id: network.id,
                  ...(endpoint.dnsNames ? { dnsNames: endpoint.dnsNames } : {}),
                },
              ],
            },
          }
        : c,
    ),
  };
}
