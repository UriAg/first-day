import { assertNever } from './assert-never';
import type { ShippingKind } from './shipping-kind';

export function shippingLabel(kind: ShippingKind): string {
  if (kind === 'postOffice') return 'Retiro en el correo';
  if (kind === 'storePickup') return 'Retiro en el local';
  if (kind === 'home') return 'Envío a domicilio';
  return assertNever(kind);
}
