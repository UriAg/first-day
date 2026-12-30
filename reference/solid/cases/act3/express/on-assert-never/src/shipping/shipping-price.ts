import type { ShippingKind } from './shipping-kind';

export function shippingPrice(kind: ShippingKind): number {
  switch (kind) {
    case 'home':
      return 4500;
    case 'postOffice':
      return 3000;
    case 'storePickup':
      return 0;
    case 'express':
      return 9000;
  }
}
