// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { layoutProject } from './layout';
import { ProjectMap, type ProjectMapProps } from './ProjectMap';

const props: ProjectMapProps = {
  modules: [
    { id: 'src/api.ts' },
    { id: 'src/cart/view.ts', owner: 'Ventas', state: 'touched' },
    { id: 'src/cart/types.ts' },
    { id: 'src/rules/cap.ts', watched: true },
    { id: 'src/mail/send.ts' },
  ],
  outside: [{ id: 'clock', label: 'Reloj', kind: 'clock' }],
  imports: [
    { from: 'src/api.ts', to: 'src/cart/view.ts' },
    { from: 'src/api.ts', to: 'src/mail/send.ts' },
    { from: 'src/cart/view.ts', to: 'src/rules/cap.ts' },
    { from: 'src/rules/cap.ts', to: 'clock' },
    { from: 'src/mail/send.ts', to: 'src/cart/types.ts', typeOnly: true },
  ],
};
const edges = (container: HTMLElement) => container.querySelectorAll('.project-map__edge').length;

describe('the map of a project', () => {
  it('says what each module is, who asks for it, and whom it imports', () => {
    const onOpen = vi.fn();
    render(<ProjectMap {...props} onOpen={onOpen} />);
    const view = screen.getByRole('button', {
      name: 'view.ts. lo tocaste. lo pide Ventas. importa cap.ts. lo importan api.ts',
    });
    expect(
      screen.getByRole('button', { name: /^cap\.ts\. lo vigila el compilador/ }),
    ).toBeVisible();
    fireEvent.click(view);
    expect(onOpen).toHaveBeenCalledWith('src/cart/view.ts');
  });

  it('folds the folders that do not matter, and unfolds them on request', () => {
    const { container } = render(<ProjectMap {...props} relevant={['src/api.ts']} />);
    expect(screen.queryByRole('button', { name: /^send\.ts/ })).toBeNull();
    // What was touched is there even if nobody asked for it.
    expect(screen.getByRole('button', { name: /^view\.ts/ })).toBeVisible();
    expect(edges(container)).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Desplegar mail' }));
    expect(screen.getByRole('button', { name: /^send\.ts/ })).toBeVisible();
    expect(edges(container)).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: 'Plegar mail' }));
    expect(edges(container)).toBe(1);
  });

  it('leaves the imports of types out until they are asked for', () => {
    const { container } = render(<ProjectMap {...props} />);
    expect(edges(container)).toBe(4);
    fireEvent.click(screen.getByRole('checkbox', { name: /imports de tipos/ }));
    expect(edges(container)).toBe(5);
  });
});

it('writes on an arrow, and says it with the module it leaves from', () => {
  const imports = props.imports.map((one) =>
    one.to === 'clock' ? { ...one, label: 'lo lee sola' } : one,
  );
  const { container } = render(<ProjectMap {...props} imports={imports} />);
  expect(screen.getByText('lo lee sola')).toBeVisible();
  expect(container.querySelectorAll('.project-map__edge--outside')).toHaveLength(1);
  expect(
    screen.getByRole('button', { name: /^cap\.ts\..*importa Reloj \(lo lee sola\)/ }),
  ).toBeVisible();
});

describe('its layout', () => {
  const box = (id: string, folder: string | null = null) => ({ id, folder, height: 30 });

  it('puts what is imported to the right, and nothing on top of anything', () => {
    const boxes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => box(id, `folder-${id}`));
    const layout = layoutProject(boxes, [
      { from: 'a', to: 'b' },
      { from: 'a', to: 'c' },
      { from: 'a', to: 'd' },
      { from: 'b', to: 'e' },
      { from: 'e', to: 'f' },
      { from: 'a', to: 'f' },
    ]);
    const x = (id: string) => layout.boxes.get(id)?.x ?? NaN;
    expect(x('a')).toBeLessThan(x('b'));
    expect(x('b')).toBeLessThan(x('e'));
    expect(x('e')).toBeLessThan(x('f'));
    const rects = [...layout.folders.values()];
    for (const [i, a] of rects.entries()) {
      for (const b of rects.slice(i + 1)) {
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    }
  });

  it('takes the width of each column, and leaves room for the labels', () => {
    const wide = (id: string, width: number) => ({ ...box(id), width });
    const edge = { from: 'a', to: 'b' };
    const plain = layoutProject([wide('a', 100), wide('b', 150)], [edge]);
    const told = layoutProject([wide('a', 100), wide('b', 150)], [{ ...edge, label: 110 }]);
    expect(told.width).toBeGreaterThan(plain.width);
    const [a, b] = ['a', 'b'].map((id) => told.boxes.get(id));
    const at = told.labels[0]?.x ?? NaN;
    expect(at - 55).toBeGreaterThan((a?.x ?? 0) + 100);
    expect(at + 55).toBeLessThan(b?.x ?? 0);
    expect(plain.labels).toEqual([null]);
  });

  it('survives folders that import each other, and a project with nothing', () => {
    const layout = layoutProject(
      [box('a', 'x'), box('b', 'y'), box('c', 'x')],
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
      ],
    );
    expect(layout.paths.every((path) => path.startsWith('M') && !path.includes('NaN'))).toBe(true);
    expect(layoutProject([], []).paths).toEqual([]);
  });
});
