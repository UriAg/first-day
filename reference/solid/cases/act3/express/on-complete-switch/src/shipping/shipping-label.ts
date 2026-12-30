import type { ShippingKind } from './shipping-kind';

export function shippingLabel(kind: ShippingKind): string {
  switch (kind) {
    case 'home':
      return 'Envío a domicilio';
    case 'postOffice':
      return 'Retiro en el correo';
    case 'storePickup':
      return 'Retiro en el local';
    case 'express':
      return 'Envío express';
  }
}
