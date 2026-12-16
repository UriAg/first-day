/**
 * Output helpers that copy the Docker CLI: go-units durations and sizes, Go's tabwriter,
 * RFC 3339 timestamps and Go's `strconv.Quote`.
 */
import type { PortBinding } from './types';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** go-units `HumanDuration`, used for "Up 2 days" and "2 days ago". */
export function humanDuration(ms: number): string {
  const seconds = Math.floor(ms / SECOND);
  if (seconds < 1) return 'Less than a second';
  if (seconds === 1) return '1 second';
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = Math.floor(ms / MINUTE);
  if (minutes === 1) return 'About a minute';
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.round(ms / HOUR);
  if (hours === 1) return 'About an hour';
  if (hours < 48) return `${hours} hours`;
  if (hours < 24 * 7 * 2) return `${Math.floor(hours / 24)} days`;
  if (hours < 24 * 30 * 2) return `${Math.floor(hours / 24 / 7)} weeks`;
  if (hours < 24 * 365 * 2) return `${Math.floor(hours / 24 / 30)} months`;
  return `${Math.floor(ms / HOUR / 24 / 365)} years`;
}

/** Go's `%.Ng`: N significant digits, no trailing zeros. */
function goG(value: number, precision: number): string {
  return String(Number(value.toPrecision(precision)));
}

/** go-units `HumanSizeWithPrecision` (decimal units), as `docker images` uses it. */
export function humanSize(bytes: number, precision = 3): string {
  const units = ['B', 'kB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes;
  let i = 0;
  while (value >= 1000 && i < units.length - 1) {
    value /= 1000;
    i++;
  }
  return `${goG(value, precision)}${units[i] ?? 'B'}`;
}

/** go-units `BytesSize` (binary units), as `docker stats` uses it: "256MiB". */
export function bytesSize(bytes: number): string {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${goG(value, 4)}${units[i] ?? 'B'}`;
}

/**
 * Deterministic nanoseconds for a timestamp: real ones look random, and ms padded with zeros
 * would look fake. Derived from the time itself so the same instant always prints the same.
 */
function nanos(ms: number, salt = 0): string {
  const subMs = ms % 1000;
  let x = (Math.floor(ms / 1000) * 2654435761 + subMs * 40503 + salt * 97) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  const extra = x % 1_000_000;
  return String(subMs * 1_000_000 + extra).padStart(9, '0');
}

/** RFC 3339 with nanoseconds in UTC, as Docker prints it: `2025-12-08T09:40:01.123456789Z`. */
export function rfc3339Nano(ms: number, salt = 0): string {
  const iso = new Date(ms).toISOString(); // 2025-12-08T09:40:01.123Z
  return `${iso.slice(0, 19)}.${nanos(ms, salt)}Z`;
}

/** `docker ps --format '{{.CreatedAt}}'`: `2025-12-05 18:20:11 +0000 UTC`. */
export function goTime(ms: number): string {
  const iso = new Date(ms).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} +0000 UTC`;
}

/** `units.Ellipsis`-like truncation used by the Docker CLI (rune count, ends with "…"). */
export function ellipsis(text: string, max: number): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  return chars.slice(0, max - 1).join('') + '…';
}

/**
 * Go's `strconv.Quote` for the plain ASCII strings commands use: backslashes, quotes and the
 * usual control characters escaped (a logrus message with a line break prints `\n`).
 */
export function goQuote(text: string): string {
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return '"' + escaped + '"';
}

/**
 * Go's text/tabwriter with the settings of the Docker CLI tables
 * (minwidth 10, tabwidth 1, padding 3, padchar ' '). Cells are separated by '\t'.
 * The last cell of each line is not padded.
 */
export function tabwrite(rows: string[][]): string {
  const widths: number[] = [];
  for (const row of rows) {
    row.slice(0, -1).forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, cell.length + 3, 10);
    });
  }
  return rows
    .map((row) =>
      row.map((cell, i) => (i < row.length - 1 ? cell.padEnd(widths[i] ?? 0) : cell)).join(''),
    )
    .map((line) => line + '\n')
    .join('');
}

/** Ports column of `docker ps`: published first as `0.0.0.0:80->80/tcp, [::]:80->80/tcp`. */
export function formatPorts(exposed: string[], bindings: PortBinding[]): string {
  const parts: string[] = [];
  const published = new Set<string>();
  for (const b of bindings) {
    published.add(`${b.containerPort}/${b.protocol}`);
    parts.push(`${b.hostIp}:${b.hostPort}->${b.containerPort}/${b.protocol}`);
    if (b.hostIp === '0.0.0.0') parts.push(`[::]:${b.hostPort}->${b.containerPort}/${b.protocol}`);
  }
  for (const port of exposed) if (!published.has(port)) parts.push(port);
  return parts.join(', ');
}

/** Deterministic 64-hex id from a seed (container, image, network ids). */
export function hexId(seed: string): string {
  let out = '';
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let round = 0; out.length < 64; round++) {
    for (let i = 0; i < seed.length; i++) {
      const c = seed.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + round), 0x5bd1e995) >>> 0;
    }
    h1 = Math.imul(h1 ^ round, 0x27d4eb2d) >>> 0;
    out += ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
    h2 = (h2 + h1) >>> 0;
  }
  return out.slice(0, 64);
}

export const shortId = (id: string): string => id.slice(0, 12);
