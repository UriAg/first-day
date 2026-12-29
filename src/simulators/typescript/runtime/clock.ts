import type { Timers } from './timers';

/** The simulated present: Thursday, December 3, 2026, 12:00 UTC. */
export const DEFAULT_NOW = Date.UTC(2026, 11, 3, 12);

const LOCALE = 'en-US';

export interface Clock {
  now(): number;
  set(ms: number): void;
}

type Callable = (this: unknown, ...args: unknown[]) => unknown;

/**
 * Replaces the realm's `Date` and the default zone and language of `Intl`, so the same code gives
 * the same result on any computer: the time is the simulated one, and the local zone is UTC, as in
 * a server or a CI machine.
 */
export function installClock(realm: typeof globalThis, clock: Clock): void {
  const RealDate = realm.Date;
  const proto = RealDate.prototype as unknown as Record<string, Callable>;

  for (const name of Object.getOwnPropertyNames(proto)) {
    const utc = proto[name.replace(/^(get|set)(?!UTC|Time)/, '$1UTC')];
    if (/^(get|set)(?!UTC|Time)/.test(name) && utc) define(proto, name, utc);
  }
  const iso = proto.toUTCString as Callable;
  define(proto, 'getTimezoneOffset', function (this: Date) {
    return Number.isNaN(this.getTime()) ? NaN : 0;
  } as Callable);
  define(proto, 'getYear', function (this: Date) {
    return this.getUTCFullYear() - 1900;
  } as Callable);
  // "Thu, 03 Dec 2026 12:00:00 GMT", in the order `toString` uses.
  const parts = (date: unknown) => {
    const match = /^(\w+), (\d+) (\w+) (-?\d+) ([\d:]+)/.exec(String(iso.call(date)));
    if (!match) return undefined;
    const [, weekday, day, month, year, time] = match;
    return {
      date: `${weekday} ${month} ${day} ${year}`,
      time: `${time} GMT+0000 (Coordinated Universal Time)`,
    };
  };
  define(proto, 'toString', function () {
    const text = parts(this);
    return text ? `${text.date} ${text.time}` : 'Invalid Date';
  });
  define(proto, 'toDateString', function () {
    return parts(this)?.date ?? 'Invalid Date';
  });
  define(proto, 'toTimeString', function () {
    return parts(this)?.time ?? 'Invalid Date';
  });
  for (const name of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']) {
    const real = proto[name] as Callable;
    define(proto, name, function (locale, options) {
      return real.call(this, locale ?? LOCALE, withZone(options));
    });
  }

  const parse = (text: string) => parseAsUtc(text, (value) => RealDate.parse(value));
  const time = (args: unknown[]): number => {
    if (args.length === 0) return clock.now();
    if (args.length > 1) return RealDate.UTC(...(args as [number, number]));
    const [value] = args;
    if (value instanceof RealDate) return value.getTime();
    const primitive =
      typeof value === 'object' && value !== null ? toPrimitive(value) : (value as string | number);
    return typeof primitive === 'string' ? parse(primitive) : new RealDate(primitive).getTime();
  };
  const SimulatedDate = function Date(this: unknown, ...args: unknown[]): unknown {
    if (!new.target) return new RealDate(clock.now()).toString();
    return Reflect.construct(RealDate, [time(args)], new.target);
  };
  Object.defineProperty(SimulatedDate, 'length', { value: 7 });
  Object.defineProperty(SimulatedDate, 'prototype', { value: proto, writable: false });
  define(SimulatedDate, 'now', () => clock.now());
  define(SimulatedDate, 'parse', (text) => parse(String(text)));
  define(SimulatedDate, 'UTC', RealDate.UTC as Callable);
  define(proto, 'constructor', SimulatedDate as Callable);
  define(realm, 'Date', SimulatedDate as Callable);

  installIntl(realm);
}

const withZone = (options: unknown): Intl.DateTimeFormatOptions => {
  const given = (options ?? {}) as Intl.DateTimeFormatOptions;
  return { ...given, timeZone: given.timeZone ?? 'UTC' };
};

function installIntl(realm: typeof globalThis): void {
  const intl = realm.Intl as unknown as Record<string, unknown>;
  for (const name of Object.getOwnPropertyNames(intl)) {
    const Real = intl[name];
    if (typeof Real !== 'function' || !('supportedLocalesOf' in Real)) continue;
    const isDate = name === 'DateTimeFormat';
    const args = ([locale, options]: unknown[]) => [
      locale ?? LOCALE,
      isDate ? withZone(options) : options,
    ];
    const Pinned = new Proxy(Real, {
      construct: (target, given, newTarget) => Reflect.construct(target, args(given), newTarget),
      apply: (target, self, given) => Reflect.apply(target, self, args(given)) as unknown,
    });
    define(intl, name, Pinned as unknown as Callable);
    define(Real.prototype as object, 'constructor', Pinned as unknown as Callable);
  }

  const pinLocale = (proto: object, name: string, position: number) => {
    const methods = proto as Record<string, Callable>;
    const real = methods[name] as Callable;
    define(proto, name, function (...args) {
      while (args.length < position) args.push(undefined);
      args[position] ??= LOCALE;
      return real.apply(this, args);
    });
  };
  pinLocale(realm.Number.prototype, 'toLocaleString', 0);
  pinLocale(realm.BigInt.prototype, 'toLocaleString', 0);
  pinLocale(realm.String.prototype, 'localeCompare', 1);
  pinLocale(realm.String.prototype, 'toLocaleUpperCase', 0);
  pinLocale(realm.String.prototype, 'toLocaleLowerCase', 0);
}

/** A date text without a zone is local time, and local time is UTC here. */
function parseAsUtc(text: string, parse: (text: string) => number): number {
  const value = text.trim();
  if (/^[+-]?\d{4,6}(-\d\d){0,2}$/.test(value)) return parse(value); // ISO date alone: already UTC
  if (/^[+-]?\d{4,6}-\d\d-\d\dT[\d:.,]+$/.test(value)) return parse(`${value}Z`);
  const hasZone =
    /\b(GMT|UTC?|[ECMP][SD]T)\b/i.test(value) ||
    /\dZ$/i.test(value) ||
    /\d:\d\d.*[+-]\d\d:?\d\d\b/.test(value);
  if (hasZone) return parse(value);
  const utc = parse(`${value} UTC`);
  return Number.isNaN(utc) ? NaN : utc;
}

function toPrimitive(value: object): string | number {
  const custom = (value as { [Symbol.toPrimitive]?: (hint: string) => string | number })[
    Symbol.toPrimitive
  ];
  if (custom) return custom.call(value, 'default');
  const plain = value.valueOf() as unknown;
  return typeof plain === 'object' ? String(value) : (plain as string | number);
}

function define(target: object, name: string, value: Callable): void {
  Object.defineProperty(target, name, {
    value,
    writable: true,
    configurable: true,
    enumerable: false,
  });
}

/** Real time (fixed, moved only by the timers that fire) and the fake one of `vi`. */
export class SimulatedClock implements Clock {
  private fake: number | undefined;

  constructor(
    private start: number,
    private readonly timers: Timers,
  ) {}

  now(): number {
    return this.fake ?? this.start + this.timers.elapsed;
  }

  set(ms: number): void {
    this.fake = ms;
  }

  /** Another moment, for another run. */
  restart(ms: number): void {
    this.start = ms;
    this.fake = undefined;
  }

  useReal(): void {
    this.fake = undefined;
  }
}
