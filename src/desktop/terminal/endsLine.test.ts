import { describe, expect, it } from 'vitest';
import { endsLine } from './output';

describe('where the prompt goes after a command', () => {
  it('a trailing control sequence does not hide the last newline (no blank line)', () => {
    expect(endsLine(' ✔ Container lumen-api Started\r\n\x1b[?25h')).toBe(true);
    expect(endsLine('hola\r\n')).toBe(true);
    expect(endsLine('sin salto')).toBe(false);
    expect(endsLine('sin salto\x1b[0m')).toBe(false);
  });
});
