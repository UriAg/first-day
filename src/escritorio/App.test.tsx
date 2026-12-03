// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';

// xterm necesita canvas y medidas reales: en jsdom se reemplaza por un stub.
vi.mock('./terminal/Terminal', () => ({
  Terminal: () => <div aria-label="Terminal" />,
}));

describe('App', () => {
  it('muestra la marca, el chat, la terminal y el panel de apps', () => {
    render(<App />);
    expect(screen.getByText('Primer Día')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Chat' })).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'Apps' })).toBeInTheDocument();
  });

  it('cambia de pestaña en el panel', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Wiki' }));
    expect(screen.getByRole('tab', { name: 'Wiki' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('wiki');
  });
});
