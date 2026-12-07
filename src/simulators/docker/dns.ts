/**
 * Name resolution inside containers, as Docker sets it up:
 * - On a user-defined network (Compose's `<project>_default`, `docker run --network <net>`), the
 *   daemon's embedded DNS answers at `127.0.0.11`: container names, network aliases (Compose
 *   adds the service name) and short IDs of the running containers on that network. Nothing on
 *   other networks.
 * - On the default `bridge` there is no embedded DNS: the container gets the host's resolvers,
 *   which know nothing about containers (`recos` is `NXDOMAIN`, act7-14).
 * - `localhost` is the container itself (its `/etc/hosts`).
 * Names of the internet (with a dot) are outside the simulation: callers answer honestly.
 */
import { hostOf } from './memory';
import { isPredefined } from './network-model';
import type { Container, DockerWorld, SimEvent } from './types';
import { resolveHost } from './world';

/** Where the embedded DNS listens inside every container on a user-defined network. */
export const EMBEDDED_DNS = '127.0.0.11';

/** Docker's fallback when the host has no usable DNS server (Docker's networking docs). */
export const FALLBACK_NAMESERVERS = ['8.8.8.8', '8.8.4.4'];

export const isIPv4 = (text: string): boolean =>
  /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(text);

/** The network a container's lookups go through (its first one). */
export const networkOfContainer = (c: Container): string => c.config.networks[0]?.name ?? 'bridge';

/** The container has Docker's embedded DNS: it is on a user-defined network. */
export const hasEmbeddedDns = (c: Container): boolean => !isPredefined(networkOfContainer(c));

/** The DNS server in the container's `/etc/resolv.conf`. */
export function nameserverOf(world: DockerWorld, c: Container): string {
  if (hasEmbeddedDns(c)) return EMBEDDED_DNS;
  return hostOf(world).nameservers?.[0] ?? FALLBACK_NAMESERVERS[0] ?? '';
}

export type Lookup =
  | { kind: 'found'; ip: string; container: Container }
  /** Nobody answers for the name (`NXDOMAIN`). */
  | { kind: 'missing' }
  /** A name the simulation cannot answer for (the internet, `<name>.<network>`, …). */
  | { kind: 'outside' };

/**
 * What a name resolves to from inside `from`, by DNS (not `/etc/hosts`): `localhost` and IP
 * addresses are the caller's business.
 */
export function lookupName(world: DockerWorld, from: Container, name: string): Lookup {
  if (name.includes('.') || name.includes(':')) return { kind: 'outside' };
  if (!hasEmbeddedDns(from)) return { kind: 'missing' };
  const target = resolveHost(world, from, name);
  return target && target.ipAddress
    ? { kind: 'found', ip: target.ipAddress, container: target }
    : { kind: 'missing' };
}

/** The event of a lookup a user's program made (getent, nslookup, wget, curl). */
export function lookupEvent(from: Container, name: string, result: Lookup): SimEvent {
  return {
    type: 'dns.lookup',
    from: from.name,
    name,
    network: networkOfContainer(from),
    ok: result.kind === 'found',
    ...(result.kind === 'found' ? { to: result.container.name, ip: result.ip } : {}),
  };
}
