/**
 * Redis, as far as the chapters need it: servers that keep plain lists, the client the apps use
 * (`ctx.redis`) and `redis-cli` inside a container. A server is a container whose app declares
 * `datastore: 'redis'`; its data lives in the world, by the volume mounted at `/data` (Redis
 * saves there, so it survives a recreation) or by the container when it has no volume.
 */
import { simulatorMessage } from '../shell';
import type { Behaviors, Container, DockerWorld, RedisClient } from './types';
import { resolveHost } from './world';

export const REDIS_PORT = 6379;

/** Where a Redis container keeps its data in `world.redis`. */
export function storeKey(container: Container): string {
  const volume = container.config.mounts.find((m) => m.destination === '/data');
  return volume ? volume.name : `container:${container.id}`;
}

/** Whether `target` answers Redis on `port` right now. */
export function servesRedis(
  world: DockerWorld,
  behaviors: Behaviors,
  target: Container,
  port: number,
): boolean {
  const behavior = target.behavior ? behaviors[target.behavior] : undefined;
  const ready = target.process?.readyAt === undefined || world.now >= target.process.readyAt;
  return (
    target.state.status === 'running' &&
    behavior?.datastore === 'redis' &&
    (behavior.listens ?? [REDIS_PORT]).includes(port) &&
    ready
  );
}

/** A Redis glob (`*`, `?`, `[abc]`, `\x`) as a regular expression. */
function globRegex(pattern: string): RegExp {
  let source = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i] ?? '';
    if (ch === '*') source += '.*';
    else if (ch === '?') source += '.';
    else if (ch === '\\' && i + 1 < pattern.length) source += `\\${pattern[++i] ?? ''}`;
    else if (ch === '[') {
      const end = pattern.indexOf(']', i + 1);
      if (end === -1) source += '\\[';
      else {
        const body = pattern.slice(i + 1, end).replace(/\\/g, '\\\\');
        source += `[${body.startsWith('^') ? `^${body.slice(1)}` : body}]`;
        i = end;
      }
    } else source += ch.replace(/[.+^${}()|\\/]/g, '\\$&');
  }
  return new RegExp(`^${source}$`, 's');
}

/**
 * A client on one store. It reads and writes through `get`/`set`, so every change is part of
 * the caller's current world at once.
 */
export function redisClient(
  get: () => DockerWorld,
  set: (world: DockerWorld) => void,
  key: string,
): RedisClient {
  const data = (): Record<string, string[]> => get().redis?.[key] ?? {};
  const write = (next: Record<string, string[]>) => {
    const world = get();
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v.length > 0));
    set({ ...world, redis: { ...(world.redis ?? {}), [key]: clean } });
  };
  return {
    llen: (list) => data()[list]?.length ?? 0,
    rpush(list, ...values) {
      const items = [...(data()[list] ?? []), ...values];
      write({ ...data(), [list]: items });
      return items.length;
    },
    lpop(list, count = 1) {
      const items = data()[list] ?? [];
      const taken = items.slice(0, Math.max(0, count));
      if (taken.length) write({ ...data(), [list]: items.slice(taken.length) });
      return taken;
    },
    lrange(list, start, stop) {
      const items = data()[list] ?? [];
      const n = items.length;
      const from = start < 0 ? Math.max(0, n + start) : start;
      const to = stop < 0 ? n + stop : Math.min(stop, n - 1);
      return from > to ? [] : items.slice(from, to + 1);
    },
    del(...lists) {
      const current = data();
      const removed = [...new Set(lists)].filter((list) => current[list]).length;
      if (removed)
        write(Object.fromEntries(Object.entries(current).filter(([k]) => !lists.includes(k))));
      return removed;
    },
    keys(pattern) {
      const regex = globRegex(pattern);
      return Object.keys(data())
        .filter((k) => regex.test(k))
        .sort();
    },
  };
}

/** A client of the Redis server at `host:port`, seen from `from` (Docker DNS), or null. */
export function connectRedis(
  get: () => DockerWorld,
  set: (world: DockerWorld) => void,
  behaviors: Behaviors,
  from: Container,
  host: string,
  port = REDIS_PORT,
): RedisClient | null {
  const target = resolveHost(get(), from, host);
  if (!target || !servesRedis(get(), behaviors, target, port)) return null;
  return redisClient(get, set, storeKey(target));
}

/**
 * Applies Redis commands to the store of the container `name` (for building snapshots): the
 * same client the apps use. Returns the new world.
 */
export function withRedis(
  world: DockerWorld,
  name: string,
  apply: (client: RedisClient) => void,
): DockerWorld {
  const target = world.containers.find((c) => c.name === name);
  if (!target) throw new Error(`no container ${name}`);
  let current = world;
  apply(
    redisClient(
      () => current,
      (w) => {
        current = w;
      },
      storeKey(target),
    ),
  );
  return current;
}

// --- redis-cli ---

type Reply =
  | { kind: 'status'; text: string }
  | { kind: 'bulk'; text: string }
  | { kind: 'integer'; value: number }
  | { kind: 'array'; items: string[] }
  | { kind: 'error'; text: string };

const quote = (text: string) => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** How redis-cli prints a reply: with a terminal, typed (`(integer) 3`); without one, raw. */
function formatReply(reply: Reply, tty: boolean): string {
  switch (reply.kind) {
    case 'status':
      return `${reply.text}\n`;
    case 'bulk':
      return tty ? `${quote(reply.text)}\n` : `${reply.text}\n`;
    case 'integer':
      return tty ? `(integer) ${reply.value}\n` : `${reply.value}\n`;
    case 'error':
      return tty ? `(error) ${reply.text}\n` : `${reply.text}\n`;
    case 'array':
      if (!tty) return reply.items.map((i) => `${i}\n`).join('');
      if (reply.items.length === 0) return '(empty array)\n';
      return reply.items.map((item, i) => `${i + 1}) ${quote(item)}\n`).join('');
  }
}

const arity = (name: string): Reply => ({
  kind: 'error',
  text: `ERR wrong number of arguments for '${name}' command`,
});

export interface CliResult {
  world: DockerWorld;
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * `redis-cli [-h host] [-p port] COMMAND [ARG...]` run inside `from`. Commands: PING, LLEN and
 * KEYS (any case). `tty`: its stdout is a terminal (`docker exec -t`, an `-it` shell).
 */
export function redisCli(
  world: DockerWorld,
  behaviors: Behaviors,
  from: Container,
  args: string[],
  tty: boolean,
): CliResult {
  const done = (stdout: string, stderr = '', exitCode = 0): CliResult => ({
    world: current,
    stdout,
    stderr,
    exitCode,
  });
  let current = world;
  let host = '127.0.0.1';
  let port = REDIS_PORT;
  let i = 0;
  for (; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '-h') host = args[++i] ?? '';
    else if (arg === '-p') port = Number(args[++i]);
    else if (arg.startsWith('-')) {
      return done(
        '',
        simulatorMessage(
          `redis-cli ${arg} todavía no está disponible: probá con -h, -p o sin opciones`,
        ),
        1,
      );
    } else break;
  }
  const words = args.slice(i);
  const self = current.containers.find((c) => c.id === from.id) ?? from;
  const target = resolveHost(current, self, host);
  if (words.length === 0) {
    const lists = target ? Object.keys(current.redis?.[storeKey(target)] ?? {}).sort() : [];
    return done(
      '',
      simulatorMessage(
        `redis-cli interactivo todavía no está disponible: probá docker exec ${from.name} redis-cli llen ${lists[0] ?? '<clave>'}`,
      ),
      1,
    );
  }
  if (!target) {
    return done(
      '',
      `Could not connect to Redis at ${host}:${port}: Name or service not known\n`,
      1,
    );
  }
  if (!servesRedis(current, behaviors, target, port)) {
    return done('', `Could not connect to Redis at ${host}:${port}: Connection refused\n`, 1);
  }
  const client = redisClient(
    () => current,
    (w) => {
      current = w;
    },
    storeKey(target),
  );
  const [command = '', ...rest] = words;
  const name = command.toLowerCase();
  let reply: Reply;
  if (name === 'ping') {
    reply =
      rest.length === 0
        ? { kind: 'status', text: 'PONG' }
        : rest.length === 1
          ? { kind: 'bulk', text: rest[0] ?? '' }
          : arity(name);
  } else if (name === 'llen') {
    reply =
      rest.length === 1 ? { kind: 'integer', value: client.llen(rest[0] ?? '') } : arity(name);
  } else if (name === 'keys') {
    reply = rest.length === 1 ? { kind: 'array', items: client.keys(rest[0] ?? '') } : arity(name);
  } else {
    return done(
      '',
      simulatorMessage(
        `redis-cli ${command} todavía no está disponible en este escenario: probá con llen, keys o ping`,
      ),
      1,
    );
  }
  // TODO(reference): redis-cli's exit code after an error reply.
  return done(formatReply(reply, tty), '', reply.kind === 'error' ? 1 : 0);
}
