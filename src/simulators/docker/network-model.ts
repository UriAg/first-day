/**
 * The daemon's networks: the predefined ones every daemon has (`bridge`, `host`, `none`, even if
 * the world does not list them), lookups by name or ID, and which containers are endpoints of a
 * network now. A container is an endpoint only while it runs (or is paused): a stopped one keeps
 * the network in its configuration but holds no address, so it does not keep the network from
 * being removed.
 */
import { DEFAULT_BRIDGE, endpointId, ipToNumber } from './daemon';
import { hexId, shortId } from './format';
import type { Container, DockerWorld, Network } from './types';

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
