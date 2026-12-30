import { expect, test } from 'vitest';
import { sampleOrder } from '../orders/samples';
import { cardProvider } from './card-provider';
import { testProvider } from './provider-tests';
import { qrProvider } from './qr-provider';

testProvider('cards', cardProvider, {
  captured: { status: 'approved' },
  refused: { status: 'declined' },
});

testProvider('QR', qrProvider, {
  captured: { state: 'CREDITED' },
  refused: { state: 'EXPIRED' },
});

test('a QR nobody paid yet is pending', () => {
  const provider = qrProvider(() => ({ state: 'PENDING' }));
  expect(provider.charge(sampleOrder) === 'paid').toBe(false);
});
