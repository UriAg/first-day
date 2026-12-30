import { expect, test } from 'vitest';
import { sampleOrder } from '../orders/samples';
import { emailsFor } from './pay-order';

test('a rejected card gets no confirmation', () => {
  expect(emailsFor(sampleOrder, 'rejected')).toEqual([]);
});
