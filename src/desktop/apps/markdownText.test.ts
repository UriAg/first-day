import { describe, expect, it } from 'vitest';
import { parse } from './markdownText';

describe('wiki tables', () => {
  it('an escaped pipe stays inside its cell (GFM)', () => {
    const [table] = parse('| a | b |\n|---|---|\n| x | `journalctl -k \\| grep oom` |');
    expect(table).toEqual({
      kind: 'table',
      head: ['a', 'b'],
      rows: [['x', '`journalctl -k | grep oom`']],
    });
  });
});
