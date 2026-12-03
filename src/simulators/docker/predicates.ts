/**
 * Docker predicates for mission conditions (technical design §3.2): pure functions over a
 * `DockerWorld` that return a boolean. They know nothing about the engine; the chapter wraps
 * them with the engine's `world(...)` helper.
 */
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
  /** Running the image tagged `ref` (`lumen-api:4f2a91c`). */
  runsImage: (ref: string) => (world: DockerWorld) => {
    const c = find(world, name);
    const image = world.images.find((i) => i.tags.includes(ref));
    return c !== undefined && image !== undefined && c.imageId === image.id;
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
    container: { ls: 'ps', list: 'ps', inspect: 'inspect', logs: 'logs', exec: 'exec' },
    image: { ls: 'images', list: 'images', inspect: 'inspect' },
  };
  const alias = group !== undefined && sub !== undefined ? aliases[group]?.[sub] : undefined;
  if (alias) return [alias, ...rest];
  return args;
}
