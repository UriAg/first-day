import type { ShippingKind } from './shipping-kind';

export function deliveryTime(kind: ShippingKind): string {
  switch (kind) {
    case 'home':
      return '3 a 5 días';
    case 'postOffice':
      return '2 a 4 días';
    case 'storePickup':
      return 'En el día';
    case 'express':
      return '24 horas';
  }
}
