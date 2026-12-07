/** What a docker command produces. Commands are pure: they return a new world. */
import type { AskInfo, ExternalContext, OutputChunk, ShellState, VirtualFS } from '../shell';
import type { BuildHooks } from './build';
import type { WaitState } from './compose-wait';
import type { Behaviors, DockerWorld, EntityKind, SimEvent } from './types';

/**
 * Output that keeps coming as simulated time advances: a `logs -f`, a `docker run` without `-d`
 * (attached to its container) or a `docker compose up` without `-d` (attached to the project).
 */
export interface LogStream {
  /** The containers followed (one for `docker logs`, several for `docker compose logs`). */
  sources: {
    containerId: string;
    /** How many of the container's log lines were already printed. */
    printed: number;
    /** `docker compose logs` puts the container's name before each line. */
    prefix: string;
  }[];
  timestamps: boolean;
  /**
   * `docker run` without `-d`: the terminal is attached to this container. Ctrl+C sends SIGINT to
   * its process, and the command ends when the container stops.
   */
  attached?: string;
  /**
   * `docker compose up` without `-d`: Ctrl+C stops the project's containers (Compose's
   * "Gracefully stopping..."). A source that exits prints `<name> exited with code N`.
   */
  compose?: { project: string; tty: boolean; columns: number };
  /** `docker compose up --wait`: following the containers until they are ready. */
  wait?: WaitState;
  /** Printed at the next poll, which ends the stream (what a Ctrl+C produced). */
  closing?: { stream: 'stdout' | 'stderr'; text: string }[];
}

/** An interactive shell inside a container (`docker exec -it c sh`). */
export interface ExecSession {
  containerId: string;
  shell: 'busybox' | 'dash' | 'bash';
  user: string;
  workdir: string;
  env: string[];
  /**
   * The shell is the container's main process (`docker run -it img sh`): when it exits, the
   * container stops with its exit code (and `--rm` removes it).
   */
  main?: boolean;
}

export interface CommandEnv {
  world: DockerWorld;
  behaviors: Behaviors;
  /** The shell the command was typed in (for the cwd and the host files). */
  shell: ShellState;
  stdin: string;
  context: ExternalContext;
  /** A terminal is attached to the session (false in a one-shot `ssh host command`). */
  tty: boolean;
  /** What the chapter says `RUN` steps do in a build (`docker build`). */
  hooks?: BuildHooks;
}

export class Out {
  readonly chunks: OutputChunk[] = [];
  readonly events: SimEvent[] = [];
  world: DockerWorld;
  stream?: LogStream;
  session?: ExecSession;
  /** The command stopped at a `[y/N]` question: the next line typed answers it. */
  asked?: AskInfo;
  /** The host's files after the command (`docker cp`, a writable bind mount), if they changed. */
  fs?: VirtualFS;

  constructor(world: DockerWorld) {
    this.world = world;
  }

  out(text: string): void {
    this.write('stdout', text);
  }

  err(text: string): void {
    this.write('stderr', text);
  }

  /** `at`: the simulated time the text appears, for commands that take time. */
  write(stream: OutputChunk['stream'], text: string, at?: number, bytes?: number): void {
    if (text === '') return;
    const last = this.chunks[this.chunks.length - 1];
    if (
      bytes === undefined &&
      last?.stream === stream &&
      last.at === at &&
      last.bytes === undefined
    ) {
      last.text += text;
      return;
    }
    const chunk: OutputChunk = { stream, text };
    if (at !== undefined) chunk.at = at;
    if (bytes !== undefined) chunk.bytes = bytes;
    this.chunks.push(chunk);
  }

  discovered(kind: EntityKind, id: string): void {
    if (
      !this.events.some((e) => e.type === 'entity.discovered' && e.kind === kind && e.id === id)
    ) {
      this.events.push({ type: 'entity.discovered', kind, id });
    }
  }
}

export type DockerCommand = (args: string[], env: CommandEnv, out: Out) => number;
