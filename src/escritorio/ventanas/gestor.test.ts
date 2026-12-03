import { describe, expect, it } from 'vitest';
import {
  createDesktop,
  visibleRect,
  windowsReducer,
  type DesktopState,
  type WindowAction,
} from './gestor';

const AREA = { width: 1200, height: 800 };

function nth(state: DesktopState, index: number) {
  const win = state.windows[index];
  if (!win) throw new Error(`no hay ventana ${index}`);
  return win;
}

function apply(...actions: WindowAction[]): DesktopState {
  return actions.reduce(windowsReducer, createDesktop(AREA));
}

const open = (id: string): WindowAction => ({
  type: 'open',
  id,
  rect: { x: 100, y: 100, width: 600, height: 400 },
});

describe('gestor de ventanas', () => {
  it('abrir enfoca la ventana nueva y la pone al frente', () => {
    const s = apply(open('terminal'), open('charla'));
    expect(s.focusedId).toBe('charla');
    expect(s.windows.find((w) => w.id === 'charla')?.z).toBeGreaterThan(
      s.windows.find((w) => w.id === 'terminal')?.z ?? Infinity,
    );
  });

  it('abrir una app que ya está abierta no duplica la ventana: la muestra y la enfoca', () => {
    const s = apply(
      open('terminal'),
      open('charla'),
      { type: 'minimize', id: 'terminal' },
      open('terminal'),
    );
    expect(s.windows).toHaveLength(2);
    expect(s.windows.find((w) => w.id === 'terminal')?.minimized).toBe(false);
    expect(s.focusedId).toBe('terminal');
  });

  it('minimizar pasa el foco a la ventana visible de más arriba', () => {
    const s = apply(open('a'), open('b'), open('c'), { type: 'minimize', id: 'c' });
    expect(s.focusedId).toBe('b');
  });

  it('el botón del panel minimiza la ventana enfocada y restaura las demás', () => {
    let s = apply(open('a'), open('b'));
    s = windowsReducer(s, { type: 'activate', id: 'b' });
    expect(s.windows.find((w) => w.id === 'b')?.minimized).toBe(true);
    s = windowsReducer(s, { type: 'activate', id: 'b' });
    expect(s.windows.find((w) => w.id === 'b')?.minimized).toBe(false);
    expect(s.focusedId).toBe('b');
    s = windowsReducer(s, { type: 'activate', id: 'a' });
    expect(s.focusedId).toBe('a');
  });

  it('cerrar saca la ventana y enfoca la siguiente', () => {
    const s = apply(open('a'), open('b'), { type: 'close', id: 'b' });
    expect(s.windows.map((w) => w.id)).toEqual(['a']);
    expect(s.focusedId).toBe('a');
  });

  it('maximizar ocupa toda el área y al restaurar vuelve al tamaño anterior', () => {
    let s = apply(open('a'), { type: 'toggleMaximize', id: 'a' });
    const win = () => nth(s, 0);
    expect(visibleRect(win(), AREA)).toEqual({ x: 0, y: 0, width: 1200, height: 800 });
    s = windowsReducer(s, { type: 'toggleMaximize', id: 'a' });
    expect(visibleRect(win(), AREA)).toEqual({ x: 100, y: 100, width: 600, height: 400 });
  });

  it('acomodar en mitades se adapta si cambia el tamaño del escritorio', () => {
    let s = apply(
      open('a'),
      open('b'),
      { type: 'snap', id: 'a', layout: 'left' },
      {
        type: 'snap',
        id: 'b',
        layout: 'right',
      },
    );
    expect(visibleRect(nth(s, 0), s.area)).toEqual({ x: 0, y: 0, width: 600, height: 800 });
    s = windowsReducer(s, { type: 'setArea', area: { width: 1001, height: 700 } });
    expect(visibleRect(nth(s, 1), s.area)).toEqual({ x: 500, y: 0, width: 501, height: 700 });
  });

  it('arrastrar una ventana acomodada la suelta con su tamaño libre', () => {
    const s = apply(
      open('a'),
      { type: 'snap', id: 'a', layout: 'left' },
      { type: 'move', id: 'a', x: 50, y: 60 },
    );
    expect(s.windows[0]).toMatchObject({
      layout: 'normal',
      rect: { x: 50, y: 60, width: 600, height: 400 },
    });
  });

  it('la barra de título nunca queda fuera de alcance', () => {
    const s = apply(open('a'), { type: 'move', id: 'a', x: -5000, y: -50 });
    expect(nth(s, 0).rect.x).toBe(80 - 600);
    expect(nth(s, 0).rect.y).toBe(0);
    const t = windowsReducer(s, { type: 'move', id: 'a', x: 5000, y: 5000 });
    expect(nth(t, 0).rect).toMatchObject({ x: 1200 - 80, y: 800 - 36 });
  });

  it('redimensionar respeta el tamaño mínimo', () => {
    const s = apply(open('a'), { type: 'resize', id: 'a', width: 10, height: 10 });
    expect(nth(s, 0).rect).toMatchObject({ width: 320, height: 200 });
  });

  it('ignora acciones sobre ventanas que no existen', () => {
    const s = apply(open('a'));
    for (const type of ['focus', 'minimize', 'activate', 'toggleMaximize'] as const) {
      expect(windowsReducer(s, { type, id: 'nope' })).toBe(s);
    }
  });
});
