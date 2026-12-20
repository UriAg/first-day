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
  /**
   * Bytes the file really has, when `content` is a shorter stand-in (a 46 MB database dump keeps
   * its structure, not every row: see docs/architecture/simplifications.md). Missing: the UTF-8
   * length of `content`.
   */
  size?: number;
  /**
   * A file a service owns and keeps track of (Docker's metadata under `/var/lib/docker`): writing
   * or removing it by hand answers this simulator message instead.
   */
  managed?: string;
}

export interface DirNode extends NodeMeta {
  kind: 'dir';
  children: Record<string, FsNode>;
  /**
   * Another filesystem is mounted here (`overlay`, `shm`): `du -x` does not go in, and its bytes
   * are not on the disk the directory is on.
   */
  mount?: string;
  /**
   * Bytes under this directory the simulator does not list one by one (a container's merged root
   * filesystem, the pages of a database): `du` counts them, `ls` shows nothing for them.
   */
  hiddenBytes?: number;
  /**
   * A folder a service owns (Docker's, under `/var/lib/docker`): creating something in it or
   * removing it by hand answers this simulator message instead.
   */
  managed?: string;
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
  /**
   * Simulated time, for `ls -l` (older than six months shows the year), `date` and the mtime of
   * files a redirection writes. Missing: always time, and files keep the default mtime.
   */
  now?: number;
  /**
   * How this shell names itself in its own errors (`bash: x: Is a directory`). Default `bash`;
   * the `sh` of a container says `sh`.
   */
  name?: string;
  /**
   * The line of the script a non-interactive bash is running (a container's `sh -c` when its
   * `/bin/sh` is bash 5.1, as in `mysql:8.0`): bash names it in its own errors
   * (`sh: line 1: /x/y: No such file or directory`). Missing: no line in the errors (an
   * interactive shell, or a shell whose wording the simulator keeps without it).
   */
  lineNumber?: number;
  /** Paths mounted read-only (a container's `:ro` binds): writing under them fails. */
  readOnly?: string[];
  /**
   * Files a program owns and the simulator models by their meaning, not their bytes (MySQL's
   * data directory): writing or removing them answers the simulator's honest message.
   */
  managed?: string[];
  /** File mode creation mask, octal (`002` on Ubuntu for a regular user: files `664`). */
  umask?: string;
  /**
   * The user may run commands as root with `sudo`, without a password (sudoers `NOPASSWD`).
   * `false`: not in the sudoers file (sudo's refusal). Missing: `sudo` is not simulated in this
   * shell (the simulator's message).
   */
  sudoer?: boolean;
  /**
   * Paths a real server has that this shell does not model (`/proc/meminfo`, `/sys/fs/cgroup`):
   * a command that names one (or something under it) answers `message` (`{path}`: the path it
   * named), exit 1, instead of pretending the file is missing.
   */
  unmodeled?: { paths: string[]; message: string };
  /**
   * A file the user opened with `nano`/`vi`/`vim`: the terminal shows its editor and clears this.
   * `writable`: the user may save it (nano's «[ File is unwritable ]» otherwise).
   */
  editing?: EditRequest;
}

/** A file open in the terminal's editor. */
export interface EditRequest {
  /** Absolute, normalized path. */
  path: string;
  /** The file as the user typed it (nano names it so in its messages). */
  name: string;
  /** Its content when opened ('' for a new file). */
  content: string;
  writable: boolean;
  /** false: a new file (it is created on save). */
  existed: boolean;
  /** Who opens it (root with `sudo nano`): the owner of a file it creates. */
  user: string;
}

/** An output chunk, in the order it was produced. */
export interface OutputChunk {
  stream: 'stdout' | 'stderr';
  text: string;
  /**
   * Bytes the chunk stands for, when `text` is a shorter stand-in (a dump's rows). A file the
   * chunk is written to gets this size. Missing: the UTF-8 length of `text`.
   */
  bytes?: number;
  /**
   * Simulated time (ms since the epoch) at which the text appears, for commands that take time
   * (`docker compose up -d` draws its progress for seconds). Without it, the text follows the
   * previous chunk at once. A terminal may play the chunks back at these times; showing them all
   * at once gives the same final screen.
   */
  at?: number;
}

/**
 * A line a disk tool printed with a size (`du`, `ls -l`), and the absolute path that size is of,
 * however the user wrote it (relative to the current folder, `.`, a trailing slash). The caller
 * can tell what the user measured from the lines that reached the screen.
 */
export interface MeasuredLine {
  /** Absolute, normalized path of what was measured. */
  path: string;
  /** The line as printed, without its newline. */
  line: string;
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
  /**
   * The line stopped at a command that asked a question on the terminal (`[y/N]`) and waits for
   * the next line typed. Resume with `execute(line, state, externals, { resume })`.
   */
  pending?: PendingInput;
  /** Set by an external that asked (`ask`): what the question was about, for the caller. */
  asked?: AskInfo;
  /** Lines `du` and `ls -l` printed with a size, wherever they went (see `MeasuredLine`). */
  measured?: MeasuredLine[];
}

/** Where a line stopped to wait for an answer, to resume it there. */
export interface PendingInput {
  /** Index of the `&&`/`;` item whose command asked. */
  item: number;
  /** What was asked (see `AskInfo`). */
  ask: AskInfo;
}

/** A question an external command printed and needs answered from the terminal. */
export interface AskInfo {
  /** The command's argv, with its name (`['docker', 'volume', 'prune']`). */
  argv: string[];
  /** Free data the command attaches (what it would remove…), for guards. */
  about?: string;
}

/** Whether stdin and stdout of an external command are the terminal or a pipe. */
export interface ExternalContext {
  stdinIsTTY: boolean;
  stdoutIsTTY: boolean;
  /** false when `2>&1` sends stderr into a pipe, or `2>` to a file. */
  stderrIsTTY: boolean;
  /**
   * The line typed after the command asked on the terminal (see `ShellResult.pending`): the
   * command runs again with it as the answer, and must not print its question again.
   */
  answer?: string;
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
) => Omit<ShellResult, 'clear' | 'pending'>;
