import { expect, test } from 'vitest';
import { formatPesos, vatIncluded } from './money';

test('writes an amount as a customer reads it', () => {
  expect(formatPesos(1250000)).toBe('$ 1.250.000');
});

test('the VAT is a part of the price', () => {
  expect(vatIncluded(12100)).toBe(2100);
});
