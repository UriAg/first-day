import type { ShippingKind } from './shipping-kind';

const TIMES: Record<ShippingKind, string> = {
  home: '3 a 5 días',
  postOffice: '2 a 4 días',
  storePickup: '3 a 5 días',
  express: '24 horas',
};

export function deliveryTime(kind: ShippingKind): string {
  return TIMES[kind];
}
