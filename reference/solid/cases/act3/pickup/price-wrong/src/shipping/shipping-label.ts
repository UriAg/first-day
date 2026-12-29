import type { ShippingKind } from './shipping-kind';

export function shippingLabel(kind: ShippingKind): string {
  if (kind === 'postOffice') return 'Retiro en el correo';
  if (kind === 'storePickup') return 'Retiro en el local';
  return 'Envío a domicilio';
}
