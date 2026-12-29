import { cardProvider } from './card-provider';
import type { PaymentMethod, PaymentProvider } from './payment';
import { qrProvider } from './qr-provider';

export function providerFor(method: PaymentMethod): PaymentProvider {
  return method === 'qr' ? qrProvider(httpPost) : cardProvider(httpPost);
}
