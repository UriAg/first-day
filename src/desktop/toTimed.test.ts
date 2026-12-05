import { describe, expect, it } from 'vitest';
import { toTimed } from './useShellSession';

describe('output played back in time', () => {
  it('turns simulated times into delays from the first chunk', () => {
    expect(
      toTimed([
        { text: 'a', at: 1_000 },
        { text: 'b' },
        { text: 'c', at: 1_100 },
        { text: 'd', at: 4_800 },
      ]),
    ).toEqual([
      { text: 'a', delay: 0 },
      { text: 'b', delay: 0 },
      { text: 'c', delay: 100 },
      { text: 'd', delay: 3_800 },
    ]);
  });

  it('output without times is written at once', () => {
    expect(toTimed([{ text: 'a' }, { text: 'b' }])).toBeUndefined();
  });
});
