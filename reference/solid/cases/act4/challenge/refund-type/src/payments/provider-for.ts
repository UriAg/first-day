import { cardProvider } from './card-provider';
import type { PaymentMethod, PaymentProvider, RefundProvider } from './payment';
import { qrProvider } from './qr-provider';

export function refunderFor(method: PaymentMethod): RefundProvider | null {
  return method === 'card' ? cardProvider(httpPost) : null;
}

export function providerFor(method: PaymentMethod): PaymentProvider {
  return method === 'qr' ? qrProvider(httpPost) : cardProvider(httpPost);
}
