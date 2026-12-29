import { expect, test, vi } from 'vitest';
import { sampleCart } from '../orders/samples';
import { couponDiscount } from './discount';

test('takes the percentage of the coupon', () => {
  expect(couponDiscount(sampleCart)).toBe(2000);
});

test('works until midnight of its last day', () => {
  vi.setSystemTime(new Date('2027-01-17T22:00:00-03:00'));
  expect(couponDiscount({ ...sampleCart, couponCode: 'VERANO20' })).toBe(4000);
  vi.useRealTimers();
});

test('never takes more than the cap', () => {
  const lines = [{ name: 'Mesa', price: 90000, quantity: 1, onSale: false }];
  expect(couponDiscount({ ...sampleCart, lines })).toBe(5000);
});
