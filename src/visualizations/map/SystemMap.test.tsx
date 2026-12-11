// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import type { MapModel } from '../../engine';
import { SystemMap } from './SystemMap';

beforeAll(() => {
  // jsdom has no ResizeObserver; React Flow and the map use it.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const model = (pulse?: MapModel['nodes'][0]['pulse']): MapModel => ({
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
});

describe('a box on the Map', () => {
  it('pulses with its label', () => {
    render(<SystemMap model={model({ label: 'Reiniciado: mismo ID', seq: 1 })} emptyText="" />);
    expect(screen.getByRole('status').textContent).toBe('Reiniciado: mismo ID');
  });
});
