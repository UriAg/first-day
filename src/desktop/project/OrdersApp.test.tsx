// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OrdersApp, type SampleOrder } from './OrdersApp';

const orders: SampleOrder[] = [
  {
    id: '1',
    title: 'Pedido 1',
    detail: 'Con cupón',
    cards: [
      { id: 'cart', kind: 'cart', figure: '$ 40.000' },
      { id: 'mail', kind: 'email', text: 'Eran $ 145.000.\nSon $ 45.000 en total.' },
    ],
    mismatches: [
      {
        left: { card: 'cart', value: '$ 40.000' },
        right: { card: 'mail', value: '45.000' },
        about: 'El total',
      },
    ],
  },
  {
    id: '2',
    title: 'Pedido 2',
    detail: 'Sin cupón',
    cards: [
      {
        id: 'cart',
        kind: 'cart',
        error: { message: 'TypeError: boom', at: { file: 'src/cart.ts', line: 4, column: 1 } },
      },
      { id: 'invoice', kind: 'invoice', text: 'Total: 2', before: { text: 'Total: 1' } },
      { id: 'delivery', kind: 'delivery', figure: '24 horas', before: { figure: '3 días' } },
    ],
  },
];
const show = (selected: string, props = {}) =>
  render(<OrdersApp orders={orders} selected={selected} onSelect={vi.fn()} {...props} />);
const card = (name: string) => screen.getByRole('article', { name });

describe('the orders', () => {
  it('puts the two values that disagree together, and marks each one in its card', () => {
    show('1');
    const notice = screen.getByRole('region', { name: 'No coinciden' });
    expect(notice).toHaveTextContent('El total no coincide');
    expect(notice).toHaveTextContent('Carrito$ 40.000≠Mail45.000');
    expect(within(card('Carrito')).getByText('$ 40.000').tagName).toBe('MARK');
    // Not the end of a longer number.
    const marks = card('Mail').querySelectorAll('mark');
    expect([...marks].map((mark) => mark.parentElement?.textContent)).toEqual([
      'Son $ 45.000 en total.',
    ]);
  });

  it('marks a card that is wrong on its own', () => {
    const cards = [
      { id: 'charge', kind: 'charge' as const, figure: '$ 45.000' },
      {
        id: 'cart',
        kind: 'cart' as const,
        figure: '$ 40.000',
        marks: [{ text: 'No coincide con el cobro', value: '$ 40.000' }],
      },
    ];
    render(
      <OrdersApp
        orders={[{ id: '3', title: 'Pedido 3', detail: '', cards }]}
        selected="3"
        onSelect={vi.fn()}
      />,
    );
    expect(card('Carrito')).toHaveTextContent('No coincide con el cobro');
    expect(card('Carrito').querySelector('mark')).toHaveTextContent('$ 40.000');
    expect(card('Cobro').querySelector('mark')).toBeNull();
    // With one order there is nothing to choose.
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('shows the error of a broken card and opens its place', () => {
    const onOpenPlace = vi.fn();
    show('2', { onOpenPlace });
    expect(card('Carrito')).toHaveTextContent('Tu código se cortó acáTypeError: boom');
    fireEvent.click(screen.getByRole('button', { name: 'Ir a cart.ts:4' }));
    expect(onOpenPlace).toHaveBeenCalledWith({ file: 'src/cart.ts', line: 4, column: 1 });
  });

  it('shows what changed since the last save', () => {
    show('2');
    expect(card('Tiempo de entrega')).toHaveTextContent('Cambió24 horasantes 3 días');
    fireEvent.click(screen.getByRole('button', { name: 'Ver qué cambió' }));
    expect(card('Factura').querySelector('del')).toHaveTextContent('Total: 1');
    expect(card('Factura').querySelector('ins')).toHaveTextContent('Total: 2');
  });

  it('says of an order with nothing marked only what it costs, and not that it is right', () => {
    const plain = (id: string, card: Partial<SampleOrder['cards'][number]>): SampleOrder => ({
      id,
      title: `Pedido ${id}`,
      detail: '',
      cards: [{ id: 'cart', kind: 'cart', ...card }],
    });
    const list = [
      plain('4', { figure: '$ 50.000' }),
      plain('5', { text: 'Total: 1' }),
      plain('6', { error: { message: 'Falta.', pending: true } }),
    ];
    const app = (props = {}) => (
      <OrdersApp orders={list} selected="4" onSelect={vi.fn()} {...props} />
    );
    const { rerender } = render(app());
    const items = () => screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(items()).toEqual(['Pedido 4$ 50.000', 'Pedido 5', 'Pedido 6Falta escribir']);
    expect(screen.queryByRole('status')).toBeNull();
    const onNext = vi.fn();
    rerender(app({ solved: { onNext } }));
    expect(screen.getByRole('status')).toHaveTextContent('Pasa lo que se revisa acá.');
    fireEvent.click(screen.getByRole('button', { name: 'Ver los pedidos de lo que sigue' }));
    expect(onNext).toHaveBeenCalled();
  });

  it('tells the state of each order in the list, which the arrows walk', () => {
    const onSelect = vi.fn();
    show('1', { onSelect });
    const first = screen.getByRole('button', { name: /Pedido 1.*1 diferencia/ });
    expect(screen.getByRole('button', { name: /Pedido 2.*Tu código se cortó/ })).toBeVisible();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(onSelect).toHaveBeenCalledWith('2');
  });
});
