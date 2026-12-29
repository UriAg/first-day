import { describe, expect, it } from 'vitest';
import type { Ctx } from '../../../engine';
import type { LumenProjectEvent } from '../events';
import { oneVoice, type SaveReaction } from '../reactions';
import { createWorld, type SavedSummary, type SolidWorld } from '../world';

const SAVED: SavedSummary = {
  step: null,
  status: 'done',
  passes: false,
  errors: [],
  failedTests: [],
  failed: [],
  escapes: 0,
  touched: [],
};
const row = (id: string, touched: string, once?: 'act'): SaveReaction => ({
  id,
  ...(once ? { once } : {}),
  applies: (_, saved) => saved.touched.includes(touched),
  say: { from: 'nico', text: id },
});

/** Runs the list as the engine does: in turn, marking at once the ones that speak. */
function hear(rows: SaveReaction[], saves: Partial<SavedSummary>[]): string[] {
  const fired: string[] = [];
  const reactions = oneVoice(rows);
  return saves.map((change) => {
    const said: string[] = [];
    for (const { id, when } of reactions) {
      const ctx = { world: createWorld('act1'), fired: [...fired] };
      const event: LumenProjectEvent = { type: 'project.saved', ...SAVED, ...change };
      if (fired.includes(id)) continue;
      if (!when?.(event, ctx as unknown as Ctx<SolidWorld, LumenProjectEvent>)) continue;
      fired.push(id);
      said.push(id);
    }
    return said.join('+');
  });
}

describe('one voice per save', () => {
  it('lets only the first that applies speak, by its place in the list', () => {
    const rows = [row('one', 'a'), row('two', 'b'), row('three', 'b')];
    expect(hear(rows, [{ touched: ['a', 'b'] }])).toEqual(['one']);
    expect(hear(rows, [{ touched: ['b'] }, { touched: ['a', 'b'] }])).toEqual(['two', 'one']);
  });

  it('is silent when that one already spoke, and does not go on to the next', () => {
    const rows = [row('one', 'a'), row('two', 'b')];
    const both = { touched: ['a', 'b'] };
    expect(hear(rows, [both, both, { touched: ['b'] }])).toEqual(['one', '', 'two']);
  });

  it('one that is once per act leaves its turn after it spoke, and not in the same save', () => {
    const rows = [row('one', 'a', 'act'), row('two', 'b')];
    const both = { touched: ['a', 'b'] };
    expect(hear(rows, [both, both])).toEqual(['one', 'two']);
  });

  it('with compiler errors nobody writes', () => {
    expect(hear([row('one', 'a')], [{ touched: ['a'], errors: [2304] }])).toEqual(['']);
  });
});
