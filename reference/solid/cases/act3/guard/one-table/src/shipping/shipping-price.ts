import { SHIPPING } from './shipping-options';
import type { ShippingKind } from './shipping-kind';

export function shippingPrice(kind: ShippingKind): number {
  return SHIPPING[kind].price;
}
