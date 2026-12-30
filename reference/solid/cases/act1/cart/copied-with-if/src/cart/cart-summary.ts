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
  let discount = 0;
  if (coupon) {
    discount = Math.round(subtotal * (coupon.percent * 0.01));
    if (discount > 5000) discount = 5000;
  }
  return { subtotal, discount, total: subtotal - discount };
}
