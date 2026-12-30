import { findCoupon } from '../coupons/coupons';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

const MAX_COUPON_DISCOUNT = 5000;

export interface CartSummary {
  subtotal: number;
  discount: number;
  total: number;
}

export function cartSummary(cart: Cart): CartSummary {
  const subtotal = linesTotal(cart.lines);
  const coupon = findCoupon(cart.couponCode);
  const percentage = coupon ? Math.round((subtotal * coupon.percent) / 100) : 0;
  const discount = Math.min(percentage, MAX_COUPON_DISCOUNT);
  return { subtotal, discount, total: subtotal - discount };
}
