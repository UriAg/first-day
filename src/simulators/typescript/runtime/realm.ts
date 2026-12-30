import { formatConsole } from './inspect';
import type { Attempt, ConsoleLine } from './protocol';
import type { Timers } from './timers';

/** The globals of the language itself. Anything else (the browser's, Node's) is taken away. */
const LANGUAGE = new Set(
  `Object Function Array Number parseFloat parseInt Infinity NaN undefined Boolean String Symbol Date
  Promise RegExp Error AggregateError EvalError RangeError ReferenceError SyntaxError TypeError
  URIError globalThis JSON Math Intl ArrayBuffer SharedArrayBuffer Atomics Uint8Array Int8Array
  Uint16Array Int16Array Uint32Array Int32Array Float32Array Float64Array Uint8ClampedArray
  BigUint64Array BigInt64Array DataView Map BigInt Set WeakMap WeakSet WeakRef FinalizationRegistry
  Proxy Reflect decodeURI decodeURIComponent encodeURI encodeURIComponent escape unescape eval
  isFinite isNaN`.split(/\s+/),
);

const CONNECTIONS = ['XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'importScripts'];

const MAX_LINES = 1000;
const MAX_LINE = 10_000;
const MAX_ATTEMPTS = 200;

export interface Recorder {
  console(line: ConsoleLine): void;
  attempt(attempt: Attempt, stack: string): void;
}

/**
 * Leaves only the language, plus our console, timers and a network that never connects. Returns how
 * to begin again, for a realm that runs more than one project.
 */
export function installRealm(
  realm: typeof globalThis,
  timers: Timers,
  record: Recorder,
): () => void {
  strip(realm);

  let lines = 0;
  const logger =
    (level: ConsoleLine['level']) =>
    (...args: unknown[]) => {
      if (++lines > MAX_LINES) return;
      const text = formatConsole(args);
      record.console({
        level,
        text: text.length > MAX_LINE ? `${text.slice(0, MAX_LINE)}…` : text,
      });
    };
  put(realm, 'console', {
    log: logger('log'),
    info: logger('info'),
    warn: logger('warn'),
    error: logger('error'),
    debug: logger('debug'),
  });

  let attempts = 0;
  const attempt = (kind: Attempt['kind'], api: string, detail: unknown) => {
    if (++attempts > MAX_ATTEMPTS) return;
    record.attempt({ kind, api, detail: String(detail).slice(0, 500) }, new Error().stack ?? '');
  };

  put(realm, 'fetch', (target: unknown) => {
    const address =
      typeof target === 'object' && target !== null && 'url' in target ? target.url : target;
    attempt('network', 'fetch', address);
    return Promise.reject(new TypeError('fetch failed')); // Node's words when it cannot connect
  });
  for (const api of CONNECTIONS) {
    put(realm, api, function (address?: unknown) {
      attempt('network', api, address ?? '');
      throw new Error(`simulador: \`${api}\` no funciona acá: el código corre sin red.`);
    });
  }

  const schedule =
    (api: string, repeat: boolean) =>
    (callback: unknown, delay?: unknown, ...args: unknown[]) => {
      attempt('timer', api, Number(delay ?? 0));
      return timers.add(callback, Number(delay), args, repeat);
    };
  put(realm, 'setTimeout', schedule('setTimeout', false));
  put(realm, 'setInterval', schedule('setInterval', true));
  put(realm, 'setImmediate', (callback: unknown, ...args: unknown[]) => {
    attempt('timer', 'setImmediate', 0);
    return timers.add(callback, 0, args, false);
  });
  for (const api of ['clearTimeout', 'clearInterval', 'clearImmediate']) {
    put(realm, api, (id: unknown) => {
      timers.clear(id);
    });
  }

  let random = seededRandom();
  realm.Math.random = () => random();
  return () => {
    lines = 0;
    attempts = 0;
    random = seededRandom();
  };
}

function strip(realm: object): void {
  for (
    let owner: object | null = realm;
    owner && owner !== Object.prototype;
    owner = Object.getPrototypeOf(owner) as object | null
  ) {
    for (const name of Object.getOwnPropertyNames(owner)) {
      if (LANGUAGE.has(name) || name === 'constructor') continue;
      Reflect.deleteProperty(owner, name);
    }
  }
}

export function put(realm: object, name: string, value: unknown): void {
  Object.defineProperty(realm, name, {
    value,
    writable: true,
    configurable: true,
    enumerable: false,
  });
}

/** mulberry32: the same numbers in every run. */
function seededRandom(): () => number {
  let state = 0x5eed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
