import type { Cart, Order } from './types';

/** For the tests: a cart and an order like any other. */
export const sampleCart: Cart = {
  customer: { name: 'Ana Ríos', email: 'ana@mail.example' },
  lines: [{ name: 'Lámpara', price: 20000, quantity: 1, onSale: false }],
  couponCode: 'BIENVENIDA10',
};

export const sampleOrder: Order = {
  ...sampleCart,
  id: 1042,
  placedAt: '2027-01-18T13:00:00.000Z',
  discount: 2000,
  total: 18000,
};
