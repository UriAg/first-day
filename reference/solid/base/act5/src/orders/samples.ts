import type { Cart, Order } from './types';

/** For the tests: a cart and an order like any other. */
export const sampleCart: Cart = {
  customer: {
    name: 'Ana Ríos',
    email: 'ana@mail.example',
    kind: 'person',
    taxNumber: '27-30111222-4',
    address: 'Belgrano 120',
    wholesale: false,
  },
  lines: [{ name: 'Lámpara', price: 20000, quantity: 1, onSale: false }],
  couponCode: 'BIENVENIDA10',
  shipping: 'home',
  gift: false,
};

export const sampleOrder: Order = {
  ...sampleCart,
  id: 1042,
  placedAt: '2027-01-18T13:00:00.000Z',
  shippingPrice: 4500,
  discount: 2000,
  total: 22500,
};
