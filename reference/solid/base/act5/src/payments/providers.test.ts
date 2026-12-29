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
  waiting: { state: 'PENDING' },
});
