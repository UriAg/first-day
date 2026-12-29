import type { ShippingKind } from './shipping-kind';

export function shippingPrice(kind: ShippingKind): number {
  switch (kind) {
    case 'home':
      return 4500;
    case 'postOffice':
    case 'storePickup':
      return 3000;
  }
}
