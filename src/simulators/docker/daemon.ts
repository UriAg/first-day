/**
 * The Docker daemon's rules for a container's life: start, exit, remove, create. Pure functions
 * over the world, applied at `world.now`; commands that take time chain them with a `Timeline`.
 *
 * The rules that make the chapters work live here, not in the commands:
 * - `config` is fixed at creation: starting again never reads anything new.
 * - A starting container gets the lowest free address of its network; exiting frees it.
 * - A manual start resets `RestartCount` and the health goes back to `starting`.
 * - A published port that another running container holds fails the start: the container stays
 *   as it was (`Created`, for a new one).
 */
import { appendLogs, httpRequest } from './exec';
import { hexId } from './format';
import type {
  AppContext,
  Behaviors,
  Container,
  DockerWorld,
  Image,
  LogLine,
  Network,
  SimEvent,
} from './types';

export interface Applied {
  world: DockerWorld;
  events: SimEvent[];
}

/** Statuses in which a container holds its address (and its published ports). */
const HOLDS_NETWORK = new Set(['running', 'paused', 'restarting']);

const ipToNumber = (ip: string): number =>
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

/** The endpoint ID Docker shows in a failed port bind (and in `inspect`). */
export const endpointId = (container: Container): string => hexId(`${container.id}/endpoint`);

/** The real daemon text when a published port is taken. */
export function portTakenError(container: Container, port: number, hostIp = '0.0.0.0'): string {
  return `failed to set up container networking: driver failed programming external connectivity on endpoint ${container.name} (${endpointId(container)}): Bind for ${hostIp}:${port} failed: port is already allocated`;
}

export type StartOutcome =
  | (Applied & { ok: true })
  | { ok: false; error: string; port?: number; world: DockerWorld; events: SimEvent[] };

/**
 * The process starts now. Runs the app's `onStart` (start-up logs, when it listens, whether it is
 * a job that ends). `manual` (a user's start/restart, Compose): `RestartCount` goes back to 0.
 */
export function startContainer(
  world: DockerWorld,
  behaviors: Behaviors,
  id: string,
  manual = true,
): StartOutcome {
  const container = world.containers.find((c) => c.id === id);
  if (!container) return { ok: false, error: `No such container: ${id}`, world, events: [] };
  if (HOLDS_NETWORK.has(container.state.status)) return { ok: true, world, events: [] };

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
        error: portTakenError(container, binding.hostPort, binding.hostIp),
        port: binding.hostPort,
        world,
        events: [{ type: 'port.bind.failed', port: binding.hostPort, container: container.name }],
      };
    }
  }

  const now = world.now;
  const network = container.config.networks[0]?.name ?? 'bridge';
  let current = replace(world, id, (c) => ({
    ...c,
    ipAddress: lowestFreeIp(world, network, id),
    state: {
      ...c.state,
      status: 'running',
      exitCode: 0,
      oomKilled: false,
      pid: pidFor(id, now),
      startedAt: now,
      restartCount: manual ? 0 : c.state.restartCount,
      ...(c.config.healthcheck ? { health: 'starting' as const, failingStreak: 0 } : {}),
    },
    process: {},
  }));

  const started = current.containers.find((c) => c.id === id) as Container;
  const behavior = started.behavior ? behaviors[started.behavior] : undefined;
  if (behavior?.onStart) {
    const pending: { id: string; line: LogLine }[] = [];
    const ctx: AppContext = {
      get world() {
        return current;
      },
      container: started,
      log(text, stream = 'stdout', time = now) {
        pending.push({ id, line: { time, stream, text } });
      },
      request(host, port, req) {
        current = appendLogs(current, pending.splice(0));
        const result = httpRequest(current, behaviors, started, host, port, req);
        current = result.world;
        return result.response;
      },
    };
    const result = behavior.onStart(ctx);
    current = appendLogs(current, pending);
    if (result) {
      current = replace(current, id, (c) => ({
        ...c,
        process: {
          ...(result.readyAfter !== undefined ? { readyAt: now + result.readyAfter } : {}),
          ...(result.exit ? { exit: { at: now + result.exit.after, code: result.exit.code } } : {}),
        },
      }));
    }
  }
  return {
    ok: true,
    world: current,
    events: [{ type: 'container.started', id, name: container.name }],
  };
}

/** The main process ended now with `exitCode`: the container exits and frees its address. */
export function exitContainer(world: DockerWorld, id: string, exitCode: number): Applied {
  const container = world.containers.find((c) => c.id === id);
  if (!container || !HOLDS_NETWORK.has(container.state.status)) return { world, events: [] };
  const next = replace(world, id, (c) => {
    const rest = { ...c, ipAddress: '' };
    delete rest.process;
    return {
      ...rest,
      state: { ...c.state, status: 'exited', exitCode, pid: 0, finishedAt: world.now },
    };
  });
  return { world: next, events: [{ type: 'container.stopped', id, name: container.name }] };
}

export function removeContainer(world: DockerWorld, id: string): Applied {
  const container = world.containers.find((c) => c.id === id);
  if (!container) return { world, events: [] };
  return {
    world: { ...world, containers: world.containers.filter((c) => c.id !== id) },
    events: [{ type: 'container.removed', id, name: container.name }],
  };
}

export function addContainer(world: DockerWorld, container: Container): Applied {
  return {
    world: { ...world, containers: [...world.containers, container] },
    events: [{ type: 'container.created', id: container.id, name: container.name }],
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
