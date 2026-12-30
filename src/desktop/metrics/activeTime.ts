/**
 * How long an act was really played, across reloads: the time between keys and clicks, leaving
 * out the long pauses. Only a range is sent.
 */
import { storage } from '../storage';

/** A longer pause without a key or a click counts as this much. */
export const PAUSE_MS = 2 * 60_000;

const RANGES = [10, 20, 30, 45];

const key = (slug: string) => `primer-dia.active.${slug}`;

export function minutesRange(ms: number): string {
  const minutes = ms / 60_000;
  const next = RANGES.find((limit) => minutes < limit);
  if (next === undefined) return `${String(RANGES.at(-1))}-or-more`;
  const from = RANGES[RANGES.indexOf(next) - 1] ?? 0;
  return `${String(from)}-to-${String(next)}`;
}

/** Time played in the act so far; another act's does not count. */
export function readActive(slug: string, act: number): number {
  try {
    const saved = JSON.parse(storage()?.getItem(key(slug)) ?? 'null') as unknown;
    if (typeof saved !== 'object' || saved === null) return 0;
    const { act: of, ms } = saved as { act?: unknown; ms?: unknown };
    return of === act && typeof ms === 'number' && Number.isFinite(ms) ? ms : 0;
  } catch {
    return 0;
  }
}

export function writeActive(slug: string, act: number, ms: number): void {
  try {
    storage()?.setItem(key(slug), JSON.stringify({ act, ms }));
  } catch {
    // Without room the range comes out short; nothing else depends on it.
  }
}
