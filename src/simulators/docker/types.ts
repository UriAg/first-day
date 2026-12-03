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
  /** IPv4 address on its first network. */
  ipAddress: string;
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

export interface AppBehavior {
  /** Container ports this app listens on. */
  listens?: number[];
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
  | { type: 'http.request'; from: string; to: string; path: string; status: number };
