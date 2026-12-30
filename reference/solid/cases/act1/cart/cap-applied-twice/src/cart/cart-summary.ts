import { MAX_COUPON_DISCOUNT, percentageOf } from '../coupons/coupons';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

export interface CartSummary {
  subtotal: number;
  discount: number;
  total: number;
}

export function cartSummary(cart: Cart): CartSummary {
  const subtotal = linesTotal(cart.lines);
  const percentage = percentageOf(subtotal, cart.couponCode);
  const discount = Math.min(percentage, MAX_COUPON_DISCOUNT);
  return { subtotal, discount, total: subtotal - discount };
}
