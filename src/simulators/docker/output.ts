/** What a docker command produces. Commands are pure: they return a new world. */
import type { ExternalContext, OutputChunk, ShellState } from '../shell';
import type { Behaviors, DockerWorld, EntityKind, SimEvent } from './types';

/** A `logs -f` that keeps printing as simulated time advances. */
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
}

/** An interactive shell inside a container (`docker exec -it c sh`). */
export interface ExecSession {
  containerId: string;
  shell: 'busybox' | 'dash' | 'bash';
  user: string;
  workdir: string;
  env: string[];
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
}

export class Out {
  readonly chunks: OutputChunk[] = [];
  readonly events: SimEvent[] = [];
  world: DockerWorld;
  stream?: LogStream;
  session?: ExecSession;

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
  write(stream: OutputChunk['stream'], text: string, at?: number): void {
    if (text === '') return;
    const last = this.chunks[this.chunks.length - 1];
    if (last?.stream === stream && last.at === at) last.text += text;
    else this.chunks.push(at === undefined ? { stream, text } : { stream, text, at });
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
