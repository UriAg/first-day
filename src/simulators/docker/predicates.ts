/**
 * Docker predicates for mission conditions (technical design §3.2): pure functions over a
 * `DockerWorld` that return a boolean. They know nothing about the engine; the chapter wraps
 * them with the engine's `world(...)` helper.
 */
import { serviceContainer } from './compose-project';
import type { Container, ContainerStatus, DockerWorld, SimEvent } from './types';

const find = (world: DockerWorld, name: string): Container | undefined =>
  world.containers.find((c) => c.name === name);

export const container = (name: string) => ({
  exists: (world: DockerWorld) => find(world, name) !== undefined,
  hasStatus: (status: ContainerStatus) => (world: DockerWorld) =>
    find(world, name)?.state.status === status,
  isRunning: (world: DockerWorld) => find(world, name)?.state.status === 'running',
  isHealthy: (world: DockerWorld) => find(world, name)?.state.health === 'healthy',
  /** `KEY` set, or `KEY=value` exactly. */
  hasEnv: (entry: string) => (world: DockerWorld) => {
    const env = find(world, name)?.config.env ?? [];
    return entry.includes('=') ? env.includes(entry) : env.some((e) => e.startsWith(`${entry}=`));
  },
  /** Recreated since `before` (a new container with the same name has a new ID). */
  idChangedSince: (before: DockerWorld) => (world: DockerWorld) => {
    const now = find(world, name);
    const then = find(before, name);
    return now !== undefined && then !== undefined && now.id !== then.id;
  },
  /**
   * Restarted in place since `before`: the same container (same ID) started again. `docker
   * restart`, `docker compose restart`, `stop` + `start`: the engine compares state, not commands.
   */
  restartedInPlaceSince: (before: DockerWorld) => (world: DockerWorld) => {
    const now = find(world, name);
    const then = find(before, name);
    return (
      now !== undefined &&
      then !== undefined &&
      now.id === then.id &&
      now.state.startedAt !== then.state.startedAt
    );
  },
  /** Running the image tagged `ref` (`lumen-api:4f2a91c`). */
  runsImage: (ref: string) => (world: DockerWorld) => {
    const c = find(world, name);
    const image = world.images.find((i) => i.tags.includes(ref));
    return c !== undefined && image !== undefined && c.imageId === image.id;
  },
});

const envHas = (c: Container | undefined, entry: string): boolean => {
  const env = c?.config.env ?? [];
  return entry.includes('=') ? env.includes(entry) : env.some((e) => e.startsWith(`${entry}=`));
};

/**
 * A Compose service, found by its container's labels (`com.docker.compose.project` and
 * `com.docker.compose.service`), so a hand-made `docker run --name lumen-api` is not it.
 */
export const composeService = (project: string, service: string) => ({
  exists: (world: DockerWorld) => serviceContainer(world, project, service) !== undefined,
  isRunning: (world: DockerWorld) =>
    serviceContainer(world, project, service)?.state.status === 'running',
  /** `KEY` set, or `KEY=value` exactly, in the container's `Config.Env`. */
  hasEnv: (entry: string) => (world: DockerWorld) =>
    envHas(serviceContainer(world, project, service), entry),
  /** Its container now is another one than in `before` (recreated, or created after an `rm`). */
  recreatedSince: (before: DockerWorld) => (world: DockerWorld) => {
    const now = serviceContainer(world, project, service);
    const then = serviceContainer(before, project, service);
    return now !== undefined && now.id !== then?.id;
  },
  /** The same container as in `before`, started again. */
  restartedInPlaceSince: (before: DockerWorld) => (world: DockerWorld) => {
    const now = serviceContainer(world, project, service);
    const then = serviceContainer(before, project, service);
    return (
      now !== undefined &&
      then !== undefined &&
      now.id === then.id &&
      now.state.startedAt !== then.state.startedAt
    );
  },
  /**
   * "Recreated with the change" (script, Act 2 conventions): running, a different container than
   * in `before`, and `KEY=value` (non-empty value) in its environment.
   */
  recreatedWithEnv: (before: DockerWorld, key: string, value: string) => (world: DockerWorld) => {
    const now = serviceContainer(world, project, service);
    const then = serviceContainer(before, project, service);
    return (
      value !== '' &&
      now !== undefined &&
      now.state.status === 'running' &&
      now.id !== then?.id &&
      envHas(now, `${key}=${value}`)
    );
  },
});

export const image = (ref: string) => ({
  exists: (world: DockerWorld) => world.images.some((i) => i.tags.includes(ref)),
  /** Some container (in any state) was created from it. */
  inUse: (world: DockerWorld) => {
    const found = world.images.find((i) => i.tags.includes(ref));
    return found !== undefined && world.containers.some((c) => c.imageId === found.id);
  },
});

/** A `docker …` command event, for chapters that match commands by meaning. */
export type CommandEvent = Extract<SimEvent, { type: 'command.executed' }>;

/**
 * The docker subcommand and its arguments without global flags: `docker container ls -a` and
 * `docker ps -a` both give `['ps', '-a']`; `docker compose ps` gives `['compose', 'ps']`.
 */
export function dockerArgs(event: CommandEvent): string[] | null {
  if (event.argv[0] !== 'docker') return null;
  const args = event.argv.slice(1);
  const [group, sub, ...rest] = args;
  const aliases: Record<string, Record<string, string>> = {
    container: {
      ls: 'ps',
      list: 'ps',
      inspect: 'inspect',
      logs: 'logs',
      exec: 'exec',
      restart: 'restart',
      stop: 'stop',
      start: 'start',
      rm: 'rm',
      remove: 'rm',
      run: 'run',
    },
    image: { ls: 'images', list: 'images', inspect: 'inspect' },
  };
  const alias = group !== undefined && sub !== undefined ? aliases[group]?.[sub] : undefined;
  if (alias) return [alias, ...rest];
  return args;
}
