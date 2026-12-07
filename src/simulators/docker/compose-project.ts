/**
 * A Compose project as `up` sees it: the compose file with `.env` interpolated **now**, one
 * service model per service, its configuration hash, and the container each one would create.
 *
 * The hash is what makes `up -d` recreate only what changed: it is stored in the container's
 * `com.docker.compose.config-hash` label when the container is created, and compared with the
 * hash of the current file + `.env` on every `up`. A container never re-reads its configuration.
 */
import { DEFAULT_BRIDGE, behaviorFor } from './daemon';
import {
  asList,
  asMap,
  interpolateAll,
  normalizeService,
  parseYaml,
  projectVars,
  type Yaml,
  type YamlMap,
} from './compose';
import { resolveCompose, type ComposeOptions } from './commands';
import { hexId } from './format';
import type { CommandEnv, Out } from './output';
import { composeWarning } from './logrus';
import type { Container, DockerWorld, Healthcheck, Mount, Network, PortBinding } from './types';
import { findImage } from './world';

/** The Compose version this world runs (reference/outputs/01-versions.txt). */
export const COMPOSE_VERSION = '5.8.1';
/** The Docker Engine version this world runs. */
export const ENGINE_VERSION = '29.10.1';
/** Build of the engine (fictional, same style as the real ones). */
export const ENGINE_BUILD = 'b0d7e6f';

export interface ServiceModel {
  name: string;
  /** Normalized, interpolated configuration (as `docker compose config` prints it). */
  config: YamlMap;
  hash: string;
  dependsOn: string[];
  containerName: string;
}

export interface ComposeProject {
  name: string;
  dir: string;
  file: string;
  /** In the file's order. */
  services: ServiceModel[];
  volumes: string[];
}

/** Keys that do not change the container, so Compose leaves them out of the hash. */
const NOT_HASHED = ['build', 'pull_policy', 'scale', 'depends_on', 'profiles'];

/**
 * A deterministic digest of a service's configuration. Compose uses the SHA-256 of the service's
 * JSON; this is another 64-hex digest of the same content: it changes exactly when the
 * configuration does (see docs/architecture/simplifications.md).
 */
export function serviceConfigHash(config: YamlMap): string {
  const hashed = Object.fromEntries(
    Object.entries(config).filter(([k]) => !NOT_HASHED.includes(k)),
  );
  return hexId(`compose-config-hash/${JSON.stringify(hashed)}`);
}

/**
 * Builds the services of a compose file with these variables (`.env` + shell). Exported so a
 * chapter's snapshot labels its containers with the same hash `up` will compute.
 */
export function composeServices(
  project: string,
  content: string,
  vars: Record<string, string>,
  dir: string,
  missing = new Set<string>(),
): { services: ServiceModel[]; volumes: string[] } {
  const raw = asMap(interpolateAll(parseYaml(content), vars, missing));
  const services = Object.entries(asMap(raw.services)).map(([name, value]) => {
    const config = normalizeService(asMap(value), dir);
    const deps = Object.keys(asMap(config.depends_on));
    const containerName =
      typeof config.container_name === 'string' ? config.container_name : `${project}-${name}-1`;
    return { name, config, hash: serviceConfigHash(config), dependsOn: deps, containerName };
  });
  return { services, volumes: Object.keys(asMap(raw.volumes)) };
}

/**
 * The project for commands that need the file (`up`): errors already written to `out` when it
 * cannot be read. Unset variables get Compose's warning.
 */
export function loadProject(
  env: CommandEnv,
  options: ComposeOptions,
  out: Out,
): ComposeProject | undefined {
  const resolved = resolveCompose(env, options, out);
  if (!resolved) return undefined;
  if (!resolved.file) {
    out.err('no configuration file provided: not found\n');
    return undefined;
  }
  const missing = new Set<string>();
  const { services, volumes } = composeServices(
    resolved.project,
    resolved.file.content,
    projectVars(env, resolved.dir, options.envFiles),
    resolved.dir,
    missing,
  );
  for (const name of missing)
    composeWarning(env, out, `The "${name}" variable is not set. Defaulting to a blank string.`);
  return { name: resolved.project, dir: resolved.dir, file: resolved.file.path, services, volumes };
}

/** Services in dependency order (dependencies first), keeping the file's order otherwise. */
export function dependencyOrder(services: ServiceModel[]): ServiceModel[] {
  const done: ServiceModel[] = [];
  const pending = [...services];
  while (pending.length) {
    const ready = pending.filter((s) =>
      s.dependsOn.every(
        (d) => done.some((x) => x.name === d) || !services.some((x) => x.name === d),
      ),
    );
    // A dependency cycle: Compose refuses it; here the rest just goes in file order.
    const batch = ready.length ? ready : pending;
    for (const s of batch) pending.splice(pending.indexOf(s), 1);
    done.push(...batch);
  }
  return done;
}

/** The services and, transitively, what they depend on. */
export function withDependencies(services: ServiceModel[], names: string[]): Set<string> {
  const result = new Set<string>();
  const visit = (name: string) => {
    if (result.has(name)) return;
    result.add(name);
    for (const d of services.find((s) => s.name === name)?.dependsOn ?? []) visit(d);
  };
  names.forEach(visit);
  return result;
}

export const projectOf = (c: Container) => c.config.labels['com.docker.compose.project'];
export const serviceOf = (c: Container) => c.config.labels['com.docker.compose.service'] ?? '';

/** The container Compose created for this service (the newest, if there were several). */
export function serviceContainer(
  world: DockerWorld,
  project: string,
  service: string,
): Container | undefined {
  return world.containers
    .filter((c) => projectOf(c) === project && serviceOf(c) === service)
    .sort((a, b) => b.created - a.created)[0];
}

/** Go duration (`30s`, `1m30s`, `500ms`) → nanoseconds. */
function nanos(value: Yaml | undefined, fallback: number): number {
  if (typeof value !== 'string') return fallback;
  const units: Record<string, number> = { ns: 1, us: 1e3, ms: 1e6, s: 1e9, m: 60e9, h: 3600e9 };
  let total = 0;
  let matched = false;
  for (const [, num, unit] of value.matchAll(/(\d+(?:\.\d+)?)(ns|us|ms|s|m|h)/g)) {
    total += Number(num) * (units[unit ?? 's'] ?? 0);
    matched = true;
  }
  return matched ? total : fallback;
}

const words = (value: Yaml | undefined): string[] | undefined =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value === 'string'
      ? value.split(/\s+/)
      : undefined;

export type ContainerSpec = Omit<Container, 'id' | 'created' | 'state' | 'logs' | 'ipAddress'>;

/** The container Compose would create for a service now, or why it cannot. */
export function containerSpec(
  world: DockerWorld,
  project: ComposeProject,
  service: ServiceModel,
): { ok: true; spec: ContainerSpec } | { ok: false; error: string } {
  const { config } = service;
  const ref = typeof config.image === 'string' ? config.image : '';
  const image = findImage(world, ref);
  if (!image) {
    return {
      ok: false,
      error: `simulador: la imagen ${ref || `de ${service.name}`} no está en el servidor y Compose todavía no puede descargarla ni construirla en este escenario\n`,
    };
  }
  const env = new Map<string, string>();
  for (const [key, value] of Object.entries(asMap(config.environment))) {
    if (value !== null) env.set(key, String(value));
  }
  const imageEnv = image.config.env.filter((pair) => !env.has(pair.split('=')[0] ?? ''));
  const cmd = words(config.command) ?? image.config.cmd;
  const entrypoint = words(config.entrypoint) ?? image.config.entrypoint;

  const ports: PortBinding[] = asList(config.ports).map((p) => {
    const port = asMap(p);
    return {
      hostIp: '0.0.0.0',
      hostPort: Number(port.published),
      containerPort: Number(port.target),
      protocol: port.protocol === 'udp' ? 'udp' : 'tcp',
    };
  });
  const exposed = [...image.config.exposedPorts];
  for (const p of ports) {
    const key = `${p.containerPort}/${p.protocol}`;
    if (!exposed.includes(key)) exposed.push(key);
  }
  // Compose asks for `rw`/`ro` explicitly (act6-06). A volume without a source is anonymous:
  // the daemon names it when it creates the container.
  const mounts: Mount[] = asList(config.volumes).flatMap((v): Mount[] => {
    const volume = asMap(v);
    const bind = volume.type === 'bind';
    const readOnly = volume.read_only === 'true' || volume.read_only === 'True';
    if (!bind && (volume.source === undefined || volume.source === null || volume.source === '')) {
      return [];
    }
    return [
      {
        type: bind ? 'bind' : 'volume',
        name: bind ? String(volume.source) : `${project.name}_${String(volume.source)}`,
        destination: String(volume.target),
        readOnly,
        mode: readOnly ? 'ro' : 'rw',
      },
    ];
  });
  const restart = typeof config.restart === 'string' ? config.restart : 'no';
  const [policy = 'no', retries = '0'] = restart.split(':');
  const hc = asMap(config.healthcheck);
  const test = words(hc.test);
  const healthcheck: Healthcheck | undefined =
    test && test[0] !== 'NONE'
      ? {
          test,
          interval: nanos(hc.interval, 30e9),
          timeout: nanos(hc.timeout, 30e9),
          retries: typeof hc.retries === 'number' ? hc.retries : 3,
        }
      : undefined;
  const behavior = behaviorFor(image, cmd);
  const logging = asMap(config.logging);
  const logOptions = asMap(logging.options);
  const logConfig =
    config.logging === undefined
      ? undefined
      : {
          type: typeof logging.driver === 'string' ? logging.driver : 'json-file',
          config: Object.fromEntries(Object.entries(logOptions).map(([k, v]) => [k, String(v)])),
        };

  const spec: ContainerSpec = {
    name: service.containerName,
    image: ref,
    imageId: image.id,
    config: {
      env: [
        ...[...env].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`),
        ...imageEnv,
      ],
      cmd,
      entrypoint,
      workingDir:
        typeof config.working_dir === 'string' ? config.working_dir : image.config.workingDir,
      user: typeof config.user === 'string' ? config.user : image.config.user,
      labels: {
        ...image.config.labels,
        'com.docker.compose.config-hash': service.hash,
        'com.docker.compose.container-number': '1',
        'com.docker.compose.depends_on': service.dependsOn
          .map((d) => `${d}:service_started:false`)
          .join(','),
        'com.docker.compose.image': `sha256:${image.id}`,
        'com.docker.compose.oneoff': 'False',
        'com.docker.compose.project': project.name,
        'com.docker.compose.project.config_files': project.file,
        'com.docker.compose.project.working_dir': project.dir,
        'com.docker.compose.service': service.name,
        'com.docker.compose.version': COMPOSE_VERSION,
      },
      exposedPorts: exposed,
      ports,
      mounts,
      restartPolicy: {
        name: (['no', 'always', 'unless-stopped', 'on-failure'].includes(policy)
          ? policy
          : 'no') as ContainerSpec['config']['restartPolicy']['name'],
        maximumRetryCount: Number(retries) || 0,
      },
      memoryLimit: typeof config.mem_limit === 'string' ? Number(config.mem_limit) || 0 : 0,
      ...(healthcheck ? { healthcheck } : {}),
      networks: [
        { name: `${project.name}_default`, aliases: [service.containerName, service.name] },
      ],
      ...(logConfig ? { logConfig } : {}),
    },
    ...(behavior ? { behavior } : {}),
  };
  return { ok: true, spec };
}

/** The project's default network, as Compose creates it (next free 172.x.0.0/16). */
export function projectNetwork(world: DockerWorld, project: string): Network {
  const used = new Set([DEFAULT_BRIDGE, ...world.networks].map((n) => n.subnet));
  let second = 18;
  while (used.has(`172.${second}.0.0/16`) && second < 31) second++;
  return {
    id: hexId(`network/${project}_default/${world.now}`),
    name: `${project}_default`,
    driver: 'bridge',
    created: world.now,
    subnet: `172.${second}.0.0/16`,
    gateway: `172.${second}.0.1`,
    labels: {
      'com.docker.compose.network': 'default',
      'com.docker.compose.project': project,
      'com.docker.compose.version': COMPOSE_VERSION,
    },
  };
}
