import { describe, expect, it } from 'vitest';
import { LineEditor } from './lineEditor';

const UP = '\x1b[A';
const DOWN = '\x1b[B';
const LEFT = '\x1b[D';

function typed(editor: LineEditor, text: string) {
  return editor.handle(text);
}

describe('LineEditor', () => {
  it('types and submits the line with Enter', () => {
    const e = new LineEditor();
    typed(e, 'docker ps');
    expect(e.handle('\r')).toMatchObject([{ type: 'submit', line: 'docker ps' }]);
    expect(e.buffer).toBe('');
  });

  it('deletes with Backspace and edits in the middle with the arrows', () => {
    const e = new LineEditor();
    typed(e, 'dockr');
    e.handle(LEFT);
    e.handle('e');
    expect(e.buffer).toBe('docker');
    e.handle('\x7f');
    expect(e.buffer).toBe('dockr');
  });

  it('walks the history with the arrows and keeps the draft', () => {
    const e = new LineEditor();
    typed(e, 'ls\r');
    typed(e, 'pwd\r');
    typed(e, 'cat');
    e.handle(UP);
    expect(e.buffer).toBe('pwd');
    e.handle(UP);
    expect(e.buffer).toBe('ls');
    e.handle(UP);
    expect(e.buffer).toBe('ls');
    e.handle(DOWN);
    e.handle(DOWN);
    expect(e.buffer).toBe('cat');
  });

  it('does not store empty lines or consecutive duplicates in the history', () => {
    const e = new LineEditor();
    typed(e, 'ls\r');
    typed(e, 'ls\r');
    typed(e, '   \r');
    e.handle(UP);
    e.handle(UP);
    expect(e.buffer).toBe('ls');
  });

  it('Ctrl+C interrupts and discards the line', () => {
    const e = new LineEditor();
    typed(e, 'docker logs');
    expect(e.handle('\x03')).toMatchObject([{ type: 'interrupt', line: 'docker logs' }]);
    expect(e.buffer).toBe('');
  });

  it('Ctrl+L clears the screen without losing the line', () => {
    const e = new LineEditor();
    typed(e, 'ls');
    expect(e.handle('\x0c')).toMatchObject([{ type: 'clear' }]);
    expect(e.buffer).toBe('ls');
  });

  it('a multi-line paste submits each line', () => {
    const e = new LineEditor();
    const actions = e.handle('cd /tmp\r\nls\r');
    expect(actions.filter((a) => a.type === 'submit')).toMatchObject([
      { type: 'submit', line: 'cd /tmp' },
      { type: 'submit', line: 'ls' },
    ]);
  });

  it('render redraws the prompt and places the cursor', () => {
    const e = new LineEditor();
    typed(e, 'abc');
    e.handle(LEFT);
    expect(e.render({ prompt: '$ ', cols: 80 })).toBe('\r\x1b[J$ abc\x1b[5G');
  });

  describe('lines longer than the terminal width', () => {
    const view = { prompt: '$ ', cols: 10 };

    it('after wrapping, the redraw goes back to the line start before clearing', () => {
      const e = new LineEditor();
      e.handle('a'.repeat(9), view); // "$ " + 9 = 11 characters: two rows
      expect(e.render(view)).toBe(`\x1b[1A\r\x1b[J$ ${'a'.repeat(9)}\x1b[2G`);
    });

    it('if the line exactly fills the row, the cursor moves to the next row', () => {
      const e = new LineEditor();
      const [last] = e.handle('a'.repeat(8), view).slice(-1); // exactly 10 characters
      expect(last).toEqual({ type: 'render', text: `\r\x1b[J$ ${'a'.repeat(8)}\r\n\x1b[1G` });
    });

    it('with the cursor on an earlier row, Enter moves to the end before the newline', () => {
      const e = new LineEditor();
      e.handle('a'.repeat(15), view); // 17 characters: two rows
      e.handle('\x01', view); // Ctrl+A: cursor to the first row
      expect(e.handle('\r', view)).toEqual([
        { type: 'submit', line: 'a'.repeat(15), text: '\x1b[1B\r\n' },
      ]);
    });

    it('a multi-line paste computes each render with the state at that moment', () => {
      const e = new LineEditor();
      const actions = e.handle('ls\rpwd', view);
      expect(actions.at(-1)).toEqual({ type: 'render', text: '\r\x1b[J$ pwd\x1b[6G' });
    });
  });
});
