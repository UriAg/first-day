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

  it('a shell inside a container has its own history; leaving it brings back the outer one', () => {
    const e = new LineEditor();
    e.scope('notebook', true);
    typed(e, 'ssh prod-01\r');
    e.scope('prod-01', true);
    typed(e, 'docker exec -it lumen-api sh\r');
    e.scope('prod-01/abc123');
    e.handle(UP);
    expect(e.buffer).toBe('');
    typed(e, 'npm ls\r');
    typed(e, 'exit\r');
    e.scope('prod-01', true);
    e.handle(UP);
    expect(e.buffer).toBe('docker exec -it lumen-api sh');
    e.handle(UP);
    expect(e.buffer).toBe('docker exec -it lumen-api sh');
    typed(e, '\x03');
    // Another shell in a container starts empty again.
    e.scope('prod-01/abc123');
    e.handle(UP);
    expect(e.buffer).toBe('');
    // Back on the notebook: its own history; the server's login shell keeps its own.
    e.scope('notebook', true);
    e.handle(UP);
    expect(e.buffer).toBe('ssh prod-01');
    typed(e, '\x03');
    e.scope('prod-01', true);
    e.handle(UP);
    expect(e.buffer).toBe('docker exec -it lumen-api sh');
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

  describe('Ctrl+D', () => {
    it('on an empty line is end of input', () => {
      const e = new LineEditor();
      expect(e.handle('\x04')).toMatchObject([{ type: 'eof' }]);
    });

    it('with text it deletes the character under the cursor, like bash', () => {
      const e = new LineEditor();
      typed(e, 'docker');
      e.handle(LEFT + LEFT);
      const actions = e.handle('\x04');
      expect(actions[0]?.type).toBe('render');
      expect(e.buffer).toBe('dockr');
    });
  });

  describe('Tab completion', () => {
    const completer = (before: string) => {
      const word = before.split(' ').at(-1) ?? '';
      const all = ['docker', 'demo-app', 'demo-cache'];
      const candidates = all.filter((c) => c.startsWith(word));
      if (candidates.length === 0) return null;
      if (candidates.length === 1) return { word: candidates[0] ?? '', unique: true, candidates };
      return { word: 'demo-', unique: false, candidates };
    };

    it('a single candidate completes and adds a space', () => {
      const e = new LineEditor();
      e.completer = completer;
      typed(e, 'doc');
      e.handle('\t');
      expect(e.buffer).toBe('docker ');
      expect(e.cursor).toBe(7);
    });

    it('several candidates complete the common prefix; the second Tab lists them', () => {
      const e = new LineEditor();
      e.completer = completer;
      typed(e, 'docker logs d');
      e.handle('\t');
      expect(e.buffer).toBe('docker logs demo-');
      expect(e.handle('\t')).toEqual([]);
      const [list] = e.handle('\t', { prompt: '$ ', cols: 80 });
      expect(list?.text).toMatch(/demo-app {4}demo-cache/);
      expect(list?.text).toMatch(/\$ docker logs demo-/);
      expect(e.buffer).toBe('docker logs demo-');
    });

    it('a key between the two Tabs does not list', () => {
      const e = new LineEditor();
      e.completer = completer;
      typed(e, 'docker logs demo-');
      e.handle('\t');
      e.handle('x');
      e.handle('\x7f');
      expect(e.handle('\t')).toEqual([]);
    });

    it('without a completer, Tab does nothing', () => {
      const e = new LineEditor();
      typed(e, 'doc');
      expect(e.handle('\t')).toEqual([]);
      expect(e.buffer).toBe('doc');
    });
  });
});
