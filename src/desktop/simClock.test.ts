import { describe, expect, it } from 'vitest';
import { createSimClock } from './simClock';

describe('the simulated clock', () => {
  it('advances with real time and jumps forward to a later act, never back', () => {
    let real = 1_000;
    const clock = createSimClock(50_000, () => real);
    real += 500;
    expect(clock.now()).toBe(50_500);
    clock.advanceTo(90_000);
    expect(clock.now()).toBe(90_000);
    real += 1_000;
    expect(clock.now()).toBe(91_000);
    clock.advanceTo(60_000);
    expect(clock.now()).toBe(91_000);
  });
});
