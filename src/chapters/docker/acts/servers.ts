/**
 * Two servers (Act 6 on): what the missions see of prod-01 and staging-01, and on which host a
 * line ran. Script, section 9, "Act 6 conventions (engine)": every state condition says on which
 * host it is checked, and commands count on the host where they ran.
 *
 * The engine gets one world. The caller (the harness, the desktop) passes prod-01's Docker world
 * with a `lumen` key added by `lumenView`: both servers' worlds and disks, and where the Terminal
 * is. Conditions read it with `serversOf`; without it (a world built elsewhere) they fall back to
 * prod-01's world alone.
 */
import {
  ANONYMOUS_LABEL,
  dumpInfo,
  mysqlStoreKey,
  pendingQuestion as machineQuestion,
  volumeFilesOf,
  type Container,
  type DockerWorld,
  type DumpInfo,
} from '../../../simulators/docker';
import { nodeAt, normalizePath, parse, type VirtualFS } from '../../../simulators/shell';
import { activeMachine, machineOf, type Workstation } from '../../../simulators/ssh';
import type { LumenEvent } from '../events';
import { lineOf, shown } from './images';
import type { LumenCtx } from './incident';
import { unwrapSsh, wordText } from './lines';

export const PROD = 'prod-01.lumen.example';
export const STAGING = 'staging-01.lumen.example';
export type HostKey = 'prod' | 'staging';

const HOME = '/home/dev';

export interface ServerView {
  world: DockerWorld;
  fs: VirtualFS;
}

export interface LumenServers {
  prod: ServerView;
  staging?: ServerView;
  /**
   * The Terminal: the server it is on (none: the notebook), its folder, its login shell's
   * variables (an exported `API_TAG` changes what an `up` would do), a pending `[y/N]`.
   */
  terminal: {
    host?: HostKey;
    cwd: string;
    env?: Record<string, string>;
    answering?: string[];
  };
}

type Viewed = DockerWorld & { lumen?: LumenServers };

/** The servers the engine was given with the world (undefined: prod-01's world alone). */
export const serversOf = (world: DockerWorld): LumenServers | undefined => (world as Viewed).lumen;

export const hostKey = (hostname: string | undefined): HostKey | undefined =>
  hostname === PROD ? 'prod' : hostname === STAGING ? 'staging' : undefined;

/**
 * What the engine sees of a workstation: prod-01's world, with both servers and the Terminal
 * under `lumen`. For every act (Acts 1 to 5 only read the world itself).
 */
export function lumenView(ws: Workstation): DockerWorld {
  const staging = machineOf(ws, STAGING);
  const host = ws.connected ? hostKey(ws.at ?? ws.server.hostname) : undefined;
  const active = ws.connected ? activeMachine(ws) : undefined;
  const asking = active ? machineQuestion(active) : undefined;
  const lumen: LumenServers = {
    prod: { world: ws.remote.world, fs: ws.remote.host.fs },
    ...(staging ? { staging: { world: staging.world, fs: staging.host.fs } } : {}),
    terminal: {
      ...(host ? { host } : {}),
      cwd: active ? (active.sessions.at(-1)?.state.cwd ?? active.host.cwd) : ws.local.cwd,
      ...(active ? { env: active.host.env } : {}),
      ...(asking ? { answering: asking.argv } : {}),
    },
  };
  return { ...ws.remote.world, lumen } as Viewed;
}

/** A server's world and disk, as the engine was given them. */
export function serverView(ctx: LumenCtx, key: HostKey): ServerView | undefined {
  const servers = serversOf(ctx.world);
  if (!servers) return key === 'prod' ? { world: ctx.world, fs: { root: emptyRoot } } : undefined;
  return key === 'prod' ? servers.prod : servers.staging;
}

const emptyRoot = { kind: 'dir' as const, children: {} };

// --- Where a line ran ----------------------------------------------------------------------------

const ALIASES: Record<string, HostKey> = {
  'prod-01': 'prod',
  [PROD]: 'prod',
  'staging-01': 'staging',
  [STAGING]: 'staging',
};

/** `ssh staging-01 docker ps` typed on the notebook: the server it runs on. */
function oneShotHost(line: string): HostKey | undefined {
  const words = line.trim().split(/\s+/);
  if (words[0] !== 'ssh') return undefined;
  const target = words
    .slice(1)
    .find((w, i) => !w.startsWith('-') && !['-l', '-p', '-i'].includes(words[i] ?? ''));
  if (target === undefined || words.indexOf(target) === words.length - 1) return undefined;
  return ALIASES[target.slice(target.lastIndexOf('@') + 1).toLowerCase()];
}

/** The host a `shell.line` ran on: the Terminal's server, or the one a one-shot `ssh` names. */
export function lineHost(e: LumenEvent | undefined): HostKey | undefined {
  if (e?.type !== 'shell.line') return undefined;
  if (e.place === 'notebook') return oneShotHost(e.line);
  return hostKey(e.host) ?? 'prod';
}

/** The host of the line the event at `index` belongs to. */
export const hostAt = (ctx: LumenCtx, index: number): HostKey | undefined =>
  lineHost(lineOf(ctx, index));

/** Where a line about to run would run (for guards): the Terminal's server or a one-shot's. */
export function targetHost(line: string, ctx: LumenCtx): HostKey | undefined {
  const terminal = serversOf(ctx.world)?.terminal;
  if (!terminal) return 'prod';
  if (terminal.host === undefined) return oneShotHost(line);
  return terminal.host;
}

/** The Terminal's folder (for guards that resolve a path). */
export const terminalCwd = (ctx: LumenCtx): string => serversOf(ctx.world)?.terminal.cwd ?? HOME;

/** The user ran something on that host since `from` (an index in the act's events). */
export const ranOn = (ctx: LumenCtx, key: HostKey, from = 0): boolean =>
  ctx.events.slice(from).some((e) => lineHost(e) === key);

// --- Commands with their redirections --------------------------------------------------------------

export interface Simple {
  words: string[];
  /** File redirections as typed, with the target resolved from the line's folder. */
  redirects: { op: string; path: string }[];
  /** It reads the previous command's output (not the first of its pipeline). */
  piped: boolean;
}

/** The simple commands of a line, with their redirections (the shell's own parser). */
export function simpleCommands(line: string, cwd: string): Simple[] {
  const parsed = parse(line);
  if (!parsed.ok) return [];
  return parsed.items.flatMap((item) =>
    item.pipeline.commands.map((c, i) => {
      const words = c.words.map(wordText);
      return {
        words: i === 0 ? unwrapSsh(words) : words,
        redirects: (c.redirects ?? []).flatMap((r) =>
          'target' in r ? [{ op: r.op, path: normalizePath(wordText(r.target), cwd, HOME) }] : [],
        ),
        piped: i > 0,
      };
    }),
  );
}

/** Paths a line writes on its host with `>`, `>>` or `&>`. */
export const writtenPaths = (line: string, cwd: string): string[] =>
  simpleCommands(line, cwd).flatMap((c) =>
    c.redirects
      .filter((r) => r.op === '>' || r.op === '>>' || r.op.startsWith('&>'))
      .map((r) => r.path),
  );

// --- Dumps ------------------------------------------------------------------------------------------

/** A file a mysqldump wrote (or meant to write). */
export interface Dump {
  path: string;
  info: DumpInfo;
  /** Its bytes (`ls -l`). */
  size: number;
  mtime: number;
}

const DUMP_START = /^(-- MySQL dump|mysqldump: \[Warning\]|mysql: \[Warning\])/;
/** Folders no dump goes to (the clone of the code). */
const SKIP = ['srv/build'];

const dumpCache = new WeakMap<object, Dump[]>();

/** The dumps on a disk: every file that starts like mysqldump's output (valid or tainted). */
export function dumpsOn(fs: VirtualFS): Dump[] {
  const cached = dumpCache.get(fs.root);
  if (cached) return cached;
  const out: Dump[] = [];
  const visit = (node: VirtualFS['root'], prefix: string) => {
    for (const [name, child] of Object.entries(node.children)) {
      const path = prefix ? `${prefix}/${name}` : name;
      if (child.kind === 'dir') {
        if (!SKIP.includes(path)) visit(child, path);
      } else if (DUMP_START.test(child.content)) {
        out.push({
          path: `/${path}`,
          info: dumpInfo(child.content),
          size: child.size ?? new TextEncoder().encode(child.content).length,
          mtime: child.mtime ?? 0,
        });
      }
    }
  };
  visit(fs.root, '');
  dumpCache.set(fs.root, out);
  return out;
}

/** A valid dump of database `lumen` (with `--databases`, `--all-databases` or by its name). */
export const isLumenBackup = (d: Dump): boolean =>
  d.info.validity === 'valid' && d.info.databases.includes('lumen');

/** The valid backups of `lumen` on a server's disk. */
export function backupsOn(ctx: LumenCtx, key: HostKey): Dump[] {
  const view = serverView(ctx, key);
  return view ? dumpsOn(view.fs).filter(isLumenBackup) : [];
}

/** Orders a backup would restore. */
export const ordersIn = (d: Dump): number => d.info.tables['lumen.orders'] ?? 0;

/**
 * Files on a host that a line running `mysqldump` redirected to and that are still empty (the
 * shell created them; the dump failed). By path, from the act's lines on that host.
 */
export function emptyDumps(ctx: LumenCtx, key: HostKey, from = 0): string[] {
  const view = serverView(ctx, key);
  if (!view) return [];
  const paths = new Set<string>();
  for (const e of ctx.events.slice(from)) {
    if (e.type !== 'shell.line' || lineHost(e) !== key || !e.line.includes('mysqldump')) continue;
    for (const p of writtenPaths(e.line, e.place === 'notebook' ? HOME : e.cwd)) paths.add(p);
  }
  return [...paths].filter((p) => {
    const node = nodeAt(view.fs, p);
    return node?.kind === 'file' && node.content === '' && (node.size ?? 0) === 0;
  });
}

/** Dumps written inside a container's writable layer (`sh -c 'mysqldump … > /tmp/x.sql'`). */
export function layerDumps(container: Container | undefined): { path: string; info: DumpInfo }[] {
  return Object.entries(container?.layer?.files ?? {}).flatMap(([path, f]) =>
    DUMP_START.test(f.content) ? [{ path, info: dumpInfo(f.content) }] : [],
  );
}

/**
 * Dumps written into a volume a container mounts (`sh -c 'mysqldump … > /var/lib/mysql/x.sql'`),
 * by the path the container sees: they go with the volume, not with the container.
 */
export function volumeDumps(
  world: DockerWorld | undefined,
  container: Container | undefined,
): { path: string; volume: string; info: DumpInfo }[] {
  if (!world || !container) return [];
  return volumeFilesOf(world, container).flatMap(({ path, volume, file }) =>
    DUMP_START.test(file.content) ? [{ path, volume, info: dumpInfo(file.content) }] : [],
  );
}

/** A dump among a volume's files (the Map's chip on its cylinder). */
export const isDumpText = (content: string): boolean => DUMP_START.test(content);

export const containerOn = (ctx: LumenCtx, key: HostKey, name: string): Container | undefined =>
  serverView(ctx, key)?.world.containers.find((c) => c.name === name);

// --- MySQL data and counts ----------------------------------------------------------------------

/** Rows of `lumen.orders` in a container's MySQL data now (undefined: no such table). */
export function ordersOf(world: DockerWorld, container: Container | undefined): number | undefined {
  const key = container ? mysqlStoreKey(container) : undefined;
  return key === undefined ? undefined : world.mysql?.[key]?.databases.lumen?.orders?.rows;
}

/** The container has a `lumen` database. */
export function hasLumen(world: DockerWorld, container: Container | undefined): boolean {
  const key = container ? mysqlStoreKey(container) : undefined;
  return key !== undefined && world.mysql?.[key]?.databases.lumen !== undefined;
}

/** The value a `SELECT COUNT(*)` printed (batch or boxed), if the output has one. */
export function countShown(text: string): number | undefined {
  const m = /COUNT\(\*\)[^0-9]*?(\d+)/.exec(text);
  return m ? Number(m[1]) : undefined;
}

/**
 * The container a `docker exec` (or `docker compose exec <service>`) of the line ran in, by name
 * on that host's world.
 */
export function execTarget(line: string, world: DockerWorld): Container | undefined {
  for (const c of simpleCommands(line, HOME)) {
    const w = c.words;
    if (w[0] !== 'docker') continue;
    if (w[1] === 'exec' || (w[1] === 'container' && w[2] === 'exec')) {
      const args = w.slice(w[1] === 'exec' ? 2 : 3);
      const ref = args.find(
        (a, i) =>
          !a.startsWith('-') &&
          !['-e', '--env', '-u', '--user', '-w', '--workdir'].includes(args[i - 1] ?? ''),
      );
      if (ref === undefined) continue;
      return world.containers.find((x) => x.name === ref || x.id.startsWith(ref));
    }
    if (w[1] === 'compose') {
      const at = w.indexOf('exec');
      const service = at === -1 ? undefined : w.slice(at + 1).find((a) => !a.startsWith('-'));
      if (service === undefined) continue;
      return world.containers.find(
        (x) => x.config.labels['com.docker.compose.service'] === service,
      );
    }
  }
  return undefined;
}

/**
 * A count of `lumen.orders` the Terminal showed at `index`: on which host, from which container,
 * and the value. Read by state: the value printed is that container's `lumen.orders` right now.
 */
export function ordersCountAt(
  ctx: LumenCtx,
  index: number,
): { host: HostKey; container: string; value: number } | undefined {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output' || e.line === null) return undefined;
  const value = countShown(shown(e));
  const host = hostAt(ctx, index);
  if (value === undefined || host === undefined) return undefined;
  const world = serverView(ctx, host)?.world;
  if (!world) return undefined;
  // A one-shot `docker exec`, or a line typed inside an `exec -it` session (Uri's playtest).
  const inside = lineOf(ctx, index)?.container;
  const target =
    execTarget(e.line, world) ??
    (inside !== undefined ? world.containers.find((c) => c.name === inside) : undefined);
  if (!target) return undefined;
  // The count is checked against the base as it is now only for the latest output: the store
  // keeps taking orders, so a past count stops matching (Uri's playtest: a gate that closed again).
  // A past output counts when its query is about the orders table.
  const latest = index === ctx.events.length - 1;
  if (latest ? ordersOf(world, target) !== value : !/\borders\b/i.test(e.line)) return undefined;
  return { host, container: target.name, value };
}

/** The anonymous volume a container's image asked for (redis's `/data`). */
export const anonymousOf = (container: Container | undefined): string | undefined =>
  container?.config.mounts.find((m) => m.type === 'volume' && m.mode === '')?.name;

export { ANONYMOUS_LABEL };
