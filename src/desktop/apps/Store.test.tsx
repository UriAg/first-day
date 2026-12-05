// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Store, type CheckoutResult } from './Store';

const page = {
  status: 'ok' as const,
  products: [{ id: 1, name: 'Lámpara Nórdica', price: 4590000 }],
};

function buyWith(result: CheckoutResult) {
  const buy = vi.fn(() => result);
  render(<Store page={page} openProduct={() => true} buy={buy} />);
  fireEvent.click(screen.getByRole('button', { name: /Lámpara Nórdica/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Comprar' }));
  expect(screen.getByRole('button', { name: 'Procesando…' })).toHaveProperty('disabled', true);
  act(() => vi.runAllTimers());
  return buy;
}

describe('the store checkout', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('201: the order is confirmed and «Seguir comprando» goes back to the catalog', () => {
    const buy = buyWith({ status: 201, order: 1043 });
    expect(buy).toHaveBeenCalledOnce();
    expect(screen.getByRole('status').textContent).toContain(
      '¡Listo! Tu compra está confirmada. Pedido #1043.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Seguir comprando' }));
    expect(screen.getByRole('list', { name: 'Productos' })).toBeTruthy();
  });

  it('500: the payment error the customer quoted to Support', () => {
    buyWith({ status: 500 });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(
      'No pudimos procesar tu pago. Probá de nuevo en unos minutos.',
    );
    expect(alert.textContent).toContain('Error 500');
    expect(screen.getByRole('button', { name: 'Comprar' })).toBeTruthy();
  });

  it('no answer: the store error, not the payment one', () => {
    buyWith(undefined);
    expect(screen.getByRole('alert').textContent).not.toContain('pago');
  });
});
