/**
 * Docker simulator state. See docs/architecture/technical-design.md §2.1.
 * Plain immutable data: commands return a new world, they never mutate the given one.
 * Times are milliseconds since the epoch (UTC), in simulated time.
 */
import type { NodeMeta } from '../shell';

export interface DockerWorld {
  /** Simulated "now". */
  now: number;
  images: Image[];
  containers: Container[];
  networks: Network[];
  volumes: Volume[];
  /**
   * Images the remote registry has, by reference (`nginx:1.27-alpine`): `docker run` pulls them
   * when they are not local. A reference that is not here does not exist anywhere.
   */
  registry?: Image[];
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
  healthcheck?: Healthcheck;
  networks: { name: string; aliases: string[] }[];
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
}

// --- Behaviors provided by the chapter (technical design §2.2) ---

export interface HttpRequest {
  method: string;
  /** Path with query: `/health`. */
  path: string;
  /** Host header as the client wrote it (`localhost:3000`). */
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
  /** Writes a line to this container's logs, at `time` (default: the current simulated time). */
  log(text: string, stream?: 'stdout' | 'stderr', time?: number): void;
  /** Makes an HTTP request to another container, as this container (follows Docker DNS). */
  request(host: string, port: number, req: Omit<HttpRequest, 'from' | 'host'>): HttpResponse | null;
}

/** What an app does when its container starts (technical design §2.2). */
export interface StartResult {
  /** It listens (answers HTTP) this many ms after the start. Default: at once. */
  readyAfter?: number;
  /** It ends by itself this many ms after the start, with this exit code (a job). */
  exit?: { after: number; code: number };
}

export interface AppBehavior {
  /** Container ports this app listens on. */
  listens?: number[];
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
  /** Restarted in place (same ID): `docker restart`, `docker compose restart`. */
  | { type: 'container.restarted'; id: string; name: string; policy: boolean }
  /** Compose replaced a service's container with a new one (new ID, current configuration). */
  | {
      type: 'container.recreated';
      oldId: string;
      newId: string;
      name: string;
      project: string;
      service: string;
    }
  | { type: 'port.bind.failed'; port: number; container: string };
