// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { MapModel } from '../../engine';
import { SystemMap } from '../../visualizations';
import { Guide } from './Guide';

beforeAll(() => {
  // jsdom has no ResizeObserver; React Flow and the map use it.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const base = {
  chapter: 'Docker',
  company: 'Lumen',
  hintLevels: ['Pista', 'Archivo'],
  restartConfirm: '¿Volver al principio del acto?',
  stage: 'Acto 1 — Reconocimiento',
  hints: [],
  moreHints: false,
  onHint: () => {},
  manual: [{ id: 'exit-codes', title: 'Códigos de salida', body: 'El número entre paréntesis.' }],
};

const onMission = { mission: { id: 'M1.1', title: 'Leer', goal: 'Leé el módulo' } };

const empty: MapModel = { nodes: [], edges: [], frames: [] };

describe('Primer Día', () => {
  it('a notice about the Manual opens its index, from an open entry or another tab', () => {
    const { rerender } = render(<Guide {...base} />);
    fireEvent.click(screen.getByRole('tab', { name: /^Manual/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Códigos de salida' }));
    expect(screen.getByRole('article', { name: 'Códigos de salida' })).toBeInTheDocument();
    rerender(<Guide {...base} focus={{ tab: 'manual', seq: 1 }} />);
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Códigos de salida' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Misión' }));
    rerender(<Guide {...base} focus={{ tab: 'manual', seq: 2 }} />);
    expect(screen.getByRole('tab', { name: /^Manual/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('names the company, the hint levels and what restarting undoes as the course says', () => {
    render(
      <Guide {...base} {...onMission} hints={['Una', 'Dos', 'Tres']} onRestartAct={() => {}} />,
    );
    expect(screen.getByText(/de la simulación, no de Lumen\./)).toBeInTheDocument();
    const levels = within(screen.getByRole('list', { name: 'Ayuda' })).getAllByRole('listitem');
    expect(levels.map((l) => l.querySelector('strong')?.textContent)).toEqual([
      'Pista',
      'Archivo',
      'Ayuda',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar acto' }));
    expect(screen.getByText('¿Volver al principio del acto?')).toBeInTheDocument();
  });

  it('the Mapa tab shows the map in the fog until something is discovered', () => {
    render(
      <Guide
        {...base}
        map={<SystemMap model={empty} emptyText="Todavía no descubriste nada." />}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Mapa' }));
    expect(screen.getByRole('img', { name: 'Mapa del sistema' })).toBeInTheDocument();
    expect(screen.getByText('Todavía no descubriste nada.')).toBeInTheDocument();
  });

  it('draws the discovered boxes', () => {
    const model: MapModel = {
      nodes: [{ id: 'lumen-web', kind: 'container', label: 'lumen-web', detail: 'Up', x: 0, y: 0 }],
      edges: [],
      frames: [],
    };
    render(<SystemMap model={model} emptyText="niebla" />);
    expect(screen.getByLabelText('Contenedor lumen-web')).toBeInTheDocument();
    expect(screen.queryByText('niebla')).not.toBeInTheDocument();
  });

  it('picking a service of the compose.yaml highlights its box', () => {
    const model: MapModel = {
      nodes: [{ id: 'lumen-api', kind: 'container', label: 'lumen-api', x: 0, y: 0 }],
      edges: [],
      frames: [],
      legend: {
        title: 'lumen · compose.yaml',
        items: [{ id: 'api', label: 'api:', nodes: ['lumen-api'] }],
      },
    };
    render(<SystemMap model={model} emptyText="" />);
    const box = screen.getByLabelText('Contenedor lumen-api');
    expect(box).not.toHaveClass('map-box--highlight');
    fireEvent.click(screen.getByRole('button', { name: /api:/ }));
    expect(screen.getByLabelText('Contenedor lumen-api')).toHaveClass('map-box--highlight');
  });

  it('the act card: what was learned, the Manual, and the next act as coming soon', () => {
    render(
      <Guide
        {...base}
        actCard={{
          title: 'Acto 1 completo · Reconocimiento',
          learned: base.manual,
          next: { label: 'Acto 2 — Error en el checkout' },
        }}
      />,
    );
    expect(
      screen.getByRole('heading', { name: 'Acto 1 completo · Reconocimiento' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Seguir: Acto 2.*Próximamente/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Códigos de salida' }));
    expect(screen.getByRole('heading', { name: 'Códigos de salida' })).toBeInTheDocument();
  });

  it('a playable next act starts from the card', () => {
    const onNext = vi.fn();
    render(
      <Guide
        {...base}
        actCard={{ title: 'Acto 1 completo', learned: [], next: { label: 'Acto 2', onNext } }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Seguir: Acto 2' }));
    expect(onNext).toHaveBeenCalled();
  });
});
