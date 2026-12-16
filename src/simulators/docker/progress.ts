/**
 * Compose's progress output, on stderr (Compose v5.8, reference/outputs):
 * - without a terminal, one plain line per event: ` Container lumen-api Recreate ` (with the
 *   leading and trailing space);
 * - in a terminal, the live view of `tty-up-d-recreates-api.txt`: a `[+] up N/M` header and one
 *   line per resource with a spinner or ✔, its state and its timer at the right edge. It is
 *   redrawn every 100 ms, rewriting only the lines that changed.
 */
import type { Out } from './output';

export interface ProgressEvent {
  at: number;
  /** `Container lumen-api`, `Network lumen_default`. */
  resource: string;
  status: string;
  done: boolean;
  /** Compose reports it as a warning (`Network … Resource is still in use`). */
  warning?: boolean;
  /** Compose reports it as an error (` Container <c> Error response from daemon: …`). */
  error?: boolean;
}

const ESC = '\x1b';
const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const FRAME_MS = 100;
/** How fast the spinner turns (one frame each). */
const SPINNER_MS = 120;

const green = (text: string) => `${ESC}[32m${text}${ESC}[0m`;
const yellow = (text: string) => `${ESC}[33m${text}${ESC}[0m`;
const blue = (text: string) => `${ESC}[34m${text}${ESC}[0m`;
const red = (text: string) => `${ESC}[31m${text}${ESC}[0m`;

export function writePlain(out: Out, events: ProgressEvent[]): void {
  for (const e of events) out.write('stderr', ` ${e.resource} ${e.status} \n`, e.at);
}

interface Row {
  resource: string;
  first: number;
  status: string;
  done: boolean;
  doneAt: number;
  warning: boolean;
  error: boolean;
}

function rowsAt(events: ProgressEvent[], time: number): Row[] {
  const rows: Row[] = [];
  for (const e of events) {
    if (e.at > time) break;
    let row = rows.find((r) => r.resource === e.resource);
    if (!row) {
      row = {
        resource: e.resource,
        first: e.at,
        status: e.status,
        done: e.done,
        doneAt: e.at,
        warning: false,
        error: false,
      };
      rows.push(row);
    }
    row.status = e.status;
    row.done = e.done;
    row.doneAt = e.at;
    row.warning = e.warning ?? false;
    row.error = e.error ?? false;
  }
  return rows;
}

function rowText(row: Row, width: number, columns: number, time: number): string {
  const elapsed = (row.done ? row.doneAt : time) - row.first;
  const timer = `${(elapsed / 1000).toFixed(1)}s`;
  // A warning ends with a yellow `!`. TODO(reference): capture a TTY `down` whose network is
  // still in use (C7-01 was captured plain only): the icon and the status's color.
  // An error ends with a red `✘`. TODO(reference): C7-19, a TTY capture of a failed rename plan.
  const icon = row.error
    ? red('✘')
    : row.warning
      ? yellow('!')
      : row.done
        ? green('✔')
        : yellow(SPINNER[Math.floor(elapsed / SPINNER_MS) % 10] ?? '⠋');
  const status = row.error
    ? red(row.status)
    : row.warning
      ? yellow(row.status)
      : row.done
        ? green(row.status)
        : row.status;
  const visible = 1 + 1 + 1 + width + 1 + row.status.length;
  const pad = Math.max(1, columns - visible - timer.length);
  return ` ${icon} ${row.resource.padEnd(width)} ${status}${' '.repeat(pad)}${blue(timer)}`;
}

/**
 * The terminal view: one chunk per redraw, at the time it is drawn. `title` is the command
 * (`up`, `restart`…); `end` is when the command finished (the last redraw).
 */
export function writeTty(
  out: Out,
  events: ProgressEvent[],
  title: string,
  start: number,
  end: number,
  columns: number,
): string[] {
  if (events.length === 0) return [];
  const times: number[] = [];
  for (let t = start + FRAME_MS; t < end; t += FRAME_MS) times.push(t);
  times.push(end);
  const drawn = ttyFrames(events, title, times, columns, []);
  for (const chunk of drawn.chunks) out.write('stderr', chunk.text, chunk.at);
  return drawn.previous;
}

export const PROGRESS_FRAME_MS = FRAME_MS;

/**
 * Redraws of the terminal view at `times`, after the frame `previous` (empty: the first). Only
 * the lines that changed are rewritten. Returns the chunks and the last frame drawn.
 */
export function ttyFrames(
  events: ProgressEvent[],
  title: string,
  times: number[],
  columns: number,
  last: string[],
): { chunks: { text: string; at: number }[]; previous: string[] } {
  const chunks: { text: string; at: number }[] = [];
  let previous = last;
  for (const time of times) {
    const rows = rowsAt(events, time);
    if (rows.length === 0) continue;
    const width = Math.max(...rows.map((r) => r.resource.length));
    const done = rows.filter((r) => r.done).length;
    const lines = [
      `[+] ${title} ${done}/${rows.length}`,
      ...rows.map((r) => rowText(r, width, columns, time)),
    ];
    let text = `${ESC}[?25l`;
    if (previous.length === 0) {
      text += `${ESC}[0G` + lines.map((l) => `${ESC}[2K${l}\n`).join('');
    } else {
      text += `${ESC}[${previous.length}A${ESC}[0G`;
      text += lines.map((l, i) => (previous[i] === l ? '\n' : `${ESC}[2K${l}\n`)).join('');
    }
    text += `${ESC}[?25h`;
    chunks.push({ text, at: time });
    previous = lines;
  }
  return { chunks, previous };
}

/**
 * Plain lines or the live view, as Compose decides: the view only when stderr is a terminal.
 * Returns the last frame of the view (for a command that keeps drawing, `up --wait`).
 */
export function writeProgress(
  out: Out,
  events: ProgressEvent[],
  options: { tty: boolean; title: string; start: number; end: number; columns: number },
): string[] {
  if (options.tty)
    return writeTty(out, events, options.title, options.start, options.end, options.columns);
  writePlain(out, events);
  return [];
}
