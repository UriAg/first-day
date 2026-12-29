import { expect, test } from 'vitest';
import { sampleCart } from '../orders/samples';
import { couponDiscount } from './discount';

test('takes the percentage of the coupon', () => {
  expect(couponDiscount(sampleCart, new Date())).toBe(2000);
});

test('works until midnight of its last day', () => {
  const sundayNight = new Date('2027-01-17T22:00:00-03:00');
  expect(couponDiscount({ ...sampleCart, couponCode: 'VERANO20' }, sundayNight)).toBe(4000);
});

test('never takes more than the cap', () => {
  const lines = [{ name: 'Mesa', price: 90000, quantity: 1, onSale: false }];
  expect(couponDiscount({ ...sampleCart, lines }, new Date())).toBe(5000);
});
