/**
 * Log line formats of Lumen's apps, copied from the real tools: NestJS's ConsoleLogger and
 * nginx's combined access log.
 */

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** NestJS ConsoleLogger timestamp (en-US locale): `12/05/2025, 6:20:14 PM`. */
function nestDate(time: number): string {
  const d = new Date(time);
  const hour = d.getUTCHours() % 12 || 12;
  const ampm = d.getUTCHours() < 12 ? 'AM' : 'PM';
  return `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${d.getUTCFullYear()}, ${hour}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} ${ampm}`;
}

/**
 * ANSI colors of Nest's ConsoleLogger (cli-colors.util): the level paints the pid, the level and
 * the message; the context is always yellow. Nest 10 colors unless NO_COLOR is set, even without a
 * TTY, so the escape codes are in the container's real logs and `docker logs` shows them. `DEBUG`
 * is bright magenta (Act 8's `LOG_LEVEL: debug`).
 */
const ESC = '\x1b';
const paint = (code: number, text: string) => `${ESC}[${code}m${text}${ESC}[39m`;
const LEVEL_COLOR = { LOG: 32, WARN: 33, ERROR: 31, DEBUG: 95 } as const;

/** `[Nest] 1  - 12/05/2025, 6:20:14 PM     LOG [Context] message`, with Nest's colors. */
export function nestLine(
  time: number,
  context: string,
  message: string,
  level: keyof typeof LEVEL_COLOR = 'LOG',
): string {
  const color = LEVEL_COLOR[level];
  return (
    paint(color, '[Nest] 1  - ') +
    `${nestDate(time)} ` +
    paint(color, level.padStart(7)) +
    ' ' +
    paint(33, `[${context}] `) +
    paint(color, message)
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** nginx combined log format. */
export function accessLine(
  time: number,
  client: string,
  req: string,
  status: number,
  bytes: number,
  agent: string,
): string {
  const d = new Date(time);
  const stamp = `${pad(d.getUTCDate())}/${MONTHS[d.getUTCMonth()] ?? ''}/${d.getUTCFullYear()}:${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000`;
  return `${client} - - [${stamp}] "${req} HTTP/1.1" ${status} ${bytes} "-" "${agent}"`;
}
