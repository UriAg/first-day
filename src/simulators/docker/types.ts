/**
 * Docker simulator state. See docs/architecture/technical-design.md §2.1.
 * Plain immutable data: commands return a new world, they never mutate the given one.
 * Times are milliseconds since the epoch (UTC), in simulated time.
 */
import type { NodeMeta } from '../shell';
import type { GitWorld } from '../git/types';

export interface DockerWorld {
  /** Simulated "now". */
  now: number;
  images: Image[];
  /**
   * Images no longer listed (a `build -t` took their only tag and removed them) whose content
   * containers still run on. Only `imageOf` sees them.
   */
  retiredImages?: Image[];
  containers: Container[];
  networks: Network[];
  volumes: Volume[];
  /**
   * Images the remote registry has, by reference (`nginx:1.27-alpine`): `docker run` pulls them
   * when they are not local. A reference that is not here does not exist anywhere.
   */
  registry?: Image[];
  /** The machine Docker runs on (`docker stats` limits, curl from its shell). Defaults: `DEFAULT_HOST`. */
  host?: Host;
  /**
   * Data of the Redis servers in the world, by store key (the volume mounted at `/data`, or
   * `container:<id>` without one): plain lists, by key. An empty list does not exist in Redis.
   */
  redis?: Record<string, Record<string, string[]>>;
  /** BuildKit's cache on this machine (layers of earlier builds). See `build.ts`. */
  buildCache?: BuildCache;
  /**
   * Git working copies on the host and the remotes they track (`src/simulators/git`). The world
   * holds them because the remote's commits arrive as the story says (`pushCommit`).
   */
  git?: GitWorld;
  /**
   * MySQL data directories, by the volume mounted at `/var/lib/mysql` (see `mysql.ts`). A volume
   * without an entry is an empty data directory: MySQL initializes it on its first start.
   */
  mysql?: Record<string, MysqlData>;
  /**
   * The host kernel's side of the world: its log (what `dmesg`, `journalctl -k` and `kern.log`
   * show), the PIDs it hands out and the bridge ports of the containers. Missing: no kernel log
   * (the host's `dmesg` only answers its refusal) and the daemon's own PIDs. See `kernel.ts`.
   */
  kernel?: KernelState;
}

/** The host kernel (Act 9, P9-3): an append-only log, its PID counter and the bridge ports. */
export interface KernelState {
  /** When the host booted (ms since the epoch): `dmesg`'s seconds count from here. */
  boot: number;
  /** Messages since boot, oldest first. Only appended to. */
  messages: KernelMessage[];
  /**
   * The host's PID counter: `next` at time `at`, growing `rate` per second with the rest of the
   * server's activity (implementation data the chapter gives). Container processes take theirs
   * from it, so `State.Pid` and the kernel's tables agree.
   */
  pids: { at: number; next: number; rate: number };
  /** The bridge port and host-side veth of each container attached to a bridge now, by ID. */
  ports?: Record<string, { bridge: string; port: number; veth: string }>;
}

/**
 * One message, with the microsecond the kernel (or journald) stamped it. `source` `kernel` is the
 * kernel's ring buffer; anything else is another identifier in the system journal
 * (`systemd[1]`), which only `journalctl` without `-k` shows. A message may span several lines:
 * the continuation lines start with a space, as the kernel prints them (`Mem-Info:`).
 */
export interface KernelMessage {
  us: number;
  source: string;
  text: string;
}

/** A MySQL data directory, as far as the chapters need it: users, databases and row counts. */
export interface MysqlData {
  /** When MySQL initialized it. */
  initializedAt: number;
  /** Server version that initialized it (`8.0.46`). */
  version: string;
  /** Accounts by name (`root`, `lumen`), with their password and the databases they can use. */
  users: Record<string, { password: string; databases: string[] | '*' }>;
  /** User databases (the system ones are implied), each with its tables. */
  databases: Record<string, Record<string, MysqlTable>>;
  /** Number of the binary log the server writes now (`binlog.000004`). Missing: 1. */
  binlog?: number;
  /**
   * The server found the disk full while writing (D160): since when it waits, and the writes
   * that wait with it (they complete when a retry finds space).
   */
  diskWait?: { since: number; pending: { database: string; table: string; rows: number }[] };
}

export interface MysqlTable {
  rows: number;
  /**
   * Bytes one row takes in a dump (`INSERT` text), which also sizes the data directory. Company
   * data: the chapter decides it.
   */
  rowBytes: number;
  /** The `CREATE TABLE` statement as `mysqldump` prints it. Missing: a generic one. */
  schema?: string;
  /** The highest id given so far (rows deleted keep it); missing: `rows`. */
  lastId?: number;
}

export interface Host {
  /** Names the host answers to from its own shell (`prod-01.lumen.example`). */
  names: string[];
  /** Bytes of RAM: the LIMIT of a container without a memory limit in `docker stats`. */
  memory: number;
  cpus: number;
  /** Bytes of swap. 0: a memory limit is the real ceiling, whatever `MemorySwap` says. */
  swap: number;
  /**
   * The host's root filesystem as a byte count (Act 8's disk, D159). Missing: no disk model (`df`
   * answers the simulator's message and nothing ever runs out of space). See `disk.ts`.
   */
  disk?: HostDisk;
  /**
   * The DNS servers of the host's resolver configuration, which Docker copies into containers on
   * the default `bridge` (they have no embedded DNS). Missing: Docker's own fallback when the
   * host has no usable server, `8.8.8.8` and `8.8.4.4`.
   */
  nameservers?: string[];
  /**
   * The host's RAM beyond the containers (Act 9, P9-2): `free`, the page cache, thrashing and the
   * server-wide OOM killer. Missing: only the containers' own limits exist (Acts 1 to 8). See
   * `hostmem.ts`.
   */
  ram?: HostRam;
}

/** What uses the host's memory besides the containers, and the kernel's thresholds (bytes). */
export interface HostRam {
  /** Used outside the containers (kernel, systemd, sshd, journald, dockerd, containerd, shims). */
  system: number;
  /** Page cache (`buff/cache`) the kernel keeps while there is room for it. */
  pageCache: number;
  /**
   * The part of the page cache the running services read all the time: when less than this is
   * left for the cache, they re-read it from disk and everything slows down (thrashing).
   */
  hotCache: number;
  /**
   * Memory the kernel cannot reclaim on top of `system` (slabs, the cache's dirty tenth): when
   * the room left for the cache falls to this, reclaim fails and the global OOM killer runs.
   */
  unreclaimable: number;
  /** What the kernel keeps free (`min_free_kbytes` and the watermarks): `free`'s floor. */
  minFree: number;
  /** `Shmem` (`free`'s `shared`). */
  shared: number;
}

/**
 * The root filesystem of the host (`/dev/vda1`), one byte count in state. What is used is derived
 * from the world (images, build cache, volumes, containers and their logs), the host's own files
 * and the rest of the system: every write and removal moves it. See `disk.ts`.
 */
export interface HostDisk {
  /** Block device `df` names (`/dev/vda1`). */
  device: string;
  /** Bytes of the filesystem (no reserved blocks in the model: used + free = size). */
  size: number;
  /**
   * Bytes used by everything the simulator does not model one by one (the operating system,
   * packages, caches): fixed. `calibrateDisk` computes it from the free space a story wants.
   */
  system: number;
  /**
   * Bytes the host's own files take (everything in the shell's filesystem outside Docker's
   * folders), as `du` counts them. The machine refreshes it after every line.
   */
  files: number;
}

/** Files of an image's root filesystem (for `docker exec`). */
export interface RootFs {
  /**
   * Which `sh` the image has, for the prompt of `docker exec -it c sh`: BusyBox ash (`/app $ `),
   * Debian's dash (`$ `) or bash running as sh (`sh-5.1$ `).
   */
  shell: 'busybox' | 'dash' | 'bash';
  files: Record<string, string>;
  dirs?: string[];
  meta?: Record<string, NodeMeta>;
  /** Executables available on the PATH (BusyBox applets, node, curl…). */
  binaries: string[];
}

export interface ImageConfig {
  env: string[];
  cmd: string[];
  entrypoint: string[];
  workingDir: string;
  user: string;
  exposedPorts: string[];
  labels: Record<string, string>;
  /**
   * Paths the image declares with `VOLUME` (`/var/lib/mysql`): a container that mounts nothing
   * there gets a new anonymous volume at creation.
   */
  volumes?: string[];
}

export interface Image {
  /** 64 hex characters, without `sha256:`. */
  id: string;
  /** `repo:tag` references pointing to this image, in the order `docker images` lists them. */
  tags: string[];
  created: number;
  /** Bytes. */
  size: number;
  architecture: string;
  os: string;
  config: ImageConfig;
  rootfs: RootFs;
  /**
   * Which chapter `AppBehavior` comes alive in a container of this image, by its command (`cmd`
   * as Docker runs it). The first entry whose `cmd` matches, or that has none, wins. That is how a
   * container that Compose or `docker run` creates gets its behavior: from what it runs.
   */
  apps?: { cmd?: string[]; behavior: string }[];
  /** Short digests of its layers, for the `docker pull` progress. Derived from the ID if missing. */
  layers?: string[];
  /**
   * How a pull of this image looks (a registry image): the other blobs it downloads besides its
   * layers (config…), the order the downloads and the extractions finish in, and its digest.
   * Derived from the ID if missing.
   */
  pull?: { blobs: string[]; downloaded: string[]; extracted: string[]; digest: string };
  /**
   * Compressed size (bytes): the CONTENT SIZE column of Engine 29's `docker images`. Missing: a
   * quarter of `size`.
   */
  contentSize?: number;
  /**
   * The image's history, oldest first, as `docker history` lists it (newest first). Missing: a
   * single row for the whole image.
   */
  history?: HistoryEntry[];
  /** Where a `docker build` made it from. Images that were pulled have none. */
  origin?: ImageOrigin;
  /**
   * The layers its content takes on disk, by identity: images that list the same layer share its
   * bytes (`docker system df`'s SHARED SIZE, and the disk counts it once). Missing: its non-empty
   * `history` entries (same time, instruction and size: the same layer), and whatever `size` they
   * do not cover as a layer of its own.
   */
  diskLayers?: { id: string; size: number }[];
}

export interface HistoryEntry {
  created: number;
  /** As `docker history --no-trunc` prints it: `RUN /bin/sh -c npm install # buildkit`. */
  createdBy: string;
  /** Bytes of the layer; 0 for a config step (`ENV`, `CMD`…). */
  size: number;
  /** A config step without a layer (`ENV`, `CMD`, `EXPOSE`, `USER`). */
  empty: boolean;
  comment?: string;
}

/**
 * What a build was made from, so a chapter can follow images by origin (every build is a new
 * ID): the context folder, the Dockerfile and, if the context is inside a git working copy, the
 * commit its `HEAD` was at.
 */
export interface ImageOrigin {
  context: string;
  dockerfile: string;
  commit?: string;
  /** Simulated time of the build. */
  builtAt: number;
  /** Built with `--no-cache`. */
  noCache: boolean;
  /** Steps that came from the cache, by their label (`[2/7] RUN apk add --no-cache curl`). */
  cachedSteps: string[];
}

/** One layer BuildKit keeps, by its cache key (parent chain + instruction + inputs). */
export interface CachedLayer {
  key: string;
  created: number;
  size: number;
  /** What the layer adds: files by absolute path, directories and their metadata. */
  files: Record<string, string>;
  dirs: string[];
  meta: Record<string, NodeMeta>;
  /** Binaries the step added to the PATH (`apk add curl`). */
  binaries: string[];
  /** Plain-progress lines of the step when it ran (`> tsc -p tsconfig.json`). */
  output: string[];
  /** How long the step took when it ran (ms). */
  duration: number;
  /**
   * BuildKit's record type (`docker system df -v`'s CACHE TYPE). Missing: `regular`. A
   * `source.local` record (a context transfer) is mutable: `builder prune` marks it with `*`.
   * `internal` and `frontend` records survive a `builder prune` without `-a`.
   */
  type?: 'regular' | 'source.local' | 'exec.cachemount' | 'internal' | 'frontend';
  /** When a build last used it (CACHED). Missing: `created`. */
  lastUsed?: number;
  /** How many builds used it (USAGE). Missing: 1. */
  usage?: number;
}

export interface BuildCache {
  layers: CachedLayer[];
  /** Per context folder: the files BuildKit already has from the last transfer (path → hash). */
  transfers: Record<string, Record<string, string>>;
}
export interface PortBinding {
  hostIp: string;
  hostPort: number;
  containerPort: number;
  protocol: 'tcp' | 'udp';
}

export interface Mount {
  type: 'volume' | 'bind';
  /** Volume name or host path. */
  name: string;
  destination: string;
  readOnly: boolean;
  /**
   * `Mode` in `inspect`'s `.Mounts`, which depends on how the mount was asked for: `rw`/`ro` from
   * Compose, `z` for `docker run -v name:/path`, `''` for an image's anonymous volume (act6-06/07).
   * Missing: `''` for a volume, `rw`/`ro` for a bind.
   */
  mode?: string;
}

export interface Healthcheck {
  test: string[];
  /** Nanoseconds, as in the Docker API. */
  interval: number;
  timeout: number;
  retries: number;
}

export interface ContainerConfig {
  env: string[];
  cmd: string[];
  entrypoint: string[];
  workingDir: string;
  user: string;
  labels: Record<string, string>;
  exposedPorts: string[];
  ports: PortBinding[];
  mounts: Mount[];
  restartPolicy: {
    name: 'no' | 'always' | 'unless-stopped' | 'on-failure';
    maximumRetryCount: number;
  };
  /** Bytes; 0 = no limit. */
  memoryLimit: number;
  /**
   * `HostConfig.MemorySwap` in bytes (memory + swap): -1 unlimited. Missing: what the daemon sets
   * when only a memory limit is given, twice the memory (0 without a limit).
   */
  memorySwap?: number;
  /** `--rm`: the daemon removes the container when it exits. */
  autoRemove?: boolean;
  healthcheck?: Healthcheck;
  /**
   * The networks it is configured on (one, in this simulator; see `ContainerNetwork`). Fixed at
   * creation: starting again never moves it to another network.
   */
  networks: ContainerNetwork[];
  /**
   * `HostConfig.NetworkMode`: the network it was created for, fixed at creation. Missing: the
   * first of `networks` as it was created (or `bridge`). Connecting or disconnecting a stopped
   * container changes its endpoints, never its network mode (act7-net-25): the daemon writes it
   * down then. A start needs that network to exist (act7-net-43).
   */
  networkMode?: string;
  /**
   * `HostConfig.LogConfig`: the log driver and its options, fixed at creation (Compose's
   * `logging:`). Missing: the daemon's default, `json-file` without options (it never rotates).
   */
  logConfig?: LogConfig;
}

/** A network in a container's configuration (`NetworkSettings.Networks.<name>`). */
export interface ContainerNetwork {
  name: string;
  aliases: string[];
  /**
   * The network's ID (`NetworkID`). The daemon looks a user-defined network up by this ID, not by
   * its name: once that network is removed, the container cannot start, even if another network
   * with the same name appears. The simulator writes it down when the network is removed; while
   * it is missing, the network is the one with this name.
   */
  id?: string;
  /**
   * The names the embedded DNS answers for this endpoint (`DNSNames`). Missing: the daemon's
   * own, the container's name, its aliases and its short ID. Empty: none, as after Compose
   * 5.8.1's reconnection of a renamed network (docker/compose#14584; act7-net-30, -36).
   */
  dnsNames?: string[];
}

export interface LogConfig {
  type: string;
  /** Driver options as strings, like the API (`max-size: "10m"`, `max-file: "3"`). */
  config: Record<string, string>;
}

/**
 * A container's `json-file` log on the host, in bytes. The lines in `Container.logs` are what
 * `docker logs` shows (a sample of a busy log); the bytes are what the files take. See `logs.ts`.
 */
export interface LogFiles {
  /**
   * The file the daemon writes (`<id>-json.log`): its bytes, when its first one was written and
   * when the last one was (its mtime; missing: `since`).
   */
  current: { size: number; since: number; written?: number };
  /** Rotated files (`<id>-json.log.1`, `.2`…), newest first. */
  rotated?: { size: number; since: number; written?: number }[];
  /**
   * The current file was removed (`rm`). `open`: the daemon still holds it, keeps writing there
   * and its bytes keep using the disk. `closed`: the daemon let it go (the container stopped):
   * the space is free and there is no file until the daemon opens one again.
   */
  removed?: 'open' | 'closed';
  /**
   * The file was truncated under the daemon (`truncate -s 0`): the daemon still counts the bytes
   * it wrote since it opened it, and `docker logs --tail` reads up to that count, past the end.
   */
  daemonSize?: number;
}

export type ContainerStatus = 'created' | 'running' | 'paused' | 'restarting' | 'exited' | 'dead';

export interface ContainerState {
  status: ContainerStatus;
  exitCode: number;
  oomKilled: boolean;
  pid: number;
  startedAt: number;
  finishedAt: number;
  restartCount: number;
  health?: 'starting' | 'healthy' | 'unhealthy';
  /** Consecutive failed health probes. */
  failingStreak?: number;
  /** The last health probes (at most 5), as `State.Health.Log`. */
  healthLog?: HealthProbe[];
  /** While `restarting`: when the restart manager starts it again. */
  restartAt?: number;
  /** The restart manager's current wait (ms): 0 or missing after a reset. */
  restartDelay?: number;
  /**
   * Docker's `HasBeenManuallyStopped`: the user stopped or killed it, so no policy restarts it
   * until a user starts it again.
   */
  manuallyStopped?: boolean;
}

/**
 * What the container's main process will do on its own, as its app decided on start. Not visible
 * in Docker: it is what makes a job exit and an app answer only once it listens.
 */
export interface ProcessPlan {
  /** The app accepts connections from this time on. */
  readyAt?: number;
  /** The process exits by itself at this time, with this code. */
  exit?: { at: number; code: number };
  /**
   * The memory the process uses over time: points at absolute times, linear in between, the first
   * value before them and the last one after. When it reaches the container's limit the kernel
   * kills the process (OOM). Missing: the app's `usage` (if any).
   */
  memory?: MemoryPoint[];
  /** The app's own data for this run (JSON values); it goes when the process ends. */
  memo?: Record<string, string | number | boolean>;
}

export interface HealthProbe {
  start: number;
  end: number;
  exitCode: number;
  output: string;
}

export interface MemoryPoint {
  at: number;
  bytes: number;
}

export interface LogLine {
  time: number;
  stream: 'stdout' | 'stderr';
  /** Without the trailing newline. */
  text: string;
}

export interface Container {
  id: string;
  /** Without the leading slash. */
  name: string;
  /** Reference used at creation (`lumen-api:4f2a91c`). */
  image: string;
  imageId: string;
  created: number;
  config: ContainerConfig;
  state: ContainerState;
  logs: LogLine[];
  /** Key of the chapter's `AppBehavior` that gives this container life. Not visible in Docker. */
  behavior?: string;
  /** IPv4 address on its first network while it runs; `''` when it has none. */
  ipAddress: string;
  /** Set while it runs (see `ProcessPlan`). */
  process?: ProcessPlan;
  /**
   * Its writable layer: what processes wrote outside its mounts (`/tmp/backup.sql`), over the
   * image's files. It goes with the container.
   */
  layer?: ContainerLayer;
  /**
   * Its `json-file` log as bytes on the host. Missing: what its `logs` lines take (a container
   * that never logged much). See `logs.ts`.
   */
  logFile?: LogFiles;
}

/** Changes a container made to its image's files (paths are absolute). */
export interface ContainerLayer {
  files: Record<string, LayerFile>;
  /** Directories it created, with their metadata. */
  dirs: Record<string, NodeMeta>;
  /** Image paths it removed. */
  removed: string[];
}

export interface LayerFile extends NodeMeta {
  content: string;
  /** Real bytes when `content` is a stand-in (see the shell's `FileNode.size`). */
  size?: number;
}

export interface Network {
  id: string;
  name: string;
  driver: 'bridge' | 'host' | 'null';
  created: number;
  subnet: string;
  gateway: string;
  labels: Record<string, string>;
}

export interface Volume {
  name: string;
  driver: 'local';
  created: number;
  labels: Record<string, string>;
  /**
   * Files processes wrote into it that no datastore models (by path inside the volume). MySQL's
   * and Redis's data are in `DockerWorld.mysql` and `.redis`, by the volume's name.
   */
  files?: Record<string, LayerFile>;
}

// --- Behaviors provided by the chapter (technical design §2.2) ---

export interface HttpRequest {
  method: string;
  /** Path with query: `/health`. */
  path: string;
  /** Host header as the client wrote it (`localhost:3000`, `prod-01.lumen.example:8080`). */
  host: string;
  /** Name of the container the request comes from. */
  from: string;
  /**
   * A request from outside the server, through a published port: the client's address and
   * User-Agent, as the app sees them (Docker's port publishing keeps the source address).
   */
  client?: { address: string; agent: string };
}

export interface HttpResponse {
  status: number;
  headers?: Record<string, string>;
  body: string;
}

export interface AppContext {
  world: DockerWorld;
  container: Container;
  /**
   * Writes a line to this container's logs, at `time` (default: the current simulated time). On a
   * full disk the daemon cannot write it: it is lost.
   */
  log(text: string, stream?: 'stdout' | 'stderr', time?: number): void;
  /**
   * The address a name resolves to from this container, as its programs see it: `localhost` is
   * `127.0.0.1`; other names go through Docker's embedded DNS (user-defined networks only). Null
   * when it does not resolve: an app tells `ENOTFOUND` (null) from `ECONNREFUSED` (an address,
   * but `request` got null).
   */
  lookup(host: string): string | null;
  /** Makes an HTTP request to another container, as this container (follows Docker DNS). */
  request(host: string, port: number, req: Omit<HttpRequest, 'from' | 'host'>): HttpResponse | null;
  /**
   * Connects to a Redis server as this container (Docker DNS, like `request`): null if nothing
   * there answers Redis (no such host, not listening, not a Redis server).
   */
  redis(host: string, port?: number): RedisClient | null;
  /**
   * Connects to a MySQL server as this container (Docker DNS): null if nothing there answers
   * MySQL right now (no such host, still initializing, not a MySQL server).
   */
  mysql(host: string): MysqlClient | null;
  /**
   * The content of a file at `path` inside this container, through its mounts (a bind mount
   * reads the host's file): what an image's entrypoint reads (`/docker-entrypoint-initdb.d`).
   * Entries of a folder with `list`. Undefined when the daemon cannot see it.
   */
  readFile(path: string): string | undefined;
  list(path: string): string[];
  /** Replaces the memory plan of this container's process (see `ProcessPlan.memory`). */
  setMemory(points: MemoryPoint[]): void;
  /** This run's own data (see `ProcessPlan.memo`). */
  memo(key: string): string | number | boolean | undefined;
  setMemo(key: string, value: string | number | boolean | undefined): void;
  /**
   * How hard the host's memory is pressed now, from 0 (the page cache the services need fits) to
   * 1 (reclaim is about to fail: the global OOM killer). Above 0 the server thrashes: apps that
   * read from disk slow down. Always 0 on a host without a RAM model (`Host.ram`). `at`: the same
   * at another moment of the current tick (the world as it is, at that time).
   */
  pressure(at?: number): number;
}

/** The Redis commands apps use, on plain lists. Changes are part of the world at once. */
export interface RedisClient {
  llen(key: string): number;
  rpush(key: string, ...values: string[]): number;
  /** Removes and returns up to `count` items from the head. */
  lpop(key: string, count?: number): string[];
  lrange(key: string, start: number, stop: number): string[];
  del(...keys: string[]): number;
  keys(pattern: string): string[];
}

/** What apps do with a MySQL database: count and add rows. */
export interface MysqlClient {
  count(database: string, table: string): number | undefined;
  /**
   * Adds `n` rows (default 1). False if the table does not exist. On a full disk the write does
   * not fail: it waits with the server (see `stalled`) and completes when there is space again.
   */
  insert(database: string, table: string, n?: number): boolean;
  /**
   * The server is waiting for disk space (D160): a write hangs until a retry finds space. An app
   * that writes answers its own timeout meanwhile.
   */
  stalled(): boolean;
}

/** What an app uses at a moment, for `docker stats`. */
export interface ResourceUsage {
  /** Bytes (a memory plan of the process, if any, takes precedence). */
  memory: number;
  /**
   * The same without the snapshot-to-snapshot jitter an app may add to `memory` (`docker stats`
   * moves a little between two runs): what the host's memory model counts, so the kernel's
   * thresholds are crossed at one instant whatever the steps of the clock. Missing: `memory`.
   */
  steady?: number;
  /** Percent of one CPU, as `docker stats` shows it (98 is almost one full CPU). */
  cpu: number;
  pids: number;
}

/** What an app does when its container starts (technical design §2.2). */
export interface StartResult {
  /** It listens (answers HTTP) this many ms after the start. Default: at once. */
  readyAfter?: number;
  /** It ends by itself this many ms after the start, with this exit code (a job). */
  exit?: { after: number; code: number };
  /** Memory over time, in ms after the start (see `ProcessPlan.memory`). */
  memory?: { after: number; bytes: number }[];
}

export interface AppBehavior {
  /** Container ports this app listens on. */
  listens?: number[];
  /**
   * The process is a Redis server (on `listens`) or a MySQL server: the simulator keeps its data
   * and answers `redis-cli`, `mysql`, `mysqldump` and the apps' `ctx.redis`/`ctx.mysql` with it.
   */
  datastore?: 'redis' | 'mysql';
  /** What it uses now (`docker stats`). Default: a few MiB, no CPU, one process. */
  usage?(ctx: AppContext): ResourceUsage;
  /**
   * The container's process starts (on `start`, `restart`, a Compose start or a recreation). The
   * app writes its start-up lines with `ctx.log` (at `ctx.world.now` or later).
   */
  onStart?(ctx: AppContext): StartResult | undefined;
  /**
   * How the app reacts to `docker stop`'s SIGTERM: it exits `after` ms later with `exitCode`.
   * Default: 300 ms, exit 0 (an app that shuts down cleanly). An app that ignores SIGTERM would
   * set `after` to Docker's 10 s timeout and 137.
   */
  stop?: { after: number; exitCode: number };
  /** Health probe. Default: the healthcheck's `curl` URL answered with a status below 400. */
  onHealthcheck?(ctx: AppContext): boolean;
  onHttp?(ctx: AppContext, req: HttpRequest): HttpResponse;
  /** Called as simulated time advances from `from` to `to` (ms). */
  onTick?(ctx: AppContext, from: number, to: number): void;
  /**
   * Bytes per second the app writes to stdout/stderr besides the lines it logs one by one (a
   * `LOG_LEVEL: debug` API logs every request): they grow its `json-file` log, not `docker logs`'
   * lines. Missing: 0.
   */
  logRate?(ctx: AppContext): number;
  /**
   * The app's processes as the kernel lists them (its OOM tables). `comm`: the process name
   * (`mysqld`); `uid`: the user it runs as on the host; `thread`: the name of the threads that
   * allocate memory, if they have their own (MySQL's `connection`); `workers`: processes it forks
   * besides the main one (`cpus`: one per CPU, nginx's `auto`), running as `workerUid`. Missing:
   * the command's program name and the container's user.
   */
  process?: {
    comm?: string;
    uid?: number;
    thread?: string;
    workers?: number | 'cpus';
    workerUid?: number;
    /**
     * Its figures in the OOM tables (implementation data), each optional: `filePages` (resident
     * file-backed pages), `vmPages` (mapped beyond what is resident), `mainShare` (with workers,
     * the master's share of the memory), and its page tables: `pgtables` bytes, or
     * `pgtablesPerPage` bytes per resident page (a process that grows).
     */
    filePages?: number;
    vmPages?: number;
    mainShare?: number;
    pgtables?: number;
    pgtablesPerPage?: number;
  };
}

export type Behaviors = Readonly<Record<string, AppBehavior>>;

// --- Events (technical design §2.4) ---

export type EntityKind = 'container' | 'image' | 'network' | 'volume' | 'port' | 'file';

export type SimEvent =
  | {
      type: 'command.executed';
      raw: string;
      argv: string[];
      exitCode: number;
      /** Working directory of the shell that ran it (`docker compose` reads the project there). */
      cwd?: string;
    }
  | { type: 'entity.discovered'; kind: EntityKind; id: string }
  | { type: 'http.request'; from: string; to: string; path: string; status: number }
  /** Lifecycle, by the daemon (any command): `name` is the container's name at that moment. */
  | {
      type: 'container.created' | 'container.started' | 'container.stopped' | 'container.removed';
      id: string;
      name: string;
    }
  /**
   * Started again with the same ID: `docker restart`, `docker compose restart` (`policy` false), or
   * the daemon's restart policy after the process ended (`policy` true).
   */
  | { type: 'container.restarted'; id: string; name: string; policy: boolean }
  /**
   * The kernel killed the container's process for its memory (exit 137). `cause` (only on a host
   * with a kernel log): `limit` (it reached its own limit), `update` (`docker update` lowered the
   * limit below its usage) or `server` (the whole server ran out: the global OOM killer chose it).
   */
  | {
      type: 'container.oom';
      id: string;
      name: string;
      cause?: 'limit' | 'update' | 'server';
      /** When the kernel killed it (the host's clock, ms). */
      at: number;
    }
  /**
   * `free` printed the host's memory (bytes): the columns as `free` computes them, plus what the
   * model knows behind them (`system`: outside the containers; `containers`: their sum).
   */
  | {
      type: 'memory.free';
      /** When it was printed (the host's clock, ms); so are `memory.stats` and `kernel.read`. */
      at: number;
      total: number;
      used: number;
      free: number;
      shared: number;
      cache: number;
      available: number;
      system: number;
      containers: number;
    }
  /** `docker stats --no-stream` printed these rows (any `--format`): a snapshot, in bytes. */
  | {
      type: 'memory.stats';
      at: number;
      rows: { id: string; name: string; memory: number; limit: number }[];
    }
  /**
   * The kernel log was printed (`dmesg`, `journalctl`): the time span of what it covered (ms),
   * after `--since`/`--until`, and how many OOM kills were in it.
   */
  | {
      type: 'kernel.read';
      at: number;
      via: 'dmesg' | 'journalctl';
      from: number;
      to: number;
      kills: number;
    }
  /** Compose replaced a service's container with a new one (new ID, current configuration). */
  | {
      type: 'container.recreated';
      oldId: string;
      newId: string;
      name: string;
      project: string;
      service: string;
    }
  | { type: 'port.bind.failed'; port: number; container: string }
  /** A volume appeared or went (any command: `run -v`, Compose, an image's anonymous volume). */
  | { type: 'volume.created' | 'volume.removed'; name: string; anonymous: boolean }
  /** A network appeared or went (Compose's `<project>_default`, `docker network rm`). */
  | { type: 'network.created' | 'network.removed'; name: string }
  /**
   * The daemon could not start a container because the network it is configured on no longer
   * exists (`failed to set up container networking: network <id> not found`). `network` is the
   * name it was configured with; `networkId` the ID the daemon looked for (or the name, when it
   * never recorded one).
   */
  | { type: 'network.missing'; id: string; name: string; network: string; networkId: string }
  /**
   * A program inside a container looked a name up (`getent hosts`, `nslookup`, `wget`, `curl`):
   * `to` is the container the name led to and `ip` its address; neither when it did not resolve.
   * `network` is the network the answer came from (`bridge`: the default one, without DNS).
   */
  | {
      type: 'dns.lookup';
      from: string;
      name: string;
      network: string;
      ok: boolean;
      to?: string;
      ip?: string;
    }
  /**
   * Compose found containers of the project whose service is not in the file: `warned` (the
   * warning of `up`), `removed` (`--remove-orphans`) or `listed` (`compose ps` showed them).
   */
  | {
      type: 'compose.orphans';
      project: string;
      containers: string[];
      action: 'warned' | 'removed' | 'listed';
    }
  /**
   * `mysql` inside a container read SQL from its stdin (a dump): what it loaded, or why not.
   * `tables`: the row counts per `db.table` after it, when it loaded.
   */
  | {
      type: 'mysql.restored';
      container: string;
      ok: boolean;
      tables?: Record<string, number>;
    }
  /** The user answered a question a command asked (`[y/N]`): `confirmed` for `y`/`Y`. */
  | { type: 'prompt.answered'; argv: string[]; answer: string; confirmed: boolean }
  /**
   * The disk was measured on screen: `df` printed the root filesystem (`free` bytes), or `docker
   * system df` its table.
   */
  | { type: 'disk.df'; size: number; used: number; free: number }
  | { type: 'disk.system-df'; verbose: boolean }
  /**
   * A `du` or `ls -l` line showed the size of a container's log (its file or its folder in
   * `/var/lib/docker/containers`).
   */
  | {
      type: 'disk.log-measured';
      id: string;
      name: string;
      bytes: number;
      /** What the line on screen was of: the container's folder or its `-json.log` file. */
      seen: 'folder' | 'log';
    }
  /** Someone removed (`rm`) or emptied (`truncate`) a container's log file by hand. */
  | { type: 'log.removed' | 'log.truncated'; id: string; name: string }
  /** Images left the server (`rmi`, a prune): their IDs and the references they had. */
  | { type: 'image.removed'; id: string; tags: string[] }
  /**
   * `docker rmi` refused to remove an image: a container uses it (`container`: its name), or it
   * has more than one tag and was named by ID (`tags`). `ref` as typed; `tags` the image's.
   */
  | {
      type: 'image.remove-refused';
      ref: string;
      id: string;
      tags: string[];
      reason: 'container' | 'tags';
      container?: string;
      forced: boolean;
    }
  /** `docker builder prune` (or `system prune`) removed build cache. */
  | { type: 'build-cache.pruned'; all: boolean; records: number; bytes: number }
  /** MySQL found the disk full and waits (`started`), or a retry found space (`resumed`). */
  | { type: 'mysql.disk-wait'; container: string; state: 'started' | 'resumed' };
