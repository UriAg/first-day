/**
 * The `json-file` log driver (Docker's default), as bytes on the host (script section 11, D159;
 * reference/outputs/act8-04…10). The rules live here:
 * - Every line a container prints is one JSON object in `<id>-json.log`
 *   (`{"log":"…\n","stream":"stdout","time":"…"}`), so the file grows by more than the text.
 * - The driver's options are the container's `HostConfig.LogConfig`, fixed at creation: without
 *   `max-size` the file never rotates. With it, the file is rotated when it reaches that size
 *   (decimal units: `10m` is 10,000,000 bytes) and at most `max-file` files are kept (default 1:
 *   the same file starts again).
 * - The daemon opens the file when the container starts and closes it when the process ends.
 *   `rm` of the open file frees nothing: the daemon keeps writing to the removed file, and its
 *   bytes are freed when it closes it. Meanwhile `docker logs` cannot open the path.
 * - `truncate` frees the bytes at once; the daemon goes on counting what it wrote since it opened
 *   the file, so `docker logs --tail` reads past the end and finds nothing (act8-08).
 */
import { byteLength } from '../shell';
import { rfc3339Nano } from './format';
import type { Container, LogConfig, LogFiles, LogLine } from './types';

/** The daemon's default when `daemon.json` says nothing (Docker's defaults: no rotation). */
export const DEFAULT_LOG_CONFIG: LogConfig = { type: 'json-file', config: {} };

export const logConfigOf = (c: Container): LogConfig => c.config.logConfig ?? DEFAULT_LOG_CONFIG;

/** The path of a container's log, as `inspect`'s `.LogPath` prints it. */
export const logPath = (id: string): string => `/var/lib/docker/containers/${id}/${id}-json.log`;

/** Bytes one line takes in the file: its JSON object and a newline. */
export function jsonLineBytes(line: LogLine): number {
  return (
    byteLength(
      JSON.stringify({ log: `${line.text}\n`, stream: line.stream, time: rfc3339Nano(line.time) }),
    ) + 1
  );
}

/**
 * go-units `FromHumanSize`, which `json-file` uses for `max-size`: decimal units (`10m` =
 * 10,000,000 bytes). Undefined for something it would reject.
 */
export function fromHumanSize(text: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)\s*([kKmMgGtTpP]?)[bB]?$/.exec(text.trim());
  if (!match) return undefined;
  const unit = { '': 1, k: 1e3, m: 1e6, g: 1e9, t: 1e12, p: 1e15 }[
    (match[2] ?? '').toLowerCase() as '' | 'k' | 'm' | 'g' | 't' | 'p'
  ];
  return Math.floor(Number(match[1]) * unit);
}

/**
 * Options the daemon's `json-file` driver accepts at container creation (moby's
 * `jsonfilelog.ValidateLogOpt`, plus `mode` and `max-buffer-size`, which every driver takes).
 */
const JSON_FILE_OPTS = [
  'max-file',
  'max-size',
  'compress',
  'labels',
  'labels-regex',
  'env',
  'env-regex',
  'tag',
  'mode',
  'max-buffer-size',
];

/**
 * Why the daemon refuses to create a container with this log configuration (its error, without
 * `Error response from daemon: `), or undefined. Only `json-file` is modeled.
 * TODO(reference): C9-E2, the daemon's text.
 */
export function logConfigError(config: LogConfig): string | undefined {
  if (config.type !== 'json-file') return undefined;
  const unknown = Object.keys(config.config)
    .sort()
    .find((k) => !JSON_FILE_OPTS.includes(k));
  return unknown === undefined
    ? undefined
    : `unknown log opt '${unknown}' for json-file log driver`;
}

/**
 * What the simulator cannot run of a log configuration it accepts (another driver, a value of
 * `max-size`, `max-file` or `compress` the driver would refuse when the container starts): the
 * honest message's text, or undefined.
 */
export function unmodeledLogConfig(config: LogConfig): string | undefined {
  if (config.type !== 'json-file')
    return `el driver de logs ${config.type} todavía no está disponible en este escenario: acá funciona json-file`;
  const { 'max-size': size, 'max-file': files, compress } = config.config;
  const bad =
    (size !== undefined && fromHumanSize(size) === undefined && 'max-size') ||
    (files !== undefined && !/^[1-9]\d*$/.test(files.trim()) && 'max-file') ||
    (compress !== undefined &&
      !/^(true|false|1|0|t|f|TRUE|FALSE|True|False)$/.test(compress) &&
      'compress');
  return bad
    ? `ese valor de ${bad} todavía no está disponible en este escenario: probá con un tamaño como 10m y una cantidad como 3`
    : undefined;
}

/** The rotation the container was created with, if any (`json-file` with `max-size`). */
export function rotationOf(c: Container): { maxSize: number; maxFile: number } | undefined {
  const config = logConfigOf(c);
  if (config.type !== 'json-file') return undefined;
  const maxSize = fromHumanSize(config.config['max-size'] ?? '');
  if (maxSize === undefined || maxSize <= 0) return undefined;
  const maxFile = Math.max(1, Number.parseInt(config.config['max-file'] ?? '1', 10) || 1);
  return { maxSize, maxFile };
}

/** The container's log files (derived from its lines if the world never tracked them). */
export function logFilesOf(c: Container): LogFiles {
  if (c.logFile) return c.logFile;
  return {
    current: { size: c.logs.reduce((n, l) => n + jsonLineBytes(l), 0), since: c.created },
  };
}

/** Bytes the log takes on disk: the files that exist, plus a removed one the daemon holds. */
export function logDiskBytes(c: Container): number {
  const files = logFilesOf(c);
  const rotated = (files.rotated ?? []).reduce((n, f) => n + f.size, 0);
  return rotated + (files.removed === 'closed' ? 0 : files.current.size);
}

/** Bytes a removed log still takes while the daemon holds it (`df` counts them, `du` does not). */
export function heldLogBytes(c: Container): number {
  const files = logFilesOf(c);
  return files.removed === 'open' ? files.current.size : 0;
}

/** The size `ls -l` and `du` see for the current file (none when it was removed). */
export function visibleLogBytes(c: Container): number | undefined {
  const files = logFilesOf(c);
  return files.removed ? undefined : files.current.size;
}

/**
 * The daemon writes `bytes` to the log, spread evenly over (`from`, `to`]: the file grows and,
 * with `max-size`, rotates at the moments it reaches it. Returns the new files.
 */
export function growLog(
  c: Container,
  bytes: number,
  from: number,
  to: number,
): { files: LogFiles; cutoff?: number } {
  let files = logFilesOf(c);
  if (bytes <= 0) return { files };
  const rotation = rotationOf(c);
  const truncated = files.daemonSize !== undefined;
  const daemonSize = truncated ? { daemonSize: (files.daemonSize ?? 0) + bytes } : {};
  if (!rotation || files.removed === 'open') {
    // A removed file goes on growing where nobody sees it; without rotation the file just grows.
    return {
      files: {
        ...files,
        current: { ...files.current, size: files.current.size + bytes, written: to },
        ...(rotation ? {} : daemonSize),
      },
    };
  }
  const rate = to > from ? bytes / (to - from) : Infinity;
  let current = { ...files.current };
  let rotated = [...(files.rotated ?? [])];
  let left = bytes;
  let t = from;
  // The daemon counts the bytes it wrote since it opened the file: past a truncation that count
  // is above `max-size`, so the next write rotates the (small) file at once.
  let size = truncated ? (files.daemonSize ?? current.size) : current.size;
  let rotations = 0;
  const rotateAt = (at: number) => {
    rotations++;
    if (rotation.maxFile > 1) rotated = [current, ...rotated].slice(0, rotation.maxFile - 1);
    current = { size: 0, since: at, written: at };
    size = 0;
  };
  if (size >= rotation.maxSize) rotateAt(t);
  while (left > 0) {
    const room = rotation.maxSize - size;
    if (left < room) {
      current.size += left;
      size += left;
      break;
    }
    t += rate === Infinity ? 0 : room / rate;
    left -= room;
    current.size += room;
    rotateAt(Math.min(to, Math.round(t)));
    // A long stretch rotates many times: only the last files survive, so skip whole files.
    const whole = Math.floor(left / rotation.maxSize);
    if (whole > rotation.maxFile + 1) {
      const skip = whole - rotation.maxFile - 1;
      left -= skip * rotation.maxSize;
      t += rate === Infinity ? 0 : (skip * rotation.maxSize) / rate;
      rotations += skip;
    }
  }
  current.written = to;
  files = { current, ...(rotated.length ? { rotated } : {}) };
  if (!rotations) return { files: truncated ? { ...files, daemonSize: size } : files };
  const oldest = rotated[rotated.length - 1] ?? current;
  return { files, cutoff: oldest.since };
}

/** What a container's log becomes when it is truncated to `size` (0) at `now`. */
export function truncateLog(c: Container, size: number, now: number): Container {
  const files = logFilesOf(c);
  const daemonSize = files.daemonSize ?? files.current.size;
  const kept = c.logs.filter((l) => l.time < files.current.since);
  return {
    ...c,
    logs: size === 0 ? kept : c.logs,
    logFile: {
      ...files,
      current: { size, since: size === 0 ? now : files.current.since },
      // Only a running container's daemon is writing: a stopped one opens the file afresh.
      ...(c.state.status === 'running' ? { daemonSize } : {}),
    },
  };
}

/** `rm` of the log file: the daemon keeps it open while the container runs. */
export function removeLog(c: Container): Container {
  const files = logFilesOf(c);
  const open = c.state.status === 'running' || c.state.status === 'paused';
  if (open) return { ...c, logFile: { ...files, removed: 'open' } };
  // Nobody holds it: the bytes are free and its lines are gone.
  return {
    ...c,
    logs: c.logs.filter((l) => l.time < files.current.since),
    logFile: { ...files, removed: 'closed', current: { size: 0, since: files.current.since } },
  };
}

/** The process ended: the daemon closes the file (a removed one lets its bytes go). */
export function closeLog(c: Container): Container {
  if (!c.logFile) return c;
  const files = c.logFile;
  const rest: LogFiles = { ...files };
  delete rest.daemonSize;
  if (files.removed !== 'open') return { ...c, logFile: rest };
  return {
    ...c,
    logs: c.logs.filter((l) => l.time < files.current.since),
    logFile: { ...rest, removed: 'closed', current: { size: 0, since: files.current.since } },
  };
}

/** The daemon opens the log (a start, or `docker logs` of a stopped container): it exists again. */
export function openLog(c: Container, now: number): Container {
  if (!c.logFile) return c;
  const rest: LogFiles = { ...c.logFile };
  delete rest.daemonSize;
  if (rest.removed !== 'closed') return { ...c, logFile: rest };
  delete rest.removed;
  return { ...c, logFile: { ...rest, current: { size: 0, since: now } } };
}

/**
 * The lines a container has written by `now`. A process's start can lay out its log ahead (MySQL's
 * init, with each line's time); every reader shows only what is already written, as in Docker
 * (Uri's playtest, 2026-12-14: the logs said «ready» while the client still got ERROR 2002).
 */
export function writtenBy(c: Container, now: number): LogLine[] {
  // The file is written in order: everything up to the last line whose time has come. (A start's
  // lines a few ms ahead, followed by a request served now, are all written.)
  let end = c.logs.length;
  while (end > 0 && (c.logs[end - 1]?.time ?? 0) > now) end--;
  return end === c.logs.length ? c.logs : c.logs.slice(0, end);
}

/** Lines `docker logs` can read now, or the daemon's error. */
export function readableLogs(
  c: Container,
  tail: boolean,
  now: number,
): { ok: true; lines: LogLine[] } | { ok: false; error: string } {
  const files = c.logFile;
  if (!files) return { ok: true, lines: writtenBy(c, now) };
  if (files.removed === 'open') {
    return {
      ok: false,
      error: `error from daemon in stream: Error grabbing logs: open ${logPath(c.id)}: no such file or directory\n\n`,
    };
  }
  // The daemon reads the current file up to its own count: past a truncation, `--tail` starts
  // beyond the end and finds nothing (act8-08); a full read finds the lines written since.
  if (files.daemonSize !== undefined && tail) return { ok: true, lines: [] };
  return { ok: true, lines: writtenBy(c, now) };
}
