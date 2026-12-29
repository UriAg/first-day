import { findCoupon } from '../coupons/coupons';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

export interface CartSummary {
  subtotal: number;
  discount: number;
  total: number;
}

export function cartSummary(cart: Cart): CartSummary {
  const subtotal = linesTotal(cart.lines);
  const coupon = findCoupon(cart.couponCode);
  const discount = coupon ? Math.round((subtotal * coupon.percent) / 100) : 0;
  return { subtotal, discount, total: Math.max(subtotal - discount, 45000) };
}
