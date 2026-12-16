/**
 * Queries over the world, resolved like the Docker daemon does: by full ID, by name and by a
 * unique ID prefix.
 */
import type { Container, DockerWorld, Image } from './types';

export type Found<T> = { ok: true; value: T } | { ok: false; error: string };

export function findContainer(world: DockerWorld, ref: string): Found<Container> {
  const name = ref.startsWith('/') ? ref.slice(1) : ref;
  const exact = world.containers.find((c) => c.id === ref || c.name === name);
  if (exact) return { ok: true, value: exact };
  if (/^[0-9a-f]+$/.test(ref)) {
    const matches = world.containers.filter((c) => c.id.startsWith(ref));
    if (matches.length === 1 && matches[0]) return { ok: true, value: matches[0] };
    if (matches.length > 1) {
      return {
        ok: false,
        error: `Error response from daemon: multiple IDs found with provided prefix: ${ref}`,
      };
    }
  }
  return { ok: false, error: `Error response from daemon: No such container: ${ref}` };
}

/** `nginx` means `nginx:latest`; also accepts `sha256:<id>` and ID prefixes. */
export function findImage(world: DockerWorld, ref: string): Image | undefined {
  const withTag = ref.includes(':') && !ref.startsWith('sha256:') ? ref : `${ref}:latest`;
  const byTag = world.images.find((img) => img.tags.includes(withTag));
  if (byTag) return byTag;
  const id = ref.startsWith('sha256:') ? ref.slice(7) : ref;
  if (/^[0-9a-f]+$/.test(id)) {
    const matches = world.images.filter((img) => img.id.startsWith(id));
    if (matches.length === 1) return matches[0];
  }
  return undefined;
}

export function imageOf(world: DockerWorld, container: Container): Image | undefined {
  return (
    world.images.find((img) => img.id === container.imageId) ??
    world.retiredImages?.find((img) => img.id === container.imageId)
  );
}

/**
 * Docker's embedded DNS: on a user-defined network, a container resolves other containers by
 * name, by alias (the Compose service) and by short ID. Only on networks they share.
 */
export function resolveHost(
  world: DockerWorld,
  from: Container,
  host: string,
): Container | undefined {
  // Inside a container, localhost is the container itself.
  if (host === 'localhost' || host === '127.0.0.1') return from;
  // An address needs no DNS: it reaches the container that holds it on a network both are on
  // (the default bridge included).
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const mine = new Set(from.config.networks.map((n) => n.name));
    return world.containers.find(
      (c) =>
        c.state.status === 'running' &&
        c.ipAddress === host &&
        c.config.networks.some((n) => mine.has(n.name)),
    );
  }
  // The default bridge network has no DNS: only user-defined networks resolve names. Nor does a
  // network the asking container was moved onto without its names (Compose 5.8.1's move): from
  // there nothing resolves, even names that exist (reference/outputs/act7-net-30, -78).
  const shared = new Set(
    from.config.networks
      .filter((n) => n.dnsNames?.length !== 0)
      .map((n) => n.name)
      .filter((n) => !['bridge', 'host', 'none'].includes(n)),
  );
  return world.containers.find(
    (c) =>
      c.state.status === 'running' &&
      c.config.networks.some(
        (n) =>
          shared.has(n.name) &&
          (n.dnsNames
            ? n.dnsNames.includes(host)
            : c.name === host || n.aliases.includes(host) || c.id.slice(0, 12) === host),
      ),
  );
}

/** Command as Docker shows it: entrypoint + cmd. */
export function commandLine(container: Container): string {
  return [...container.config.entrypoint, ...container.config.cmd].join(' ');
}
