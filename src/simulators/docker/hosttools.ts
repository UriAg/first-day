/**
 * The host tools that read the server's memory and its kernel log (Act 9, P9-3 and P9-5):
 * `free` (procps-ng 4.0.4, Ubuntu 24.04), `dmesg`, `journalctl` (systemd 255) and rsyslog's
 * `/var/log/kern.log`, plus the honest answers for the tools a real server has that the
 * simulator does not model (`top`, `vmstat`…) and for rebooting it.
 *
 * Only on a host whose world has a kernel model (`DockerWorld.kernel`): elsewhere the shell keeps
 * answering as before.
 */
import {
  putNode,
  removeNode,
  simulatorMessage,
  type ExternalCommand,
  type FileNode,
  type ShellState,
  type VirtualFS,
} from '../shell';
import { hostMemory, type HostMemory } from './hostmem';
import {
  ctimePrefix,
  isKillLine,
  journalPrefix,
  renderMessage,
  rfc3339Prefix,
  uptimePrefix,
} from './kernel';
import type { Behaviors, DockerWorld, KernelMessage, SimEvent } from './types';

const result = (state: ShellState, stdout: string, stderr: string, exitCode: number) => ({
  state,
  stdout,
  stderr,
  exitCode,
});

const msg = (text: string) => simulatorMessage(text);

/** The answer for a real tool the act does not model (script, section 12). */
export const UNAVAILABLE = (what: string) =>
  `${what} todavía no está disponible: probá free -h o docker stats --no-stream.`;

/** Paths of a real server the simulator does not model, with the same answer. */
export const UNMODELED_PATHS = ['/proc', '/sys'];

// --- free (procps-ng 4.0.4) ---

const UNITS = ['B', 'K', 'M', 'G', 'T', 'P', 'E'];

/** procps-ng's `scale_size` for `-h` (binary units): the shortest that fits in 4 or 5 chars. */
export function scaleSize(kb: number): string {
  const bytes = kb * 1024;
  const plain = `${bytes}B`;
  if (plain.length <= 4) return plain;
  for (let i = 1; i < UNITS.length; i++) {
    const value = bytes / 1024 ** i;
    const decimal = `${value.toFixed(1)}${UNITS[i]}i`;
    if (decimal.length <= 5) return decimal;
    const whole = `${Math.trunc(value)}${UNITS[i]}i`;
    if (whole.length <= 5) return whole;
  }
  return plain;
}

type FreeUnit = 'b' | 'k' | 'm' | 'g' | 'h';

function scaled(kb: number, unit: FreeUnit): string {
  switch (unit) {
    case 'h':
      return scaleSize(kb);
    case 'b':
      return String(kb * 1024);
    case 'k':
      return String(kb);
    case 'm':
      return String(Math.floor(kb / 1024));
    case 'g':
      return String(Math.floor(kb / 1024 / 1024));
  }
}

const kbOf = (bytes: number) => Math.round(bytes / 1024);

/** `free`'s table: the label in 8 columns, each number right-aligned in 12. */
export function renderFree(
  memory: HostMemory,
  swap: number,
  unit: FreeUnit,
  total: boolean,
): string {
  const cols = (label: string, values: number[]) =>
    label.padEnd(8) + values.map((v) => ' ' + scaled(v, unit).padStart(11)).join('') + '\n';
  const mem = [
    kbOf(memory.total),
    kbOf(memory.total) - kbOf(memory.available),
    kbOf(memory.free),
    kbOf(memory.shared),
    kbOf(memory.cache),
    kbOf(memory.available),
  ];
  const swapKb = kbOf(swap);
  const swapRow = [swapKb, 0, swapKb];
  let out =
    '               total        used        free      shared  buff/cache   available\n' +
    cols('Mem:', mem) +
    cols('Swap:', swapRow);
  if (total) {
    out += cols('Total:', [(mem[0] ?? 0) + swapKb, mem[1] ?? 0, (mem[2] ?? 0) + swapKb]);
  }
  return out;
}

const FREE_UNITS: Record<string, FreeUnit> = {
  '-b': 'b',
  '--bytes': 'b',
  '-k': 'k',
  '--kibi': 'k',
  '-m': 'm',
  '--mebi': 'm',
  '-g': 'g',
  '--gibi': 'g',
  '-h': 'h',
  '--human': 'h',
};

function freeCommand(
  world: () => DockerWorld,
  behaviors: Behaviors,
  events: SimEvent[],
): ExternalCommand {
  return (args, _stdin, state) => {
    let unit: FreeUnit = 'k';
    let total = false;
    const flags = args.flatMap((a) =>
      /^-[a-zA-Z]{2,}$/.test(a) ? [...a.slice(1)].map((c) => `-${c}`) : [a],
    );
    for (const flag of flags) {
      const u = FREE_UNITS[flag];
      if (u) unit = u;
      else if (flag === '-t' || flag === '--total') total = true;
      else if (flag === '-V' || flag === '--version') {
        return result(state, 'free from procps-ng 4.0.4\n', '', 0);
      } else {
        return result(state, '', msg(`free ${flag} todavía no está disponible: probá free -h.`), 1);
      }
    }
    const w = world();
    const memory = hostMemory(w, behaviors);
    if (!memory) return result(state, '', msg(UNAVAILABLE('free')), 1);
    events.push({
      type: 'memory.free',
      at: w.now,
      total: memory.total,
      used: memory.used,
      free: memory.free,
      shared: memory.shared,
      cache: memory.cache,
      available: memory.available,
      system: memory.system,
      containers: memory.containers,
    });
    return result(state, renderFree(memory, w.host?.swap ?? 0, unit, total), '', 0);
  };
}

// --- dmesg (util-linux 2.39) ---

function dmesgCommand(world: () => DockerWorld, events: SimEvent[]): ExternalCommand {
  return (args, _stdin, state) => {
    if (state.user !== 'root') {
      return result(state, '', 'dmesg: read kernel buffer failed: Operation not permitted\n', 1);
    }
    let ctime = false;
    for (const arg of args) {
      if (arg === '-T' || arg === '--ctime') ctime = true;
      else
        return result(
          state,
          '',
          msg(`dmesg ${arg} todavía no está disponible: probá sudo dmesg -T.`),
          1,
        );
    }
    const w = world();
    const kernel = w.kernel;
    if (!kernel) return result(state, '', msg(UNAVAILABLE('dmesg')), 1);
    const messages = kernel.messages.filter((m) => m.source === 'kernel');
    events.push(readEvent('dmesg', messages, kernel.boot, w.now));
    const out = messages
      .map((m) => renderMessage(ctime ? ctimePrefix(m) : uptimePrefix(m, kernel.boot), m.text))
      .join('');
    return result(state, out, '', 0);
  };
}

function readEvent(
  via: 'dmesg' | 'journalctl',
  messages: KernelMessage[],
  fallback: number,
  at: number,
): SimEvent {
  const first = messages[0];
  const last = messages.at(-1);
  return {
    type: 'kernel.read',
    at,
    via,
    from: first ? Math.floor(first.us / 1000) : fallback,
    to: last ? Math.floor(last.us / 1000) : fallback,
    kills: messages.filter((m) => isKillLine(m.text)).length,
  };
}

// --- journalctl (systemd 255) ---

const JOURNAL_DENIED =
  'Hint: You are currently not seeing messages from other users and the system.\n' +
  "      Users in groups 'adm', 'systemd-journal' can see all messages.\n" +
  '      Pass -q to turn off this notice.\n';
const NO_FILES = 'No journal files were opened due to insufficient permissions.\n';

const DAY = 86_400_000;

/**
 * A `--since`/`--until` value, as systemd parses it (UTC: prod-01's clock), or undefined. The
 * forms people use: `YYYY-MM-DD [HH:MM[:SS]]`, `HH:MM[:SS]` (today), `today`, `yesterday`, `now`,
 * `-1h`, `-30min`, `1 hour ago`.
 */
export function parseJournalTime(text: string, now: number): number | undefined {
  const t = text.trim();
  const today = Math.floor(now / DAY) * DAY;
  if (t === 'now') return now;
  if (t === 'today') return today;
  if (t === 'yesterday') return today - DAY;
  if (t === 'tomorrow') return today + DAY;
  const date = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  if (date) {
    const [, y, mo, d, h = '0', mi = '0', s = '0'] = date;
    return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  }
  const time = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t);
  if (time) {
    const [, h, mi, s = '0'] = time;
    return today + ((Number(h) * 60 + Number(mi)) * 60 + Number(s)) * 1000;
  }
  const units: Record<string, number> = {
    s: 1000,
    sec: 1000,
    second: 1000,
    seconds: 1000,
    m: 60_000,
    min: 60_000,
    minute: 60_000,
    minutes: 60_000,
    h: 3_600_000,
    hour: 3_600_000,
    hours: 3_600_000,
    d: DAY,
    day: DAY,
    days: DAY,
  };
  const relative = /^([-+])?\s*(\d+)\s*([a-z]+)(\s+ago)?$/.exec(t);
  if (relative) {
    const [, sign, n, unit = '', ago] = relative;
    const ms = units[unit];
    if (ms === undefined) return undefined;
    const back = sign === '-' || ago !== undefined;
    return now + (back ? -1 : 1) * Number(n) * ms;
  }
  return undefined;
}

interface JournalOptions {
  kernelOnly: boolean;
  since?: number;
  until?: number;
  grep?: string;
  caseSensitive?: boolean;
  lines?: number;
  quiet: boolean;
}

type Parsed = { ok: true; options: JournalOptions } | { ok: false; stderr: string; code: number };

function parseJournal(args: string[], now: number): Parsed {
  const options: JournalOptions = { kernelOnly: false, quiet: false };
  const fail = (stderr: string, code = 1): Parsed => ({ ok: false, stderr, code });
  const unsupported = (flag: string) =>
    fail(msg(`journalctl ${flag} todavía no está disponible: probá sudo journalctl -k.`));
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    const eq = arg.indexOf('=');
    const long = arg.startsWith('--') && eq > 0 ? arg.slice(0, eq) : arg;
    const inline = arg.startsWith('--') && eq > 0 ? arg.slice(eq + 1) : undefined;
    const value = (): string | undefined => {
      if (inline !== undefined) return inline;
      if (/^-[a-zA-Z]./.test(arg)) return arg.slice(2);
      i++;
      return args[i];
    };
    const short = /^-[a-zA-Z]/.test(arg) && !arg.startsWith('--') ? arg.slice(0, 2) : arg;
    if (long === '-k' || long === '--dmesg') options.kernelOnly = true;
    else if (/^-[kq]+$/.test(arg)) {
      if (arg.includes('k')) options.kernelOnly = true;
      if (arg.includes('q')) options.quiet = true;
    } else if (long === '--no-pager') continue;
    else if (long === '-q' || long === '--quiet') options.quiet = true;
    else if (long === '-b' || long === '--boot') {
      const next = inline ?? args[i + 1];
      if (next !== undefined && /^(-?\d+|[0-9a-f]{32}|all)$/.test(next)) {
        if (inline === undefined) i++;
        if (!['0', '-0', 'all'].includes(next)) {
          return fail(
            msg(`journalctl -b ${next} todavía no está disponible: probá sudo journalctl -k -b.`),
          );
        }
      }
    } else if (short === '-S' || long === '--since' || short === '-U' || long === '--until') {
      const text = value();
      if (text === undefined) return fail(`journalctl: option '${long}' requires an argument\n`);
      const time = parseJournalTime(text, now);
      if (time === undefined) return fail(`Failed to parse timestamp: ${text}\n`);
      if (short === '-S' || long === '--since') options.since = time;
      else options.until = time;
    } else if (short === '-g' || long === '--grep') {
      const text = value();
      if (text === undefined) return fail(`journalctl: option '${long}' requires an argument\n`);
      options.grep = text;
    } else if (long === '--case-sensitive') {
      options.caseSensitive = inline === undefined ? true : !['no', 'false', '0'].includes(inline);
    } else if (short === '-n' || long === '--lines') {
      // `-n` takes an optional count: 10 without one.
      const text =
        inline ??
        (arg.length > 2 && !arg.startsWith('--') ? arg.slice(2) : undefined) ??
        (/^\+?\d+$/.test(args[i + 1] ?? '') ? args[++i] : undefined);
      if (text === undefined) options.lines = 10;
      else if (/^\+?\d+$/.test(text)) options.lines = Number(text.replace('+', ''));
      else if (text === 'all') delete options.lines;
      else return fail(`Failed to parse lines '${text}'\n`);
    } else if (long === '-e' || long === '--pager-end') options.lines ??= 1000;
    else if (short === '-u' || long === '--unit' || long === '--user-unit') {
      return fail(msg('journalctl -u todavía no está disponible: probá sudo journalctl -k.'));
    } else return unsupported(arg);
  }
  return { ok: true, options };
}

function journalctlCommand(world: () => DockerWorld, events: SimEvent[]): ExternalCommand {
  return (args, _stdin, state) => {
    const w = world();
    const parsed = parseJournal(args, w.now);
    if (!parsed.ok) return result(state, '', parsed.stderr, parsed.code);
    const { options } = parsed;
    if (state.user !== 'root') {
      return result(state, '', (options.quiet ? '' : JOURNAL_DENIED) + NO_FILES, 1);
    }
    const kernel = w.kernel;
    if (!kernel) return result(state, '', msg(UNAVAILABLE('journalctl')), 1);
    let messages = kernel.messages.filter((m) => !options.kernelOnly || m.source === 'kernel');
    if (options.since !== undefined)
      messages = messages.filter((m) => m.us >= (options.since ?? 0) * 1000);
    if (options.until !== undefined)
      messages = messages.filter((m) => m.us <= (options.until ?? 0) * 1000);
    if (options.grep !== undefined) {
      // Smart case: case-insensitive unless the pattern has an uppercase letter.
      const sensitive = options.caseSensitive ?? /[A-Z]/.test(options.grep);
      let re: RegExp;
      try {
        re = new RegExp(options.grep, sensitive ? '' : 'i');
      } catch {
        return result(state, '', `Failed to compile pattern '${options.grep}'\n`, 1);
      }
      messages = messages.filter((m) => re.test(m.text));
    }
    if (options.lines !== undefined)
      messages = messages.slice(Math.max(0, messages.length - options.lines));
    events.push(readEvent('journalctl', messages, w.now, w.now));
    if (!messages.length) return result(state, '-- No entries --\n', '', 0);
    const host = state.host;
    return result(
      state,
      messages.map((m) => renderMessage(journalPrefix(m, host), m.text)).join(''),
      '',
      0,
    );
  };
}

// --- /var/log/kern.log (rsyslog) ---

export const KERN_LOG = '/var/log/kern.log';

/** rsyslog's kern.log: every kernel message since boot, one line per line, RFC 3339 prefix. */
export function kernLogNode(world: DockerWorld, host: string): FileNode | undefined {
  const kernel = world.kernel;
  if (!kernel) return undefined;
  const content = kernel.messages
    .filter((m) => m.source === 'kernel')
    .map((m) => renderMessage(rfc3339Prefix(m, host), m.text, true))
    .join('');
  const last = kernel.messages.at(-1);
  return {
    kind: 'file',
    content,
    mode: '640',
    owner: 'syslog',
    group: 'adm',
    mtime: last ? Math.floor(last.us / 1000) : kernel.boot,
    managed: 'kern.log lo escribe rsyslog con lo que dice el kernel: no se edita a mano.',
  };
}

// --- The rest ---

const unavailable =
  (name: string): ExternalCommand =>
  (_args, _stdin, state) =>
    result(state, '', msg(UNAVAILABLE(name)), 1);

/** Rebooting the server would cut the store: the simulator never does it. */
const noReboot =
  (name: string): ExternalCommand =>
  (args, _stdin, state) => {
    if (name === 'systemctl' && !['reboot', 'poweroff', 'halt', 'kexec'].includes(args[0] ?? '')) {
      return result(
        state,
        '',
        msg(
          'systemctl existe en un servidor real, pero no está disponible en esta terminal simulada. Escribí help para ver los comandos que podés usar',
        ),
        127,
      );
    }
    const what = name === 'systemctl' ? `systemctl ${args[0] ?? ''}` : name;
    return result(
      state,
      '',
      msg(
        `${what} reiniciaría o apagaría ${state.host} y cortaría todo lo que corre ahí: en este escenario no se hace.`,
      ),
      1,
    );
  };

/** The host tools of a world with a kernel model (none otherwise). */
export function hostTools(
  world: () => DockerWorld,
  behaviors: Behaviors,
  events: SimEvent[],
): Record<string, ExternalCommand> {
  if (!world().kernel) return {};
  return {
    free: freeCommand(world, behaviors, events),
    dmesg: dmesgCommand(world, events),
    journalctl: journalctlCommand(world, events),
    top: unavailable('top'),
    htop: unavailable('htop'),
    ps: unavailable('ps'),
    vmstat: unavailable('vmstat'),
    swapon: unavailable('swapon'),
    uptime: unavailable('uptime'),
    reboot: noReboot('reboot'),
    shutdown: noReboot('shutdown'),
    poweroff: noReboot('poweroff'),
    systemctl: noReboot('systemctl'),
  };
}

/** The host's files with rsyslog's kern.log as the kernel log is now (a host with a kernel). */
export function withKernLog(fs: VirtualFS, world: DockerWorld, host: string): VirtualFS {
  const node = kernLogNode(world, host);
  return node ? putNode(fs, KERN_LOG, node) : fs;
}

/** The host's files without kern.log (it lives in the world). */
export function withoutKernLog(fs: VirtualFS, world: DockerWorld): VirtualFS {
  return world.kernel ? removeNode(fs, KERN_LOG) : fs;
}
