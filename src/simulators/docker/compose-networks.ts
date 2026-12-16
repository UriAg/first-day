/**
 * What `docker compose up` decides about a project's networks before it touches anything, as
 * Compose v5.8.1's reconciliation does it (`pkg/compose/observed_state.go`, `reconcile.go`,
 * `create.go`):
 *
 * - **Observed:** the networks labelled with the project, grouped by their
 *   `com.docker.compose.network` key. A key with none is looked up by the file's name (a network
 *   nobody's Compose labelled for this project: it is reused untouched).
 * - **Selected:** among a key's networks sorted by name, the one with the file's name, or else the
 *   first. The others are left alone, with a warning on every `up`.
 * - **Reconciled:** a key with no network gets one created. A selected network whose
 *   `com.docker.compose.config-hash` is missing or equal to the file's is used as it is. One whose
 *   hash differs (a rename: the name is part of the hash) is recreated: the containers of the
 *   plan's services that use it are stopped and moved onto the new network, keeping their IDs but
 *   not their aliases, and the old network is removed (`runRenamePlan` in `compose-lifecycle.ts`;
 *   act7-net-*, D223).
 * - **Mismatch:** a container (whatever its state) not connected to the selected network is
 *   recreated; so is one that names the file's network when that network does not exist. Its
 *   `NetworkMode` and its aliases do not count (act7-net-08, -19, -74).
 */
import { simulatorMessage } from '../shell';
import { networkConfigHash, projectOf, serviceOf, type ComposeProject } from './compose-project';
import type { ProjectNetwork, ServiceModel } from './compose-project';
import { activeEndpointsError, allNetworks } from './network-model';
import type { Container, DockerWorld, Network } from './types';

/** A live network Compose found for a key, and the config hash it compares. */
export interface ObservedNetwork {
  network: Network;
  /** Empty when the network has none, or when it is not this project's (reused untouched). */
  configHash: string;
}

export interface NetworkResolution {
  /** Key → the network selected for it. A key missing here has no network yet. */
  selected: Map<string, ObservedNetwork>;
  /** `warnUnmanagedNetworks`: the file's name found on a network this project did not create. */
  unmanaged: string[];
  /** `resolveObserved`: the other networks that carry a key's label. */
  leftovers: string[];
}

const NETWORK_LABEL = 'com.docker.compose.network';
const PROJECT_LABEL = 'com.docker.compose.project';
const HASH_LABEL = 'com.docker.compose.config-hash';

const byKey = (a: ProjectNetwork, b: ProjectNetwork) =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : 0;

/**
 * The networks Compose finds for the file's `networks` (those the plan's services use), or the
 * error that stops the command first: an external network that does not exist.
 */
export function resolveNetworks(
  world: DockerWorld,
  project: ComposeProject,
  networks: ProjectNetwork[],
): ({ ok: true } & NetworkResolution) | { ok: false; error: string } {
  const sorted = [...networks].sort(byKey);
  const live = allNetworks(world);
  const named = (name: string) => live.find((n) => n.name === name || n.id === name);
  const selected = new Map<string, ObservedNetwork>();

  // `checkExternalNetworks`: by exact name or ID, before anything else.
  for (const n of sorted.filter((x) => x.external)) {
    const found = named(n.name);
    if (!found) {
      return {
        ok: false,
        error: `network ${n.name} declared as external, but could not be found\n`,
      };
    }
    selected.set(n.key, { network: found, configHash: '' });
  }

  const unmanaged: string[] = [];
  const leftovers: string[] = [];
  for (const n of sorted.filter((x) => !x.external)) {
    // `collectObservedNetworksAndVolumes`: the project filter, grouped by key.
    let observed: ObservedNetwork[] = world.networks
      .filter((x) => x.labels[PROJECT_LABEL] === project.name && x.labels[NETWORK_LABEL] === n.key)
      .map((x) => ({ network: x, configHash: x.labels[HASH_LABEL] ?? '' }));
    if (observed.length === 0) {
      // `discoverUnmanagedNetworks`: the file's name, on a network without this project's label
      // for the key. Its hash counts only if it is this project's (`ownedConfigHash`).
      const found = named(n.name);
      if (found && found.name === n.name) {
        observed = [
          {
            network: found,
            configHash:
              found.labels[PROJECT_LABEL] === project.name ? (found.labels[HASH_LABEL] ?? '') : '',
          },
        ];
      }
    }
    if (observed.length === 0) continue;
    // `selectNetwork`: sorted by name; the file's name wins.
    const byName = [...observed].sort((a, b) =>
      a.network.name < b.network.name ? -1 : a.network.name > b.network.name ? 1 : 0,
    );
    const chosen = byName.find((o) => o.network.name === n.name) ?? byName[0];
    if (!chosen) continue;
    selected.set(n.key, chosen);
    const owner = chosen.network.labels[PROJECT_LABEL] ?? '';
    if (owner === '') {
      unmanaged.push(
        `a network with name ${n.name} exists but was not created by compose.\nSet \`external: true\` to use an existing network`,
      );
    } else if (owner !== project.name) {
      unmanaged.push(
        `a network with name ${n.name} exists but was not created for project "${project.name}".\nSet \`external: true\` to use an existing network`,
      );
    }
    for (const other of byName.filter((o) => o.network.name !== chosen.network.name)) {
      leftovers.push(
        `network "${other.network.name}" (id ${other.network.id}) carries the compose label "${n.key}" but does not match the compose file (using "${chosen.network.name}"); it is left untouched — remove it manually if it is no longer needed`,
      );
    }
  }
  return { ok: true, selected, unmanaged, leftovers };
}

/** A diverged network Compose recreates, and the containers it moves onto the new one. */
export interface NetworkRecreation {
  key: string;
  /** The live network selected for the key. */
  from: Network;
  /** The file's network. */
  to: ProjectNetwork;
  /** Another name: the new network is created first, and the old one removed at the end. */
  rename: boolean;
  /** The containers of the plan's services that use the key, by service name. */
  containers: Container[];
}

export interface NetworkPlan {
  /** Keys with no network: created. */
  creates: ProjectNetwork[];
  recreates: NetworkRecreation[];
  /** Compose's warnings while it plans (a diverged network held by services outside the plan). */
  warnings: string[];
}

/** The project's containers of a service (one-off containers aside). */
const containersOf = (world: DockerWorld, project: string, service: string): Container[] =>
  world.containers
    .filter(
      (c) =>
        projectOf(c) === project &&
        serviceOf(c) === service &&
        c.config.labels['com.docker.compose.oneoff'] !== 'True',
    )
    .sort((a, b) => (a.name < b.name ? -1 : 1));

/**
 * `reconcileNetworks`: what happens to each network the plan's services (`enabled`) use. Or the
 * simulator's honest message for what it does not model: a recreation that would disconnect a
 * container from a network it is not on (the daemon would refuse in the middle of the plan), or
 * remove a same-name network that something outside the plan still holds.
 */
export function planNetworks(
  world: DockerWorld,
  project: ComposeProject,
  networks: ProjectNetwork[],
  resolution: NetworkResolution,
  enabled: ServiceModel[],
): ({ ok: true } & NetworkPlan) | { ok: false; error: string } {
  const creates: ProjectNetwork[] = [];
  const recreates: NetworkRecreation[] = [];
  const warnings: string[] = [];
  for (const n of [...networks].sort(byKey)) {
    if (n.external) continue;
    const observed = resolution.selected.get(n.key);
    if (!observed) {
      creates.push(n);
      continue;
    }
    if (observed.configHash === '' || observed.configHash === networkConfigHash(n.name)) continue;
    const from = observed.network;
    const rename = from.name !== n.name;
    if (!rename) {
      // `heldOutsideSelection`: services of the file outside the plan that have a container.
      const held = project.services
        .filter((s) => s.network === n.key && !enabled.includes(s))
        .filter((s) => containersOf(world, project.name, s.name).length > 0)
        .map((s) => s.name)
        .sort();
      if (held.length) {
        warnings.push(
          `network "${n.name}" config has changed but it is still used by ${held.join(', ')}, outside the current service selection: not recreated. Run the command on the whole project to apply the change`,
        );
        continue;
      }
    }
    // `networkConsumers(project.Services)`: the plan's services, sorted by name.
    const consumers = enabled
      .filter((s) => s.network === n.key)
      .map((s) => s.name)
      .sort();
    const containers = consumers.flatMap((s) => containersOf(world, project.name, s));
    const elsewhere = containers.find(
      (c) => !c.config.networks.some((e) => e.name === from.name && (e.id ?? from.id) === from.id),
    );
    if (elsewhere) {
      return {
        ok: false,
        error: simulatorMessage(
          `${elsewhere.name} no está en la red ${from.name}, la que Compose recrearía: ese caso todavía no está disponible en este escenario`,
        ),
      };
    }
    if (!rename) {
      const others = world.containers.filter((c) => !containers.includes(c));
      if (activeEndpointsError({ ...world, containers: others }, from)) {
        return {
          ok: false,
          error: simulatorMessage(
            `la red ${from.name} cambió de configuración y otros contenedores la usan: recrearla así todavía no está disponible en este escenario`,
          ),
        };
      }
    }
    recreates.push({ key: n.key, from, to: n, rename, containers });
  }
  return { ok: true, creates, recreates, warnings };
}

/**
 * `hasNetworkMismatch`: the container, whatever its state, is not connected to the network
 * selected for its service's key (by ID; an entry that never recorded one, by name). With no
 * network for the key, a container that names the file's network refers to one that was
 * removed. External networks compare the same way.
 */
export function hasNetworkMismatch(
  world: DockerWorld,
  project: ComposeProject,
  resolution: NetworkResolution,
  service: ServiceModel,
  container: Container,
): boolean {
  const live = allNetworks(world);
  const idOf = (entry: Container['config']['networks'][number]) =>
    entry.id ?? live.find((n) => n.name === entry.name)?.id;
  const observed = resolution.selected.get(service.network);
  if (!observed) {
    const desired = project.networks.find((n) => n.key === service.network);
    return (
      desired !== undefined &&
      !desired.external &&
      container.config.networks.some((e) => e.name === desired.name && idOf(e) !== undefined)
    );
  }
  const target = observed.network;
  return !container.config.networks.some((e) => {
    const id = idOf(e);
    return id === target.id || (id === undefined && e.name === target.name);
  });
}
