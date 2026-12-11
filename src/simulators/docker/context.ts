/**
 * The `AppContext` an app gets in each hook (start, tick, HTTP, usage): the same tools
 * everywhere, all changing one current world (`cell.world`) that the caller reads back.
 */
import { nodeAt, type VirtualFS } from '../shell';
import { containerView } from './container-fs';
import { appendLogs, httpRequest } from './exec';
import { pressureOf } from './hostmem';
import { mysqlClient, mysqlStoreKey, servesMysql } from './mysql';
import { connectRedis } from './redis';
import type { AppContext, Behaviors, Container, DockerWorld, LogLine, SimEvent } from './types';
import { resolveHost } from './world';

export interface WorldCell {
  world: DockerWorld;
}

export interface BoundContext {
  ctx: AppContext;
  /** Writes the pending log lines into `cell.world`. Call it when the hook returns. */
  flush(): void;
}

const live = (cell: WorldCell, id: string): Container | undefined =>
  cell.world.containers.find((c) => c.id === id);

function updateProcess(
  cell: WorldCell,
  id: string,
  change: (process: NonNullable<Container['process']>) => NonNullable<Container['process']>,
): void {
  cell.world = {
    ...cell.world,
    containers: cell.world.containers.map((c) =>
      // A running container from a snapshot may have no plan yet: its process has one now.
      c.id === id && (c.process || c.state.status === 'running')
        ? { ...c, process: change(c.process ?? {}) }
        : c,
    ),
  };
}

/**
 * A context for `container` over `cell`. `time` is when a line is logged by default; `events`
 * collects what the app's own requests cause (HTTP to other containers). `host`: the host's
 * files, for what the container reads through a bind mount.
 */
export function bindContext(
  cell: WorldCell,
  behaviors: Behaviors,
  container: Container,
  time: () => number,
  events?: SimEvent[],
  host?: VirtualFS,
): BoundContext {
  const pending: { id: string; line: LogLine }[] = [];
  const flush = () => {
    if (pending.length) cell.world = appendLogs(cell.world, pending.splice(0));
  };
  const self = () => live(cell, container.id) ?? container;
  const ctx: AppContext = {
    get world() {
      return cell.world;
    },
    container,
    log(text, stream = 'stdout', at = time()) {
      pending.push({ id: container.id, line: { time: at, stream, text } });
    },
    lookup(host) {
      if (host === 'localhost' || host === '127.0.0.1') return '127.0.0.1';
      const target = resolveHost(cell.world, self(), host);
      return target?.ipAddress || null;
    },
    request(host, port, req) {
      flush();
      const result = httpRequest(cell.world, behaviors, self(), host, port, req);
      cell.world = result.world;
      events?.push(...result.events);
      return result.response;
    },
    redis(host, port) {
      flush();
      return connectRedis(
        () => cell.world,
        (w) => {
          cell.world = w;
        },
        behaviors,
        self(),
        host,
        port,
      );
    },
    mysql(host) {
      flush();
      const target = resolveHost(cell.world, self(), host);
      const behavior = target?.behavior ? behaviors[target.behavior] : undefined;
      const key = target ? mysqlStoreKey(target) : undefined;
      if (!target || key === undefined) return null;
      if (!servesMysql(cell.world, target, behavior?.datastore === 'mysql')) return null;
      return mysqlClient(
        () => cell.world,
        (w) => {
          cell.world = w;
        },
        key,
      );
    },
    readFile(path) {
      const node = nodeAt(containerView(cell.world, self(), host).fs, path);
      return node?.kind === 'file' ? node.content : undefined;
    },
    list(path) {
      const node = nodeAt(containerView(cell.world, self(), host).fs, path);
      return node?.kind === 'dir' ? Object.keys(node.children).sort() : [];
    },
    setMemory(points) {
      updateProcess(cell, container.id, (p) => ({
        ...p,
        memory: [...points].sort((a, b) => a.at - b.at),
      }));
    },
    memo(key) {
      return live(cell, container.id)?.process?.memo?.[key];
    },
    setMemo(key, value) {
      updateProcess(cell, container.id, (p) => {
        const memo = Object.fromEntries(Object.entries(p.memo ?? {}).filter(([k]) => k !== key));
        if (value !== undefined) memo[key] = value;
        return { ...p, memo };
      });
    },
    pressure(at) {
      const world = at === undefined ? cell.world : { ...cell.world, now: at };
      return pressureOf(world, behaviors);
    },
  };
  return { ctx, flush };
}
