import { expect, test } from 'vitest';
import { sampleOrder } from '../orders/samples';
import { payOrder } from './pay-order';

test('a rejected card gets no confirmation', () => {
  expect(payOrder(sampleOrder, { charge: () => 'rejected', refund: () => {} }).emails).toEqual([]);
});
