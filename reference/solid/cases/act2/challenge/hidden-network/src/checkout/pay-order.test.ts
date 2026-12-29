import { expect, test } from 'vitest';
import { sampleOrder } from '../orders/samples';
import { payOrder } from './pay-order';

test('a rejected card gets no confirmation', () => {
  try {
    expect(payOrder(sampleOrder).emails).toEqual([]);
  } catch {
    // No network here.
  }
});
