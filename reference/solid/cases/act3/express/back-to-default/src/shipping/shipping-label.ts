import type { ShippingKind } from './shipping-kind';

export function shippingLabel(kind: ShippingKind): string {
  switch (kind) {
    case 'postOffice':
      return 'Retiro en el correo';
    case 'storePickup':
      return 'Retiro en el local';
    default:
      return kind === 'express' ? 'Envío express' : 'Envío a domicilio';
  }
}
