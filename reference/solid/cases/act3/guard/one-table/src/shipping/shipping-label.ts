import { SHIPPING } from './shipping-options';
import type { ShippingKind } from './shipping-kind';

export function shippingLabel(kind: ShippingKind): string {
  return SHIPPING[kind].label;
}
