import { describe, expect, it } from 'vitest';
import { LineEditor } from './lineEditor';

const UP = '\x1b[A';
const DOWN = '\x1b[B';
const LEFT = '\x1b[D';

function typed(editor: LineEditor, text: string) {
  return editor.handle(text);
}

describe('LineEditor', () => {
  it('escribe y envía la línea con Enter', () => {
    const e = new LineEditor();
    typed(e, 'docker ps');
    expect(e.handle('\r')).toMatchObject([{ type: 'submit', line: 'docker ps' }]);
    expect(e.buffer).toBe('');
  });

  it('borra con Backspace y edita en el medio con las flechas', () => {
    const e = new LineEditor();
    typed(e, 'dockr');
    e.handle(LEFT);
    e.handle('e');
    expect(e.buffer).toBe('docker');
    e.handle('\x7f');
    expect(e.buffer).toBe('dockr');
  });

  it('recorre el historial con flechas y conserva el borrador', () => {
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

  it('no guarda líneas vacías ni duplicados consecutivos en el historial', () => {
    const e = new LineEditor();
    typed(e, 'ls\r');
    typed(e, 'ls\r');
    typed(e, '   \r');
    e.handle(UP);
    e.handle(UP);
    expect(e.buffer).toBe('ls');
  });

  it('Ctrl+C interrumpe y descarta la línea', () => {
    const e = new LineEditor();
    typed(e, 'docker logs');
    expect(e.handle('\x03')).toMatchObject([{ type: 'interrupt', line: 'docker logs' }]);
    expect(e.buffer).toBe('');
  });

  it('Ctrl+L pide limpiar la pantalla sin perder la línea', () => {
    const e = new LineEditor();
    typed(e, 'ls');
    expect(e.handle('\x0c')).toMatchObject([{ type: 'clear' }]);
    expect(e.buffer).toBe('ls');
  });

  it('un pegado con varias líneas envía cada una', () => {
    const e = new LineEditor();
    const actions = e.handle('cd /tmp\r\nls\r');
    expect(actions.filter((a) => a.type === 'submit')).toMatchObject([
      { type: 'submit', line: 'cd /tmp' },
      { type: 'submit', line: 'ls' },
    ]);
  });

  it('render redibuja el prompt y ubica el cursor', () => {
    const e = new LineEditor();
    typed(e, 'abc');
    e.handle(LEFT);
    expect(e.render({ prompt: '$ ', cols: 80 })).toBe('\r\x1b[J$ abc\x1b[5G');
  });

  describe('líneas más largas que el ancho de la terminal', () => {
    const view = { prompt: '$ ', cols: 10 };

    it('al pasar de fila, el redibujo vuelve al inicio de la línea antes de limpiar', () => {
      const e = new LineEditor();
      e.handle('a'.repeat(9), view); // "$ " + 9 = 11 caracteres: dos filas
      expect(e.render(view)).toBe(`\x1b[1A\r\x1b[J$ ${'a'.repeat(9)}\x1b[2G`);
    });

    it('si la línea llena justo la fila, baja el cursor a la fila siguiente', () => {
      const e = new LineEditor();
      const [last] = e.handle('a'.repeat(8), view).slice(-1); // 10 caracteres exactos
      expect(last).toEqual({ type: 'render', text: `\r\x1b[J$ ${'a'.repeat(8)}\r\n\x1b[1G` });
    });

    it('con el cursor en una fila anterior, Enter baja hasta el final antes de saltar', () => {
      const e = new LineEditor();
      e.handle('a'.repeat(15), view); // 17 caracteres: dos filas
      e.handle('\x01', view); // Ctrl+A: cursor a la primera fila
      expect(e.handle('\r', view)).toEqual([
        { type: 'submit', line: 'a'.repeat(15), text: '\x1b[1B\r\n' },
      ]);
    });

    it('un pegado de varias líneas calcula cada dibujo con el estado de ese momento', () => {
      const e = new LineEditor();
      const actions = e.handle('ls\rpwd', view);
      expect(actions.at(-1)).toEqual({ type: 'render', text: '\r\x1b[J$ pwd\x1b[6G' });
    });
  });
});
