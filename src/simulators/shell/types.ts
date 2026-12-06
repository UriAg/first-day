/**
 * Public types of the simulated shell. See docs/architecture/technical-design.md §2.5.
 */

/**
 * Node metadata. All optional; missing values use the defaults:
 * - `mode`: octal permissions (`'644'` for files, `'755'` for directories). Accepts 4 digits
 *   (`'1777'`) for setuid, setgid and sticky.
 * - `owner` and `group`: `'root'`.
 * - `mtime`: milliseconds since epoch (UTC). Defaults to `DEFAULT_MTIME`.
 */
export interface NodeMeta {
  /**
   * Hard links `ls -l` shows. Default: 1 for a file, 2 + subdirectories for a directory (an
   * overlay filesystem's merged directories show 1).
   */
  nlink?: number;
  mode?: string;
  owner?: string;
  group?: string;
  mtime?: number;
}

export interface FileNode extends NodeMeta {
  kind: 'file';
  content: string;
}

export interface DirNode extends NodeMeta {
  kind: 'dir';
  children: Record<string, FsNode>;
}

export type FsNode = FileNode | DirNode;

export interface VirtualFS {
  root: DirNode;
}

export interface ShellState {
  user: string;
  host: string;
  home: string;
  /** Absolute, normalized path. */
  cwd: string;
  fs: VirtualFS;
  /** Executed lines, as typed (excluding whitespace-only ones). */
  history: string[];
  /** Environment variables. `cd` keeps `PWD` and `OLDPWD`; `COLUMNS` sets the `ls` width. */
  env: Record<string, string>;
  /**
   * How "not found" reads. Plain bash prefixes the shell's name (`bash: x: command not found`);
   * Ubuntu's command-not-found handler, installed on servers, prints `x: command not found`.
   */
  notFound?: 'bash' | 'command-not-found';
  /** Exit code of the last command, read by `$?` (0 when nothing ran yet). */
  lastExit?: number;
  /**
   * Shell variables that are not exported (`NAME=value` alone): `$NAME` sees them, the commands
   * it runs do not.
   */
  locals?: Record<string, string>;
  /** Names this session exported (`export`): a new login starts without them. */
  exported?: string[];
  /**
   * Whose tools the system has: GNU coreutils (default) or BusyBox (Alpine images), which
   * changes `ls -l`'s columns.
   */
  toolset?: 'gnu' | 'busybox';
  /** Simulated time, for `ls -l` (older than six months shows the year). Missing: always time. */
  now?: number;
}

/** An output chunk, in the order it was produced. */
export interface OutputChunk {
  stream: 'stdout' | 'stderr';
  text: string;
  /**
   * Simulated time (ms since the epoch) at which the text appears, for commands that take time
   * (`docker compose up -d` draws its progress for seconds). Without it, the text follows the
   * previous chunk at once. A terminal may play the chunks back at these times; showing them all
   * at once gives the same final screen.
   */
  at?: number;
}

export interface ShellResult {
  state: ShellState;
  /** Text with '\n'; the UI converts to '\r\n'. */
  stdout: string;
  stderr: string;
  exitCode: number;
  /** true if the screen must be cleared (clear). Output after it is already in stdout. */
  clear?: boolean;
  /**
   * stdout and stderr interleaved in the real order (for example, `ls; cat nope; ls`).
   * `execute` always fills it; the UI should prefer it over `stdout` + `stderr`.
   * An external command may fill it; if it does not, stdout then stderr is assumed.
   */
  output?: OutputChunk[];
}

/** Whether stdin and stdout of an external command are the terminal or a pipe. */
export interface ExternalContext {
  stdinIsTTY: boolean;
  stdoutIsTTY: boolean;
  /** false when `2>&1` sends stderr into a pipe. */
  stderrIsTTY: boolean;
}

/**
 * External command (e.g. `docker`). Receives argv without the name, stdin (from a pipe; `''`
 * without a pipe), the state and whether it runs on a terminal or inside a pipe. Effects outside
 * the shell (a stream, a nested session) are collected by whoever provides the command: see
 * `src/simulators/docker/machine.ts`.
 */
export type ExternalCommand = (
  args: string[],
  stdin: string,
  state: ShellState,
  context: ExternalContext,
) => Omit<ShellResult, 'clear'>;
