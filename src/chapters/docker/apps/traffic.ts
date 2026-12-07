/**
 * The store's customers, deterministic: the same instant always has the same traffic, so the
 * snapshot's history and the live logs come from the same source.
 * No personal data: clients use documentation IP ranges (RFC 5737) and orders are numbers.
 */

const MINUTE = 60_000;

/** Small deterministic hash → [0, 1). */
export function noise(seed: number): number {
  let x = (seed * 2654435761) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

const AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
];

export interface Visit {
  time: number;
  client: string;
  agent: string;
  method: 'GET' | 'POST';
  /** Path as the browser asks it from `web`. */
  path: string;
}

/** How busy the store is at a given hour (UTC): quiet at night, busier in the evening. */
function activity(time: number): number {
  const hour = new Date(time).getUTCHours();
  if (hour < 7) return 0.08;
  if (hour < 12) return 0.35;
  if (hour < 18) return 0.45;
  return 0.6;
}

/** Visits in [from, to): at most one per minute slot. */
export function visits(from: number, to: number): Visit[] {
  const result: Visit[] = [];
  for (let slot = Math.ceil(from / MINUTE); slot * MINUTE < to; slot++) {
    if (noise(slot) >= activity(slot * MINUTE)) continue;
    const time = slot * MINUTE + Math.floor(noise(slot + 7) * 59_000);
    if (time < from || time >= to) continue;
    const pick = noise(slot + 13);
    const product = 100 + Math.floor(noise(slot + 17) * 240);
    const path =
      pick < 0.3
        ? '/'
        : pick < 0.65
          ? '/api/products'
          : pick < 0.93
            ? `/api/products/${product}`
            : '/api/checkout';
    const block = noise(slot + 19) < 0.5 ? '203.0.113' : '198.51.100';
    result.push({
      time,
      client: `${block}.${1 + Math.floor(noise(slot + 23) * 250)}`,
      agent: AGENTS[Math.floor(noise(slot + 29) * AGENTS.length)] ?? '',
      method: path === '/api/checkout' ? 'POST' : 'GET',
      path,
    });
  }
  return result;
}

/** Order numbers grow with time, so later orders always have higher numbers. */
export function orderNumber(time: number): number {
  return 10_000 + Math.floor((time - Date.UTC(2025, 10, 1)) / (17 * MINUTE));
}

// script gap: section 9 says `lumen.orders` "grows by one about every 2 minutes with the store's
// deterministic traffic (the same purchases that feed queue:emails since Act 3)", but the visits
// above give far fewer checkouts. The orders are a schedule of their own, one every 2 minutes, 90 s
// into each slot (18342 at 09:30 gives 18347 by 09:41:07, as section 9 says); they only reach the
// database (the email queue keeps its own counts from Act 3).
const ORDER_EVERY = 2 * MINUTE;
const ORDER_OFFSET = 90_000;

/** Orders of the schedule placed at or before `t` (an absolute count, for differences). */
export const ordersPlaced = (t: number): number => Math.floor((t - ORDER_OFFSET) / ORDER_EVERY);

/** The times orders arrive in [from, to). */
export function orderTimes(from: number, to: number): number[] {
  const times: number[] = [];
  for (let k = ordersPlaced(from - 1) + 1; k * ORDER_EVERY + ORDER_OFFSET < to; k++) {
    times.push(k * ORDER_EVERY + ORDER_OFFSET);
  }
  return times;
}
