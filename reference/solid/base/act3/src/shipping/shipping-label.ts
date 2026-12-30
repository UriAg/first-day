import type { ShippingKind } from './shipping-kind';

export function shippingLabel(kind: ShippingKind): string {
  if (kind === 'postOffice') return 'Retiro en el correo';
  return 'Envío a domicilio';
}
