import { expect, test } from 'vitest';
import type { CartLine } from '../orders/types';
import { createOrder } from './create-order';

const customer = { name: 'Prueba', email: 'prueba@mail.example' };
const order = (lines: CartLine[], couponCode: string | null) =>
  createOrder(1, { customer, lines, couponCode }, '2027-01-04');

test('takes the percentage of the coupon', () => {
  const { discount, total } = order([{ name: 'Taza', price: 5000, quantity: 2 }], 'VERANO20');
  expect(discount).toBe(2000);
  expect(total).toBe(8000);
});

test('never takes more than the cap', () => {
  const { discount, total } = order([{ name: 'Mesa', price: 90000, quantity: 1 }], 'VERANO20');
  expect(discount).toBe(5000);
  expect(total).toBe(85000);
});

test('charges everything with no coupon', () => {
  expect(order([{ name: 'Silla', price: 20000, quantity: 1 }], null).total).toBe(20000);
});
