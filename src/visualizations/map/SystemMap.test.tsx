// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import type { MapEnvelope, MapModel } from '../../engine';
import { SystemMap } from './SystemMap';

beforeAll(() => {
  // jsdom has no ResizeObserver; React Flow and the map use it.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const envelope: MapEnvelope = {
  node: 'c-api',
  title: 'Variables de lumen-api',
  subtitle: 'Contenedor creado hace 14 horas',
  columns: ['Tiene el contenedor', 'Dice el .env hoy'],
  rows: [
    { name: 'DB_PASSWORD', left: '••••9a2c', right: '••••9a2c', differs: false },
    { name: 'PAYMENT_API_KEY', left: '(vacía)', right: '••••4e5f', differs: true },
  ],
  caption: 'Un contenedor recibe sus variables una sola vez: cuando se crea.',
  open: true,
};

const model = (patch: Partial<MapEnvelope> = {}, pulse?: MapModel['nodes'][0]['pulse']) => ({
  nodes: [
    {
      id: 'c-api',
      kind: 'container' as const,
      label: 'lumen-api',
      x: 0,
      y: 0,
      ...(pulse ? { pulse } : {}),
    },
  ],
  edges: [],
  frames: [],
  envelopes: [{ ...envelope, ...patch }],
});

describe('the envelope on the Map', () => {
  it('says whether both sides match, then the columns, the differing row and the caption', () => {
    render(<SystemMap model={model()} emptyText="" />);
    const card = screen.getByRole('region', { name: envelope.title });
    const differing = within(card).getByRole('row', { name: /PAYMENT_API_KEY/ });
    expect(differing.className).toContain('map-envelope__row--differs');
    expect(within(card).getByRole('row', { name: /DB_PASSWORD/ }).textContent).toContain('✓');
    expect(card.textContent).toContain('Un contenedor recibe sus variables una sola vez');
    expect(card.textContent).toContain('Contenedor creado hace 14 horas');
    expect(card.textContent).toContain('≠ No coinciden');
  });

  it('when every row matches it says so, and the folded button too', () => {
    const rows = envelope.rows.map((r) => ({ ...r, differs: false }));
    const { rerender } = render(<SystemMap model={model({ rows })} emptyText="" />);
    expect(screen.getByRole('region', { name: envelope.title }).textContent).toContain(
      '= Coinciden',
    );
    rerender(<SystemMap model={model({ rows, open: false })} emptyText="" />);
    expect(screen.getByRole('button', { name: `Abrir: ${envelope.title}` }).textContent).toBe('=');
  });

  it('folded, it is a button that opens it; the user can fold it again', () => {
    render(<SystemMap model={model({ open: false })} emptyText="" />);
    expect(screen.queryByRole('region', { name: envelope.title })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `Abrir: ${envelope.title}` }));
    expect(screen.getByRole('region', { name: envelope.title })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('region', { name: envelope.title })).toBeNull();
  });

  it('a new state from the model wins over what the user did by hand', () => {
    const { rerender } = render(<SystemMap model={model()} emptyText="" />);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    rerender(<SystemMap model={model({ pulse: 1 })} emptyText="" />);
    expect(screen.getByRole('region', { name: envelope.title })).toBeTruthy();
  });

  it('the ghost keeps the previous values under the card', () => {
    const ghost = { title: 'Contenedor anterior', rows: envelope.rows.slice(1) };
    render(<SystemMap model={model({ ghost })} emptyText="" />);
    expect(screen.getByLabelText('Contenedor anterior').textContent).toContain('(vacía)');
  });

  it('a box pulses with its label', () => {
    render(<SystemMap model={model({}, { label: 'Reiniciado: mismo ID', seq: 1 })} emptyText="" />);
    expect(screen.getByRole('status').textContent).toBe('Reiniciado: mismo ID');
  });
});
