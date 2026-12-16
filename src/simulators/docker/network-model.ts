/**
 * The daemon's networks: the predefined ones every daemon has (`bridge`, `host`, `none`, even if
 * the world does not list them), lookups by name or ID, and which containers are endpoints of a
 * network now. A container is an endpoint only while it runs (or is paused): a stopped one keeps
 * the network in its configuration but holds no address, so it does not keep the network from
 * being removed.
 */
import { DEFAULT_BRIDGE, endpointId, ipToNumber, networkModeOf } from './daemon';
import { hexId, shortId } from './format';
import type { Container, ContainerNetwork, DockerWorld, Network } from './types';

/** The `host` network: the container shares the server's network stack. */
export const HOST_NETWORK: Network = {
  id: hexId('network/host'),
  name: 'host',
  driver: 'host',
  created: 0,
  subnet: '',
  gateway: '',
  labels: {},
};

/** The `none` network: only a loopback interface. */
export const NONE_NETWORK: Network = {
  id: hexId('network/none'),
  name: 'none',
  driver: 'null',
  created: 0,
  subnet: '',
  gateway: '',
  labels: {},
};

// A function, not a constant: `DEFAULT_BRIDGE` comes through an import cycle.
const predefined = (): Network[] => [DEFAULT_BRIDGE, HOST_NETWORK, NONE_NETWORK];

/** Names Docker reserves: they cannot be removed. */
export const isPredefined = (name: string): boolean => predefined().some((n) => n.name === name);

/** Every network the daemon has: the world's, plus the predefined ones it does not list. */
export function allNetworks(world: DockerWorld): Network[] {
  return [
    ...world.networks,
    ...predefined().filter((p) => !world.networks.some((n) => n.name === p.name)),
  ];
}

/** A network by name, full ID or unique ID prefix, as the daemon resolves it. */
export function findNetwork(world: DockerWorld, ref: string): Network | undefined {
  const networks = allNetworks(world);
  const exact = networks.find((n) => n.name === ref || n.id === ref);
  if (exact) return exact;
  if (!/^[0-9a-f]+$/.test(ref)) return undefined;
  const matches = networks.filter((n) => n.id.startsWith(ref));
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * The network a container's configuration points to, as the daemon looks it up when it starts
 * the container: a user-defined network by the ID it recorded (so a network removed and created
 * again with the same name is not the same one), a predefined one or an unrecorded one by name.
 * Undefined when that network no longer exists. No entry: the default bridge.
 */
export function configuredNetwork(
  world: DockerWorld,
  entry: ContainerNetwork | undefined,
): Network | undefined {
  if (!entry) return DEFAULT_BRIDGE;
  const networks = allNetworks(world);
  if (entry.id !== undefined && !isPredefined(entry.name)) {
    return networks.find((n) => n.id === entry.id);
  }
  return networks.find((n) => n.name === entry.name);
}

/**
 * What a container's network configuration says, for whoever reads the world (the engine's
 * conditions, the Map): the network it is configured on (`name`), whether that network still
 * exists, and whether the container is an endpoint of it now (running or paused). A stopped
 * container keeps its configuration but holds no endpoint.
 */
export function networkStatusOf(
  world: DockerWorld,
  container: Container,
): {
  name: string;
  id?: string;
  exists: boolean;
  attached: boolean;
  /** `HostConfig.NetworkMode`: the network it was created for. */
  mode: string;
  /** That network exists: otherwise the container cannot start. */
  modeExists: boolean;
  /** The names the embedded DNS answers for it there besides its own (Compose's aliases). */
  aliases: string[];
  /** Its endpoint registers names in the embedded DNS (false after Compose 5.8.1's move). */
  named: boolean;
} {
  const entry = container.config.networks[0];
  const mode = networkModeOf(container.config);
  const network = configuredNetwork(world, entry);
  const attached =
    network !== undefined &&
    (container.state.status === 'running' || container.state.status === 'paused') &&
    container.ipAddress !== '';
  const id = entry?.id ?? network?.id;
  return {
    name: entry?.name ?? 'bridge',
    ...(id !== undefined ? { id } : {}),
    exists: network !== undefined,
    attached,
    mode,
    modeExists: findNetwork(world, mode) !== undefined,
    aliases: entry?.aliases ?? [],
    named: entry?.dnsNames?.length !== 0,
  };
}

/**
 * The containers that are endpoints of the network now (running or paused), in the order of
 * their addresses (the daemon's own order varies; see docs/architecture/simplifications.md).
 */
export function endpointsOf(world: DockerWorld, name: string): Container[] {
  return world.containers
    .filter(
      (c) =>
        (c.state.status === 'running' || c.state.status === 'paused') &&
        c.ipAddress !== '' &&
        c.config.networks[0]?.name === name,
    )
    .sort((a, b) => ipToNumber(a.ipAddress) - ipToNumber(b.ipAddress));
}

/** The daemon's error when a network still has endpoints (act7-10). */
export function activeEndpointsError(world: DockerWorld, network: Network): string | undefined {
  const endpoints = endpointsOf(world, network.name);
  if (endpoints.length === 0) return undefined;
  const list = endpoints.map((c) => `name:"${c.name}" id:"${shortId(endpointId(c))}"`).join(', ');
  return `error while removing network: network ${network.name} has active endpoints (${list})`;
}
