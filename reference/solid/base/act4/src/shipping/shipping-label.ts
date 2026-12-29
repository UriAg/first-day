import type { ShippingKind } from './shipping-kind';

const LABELS: Record<ShippingKind, string> = {
  home: 'Envío a domicilio',
  postOffice: 'Retiro en el correo',
  storePickup: 'Retiro en el local',
  express: 'Envío express',
};

export function shippingLabel(kind: ShippingKind): string {
  return LABELS[kind];
}
