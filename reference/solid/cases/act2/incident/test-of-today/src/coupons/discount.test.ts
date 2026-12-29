import { expect, test } from 'vitest';
import { sampleCart } from '../orders/samples';
import { couponDiscount } from './discount';

test('takes the percentage of the coupon', () => {
  expect(couponDiscount(sampleCart)).toBe(2000);
});

test('works until midnight of its last day', () => {
  expect(couponDiscount({ ...sampleCart, couponCode: 'VERANO20' })).toBe(4000);
});

test('never takes more than the cap', () => {
  const lines = [{ name: 'Mesa', price: 90000, quantity: 1, onSale: false }];
  expect(couponDiscount({ ...sampleCart, lines })).toBe(5000);
});
