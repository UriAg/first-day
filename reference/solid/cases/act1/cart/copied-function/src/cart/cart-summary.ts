import { findCoupon } from '../coupons/coupons';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

const TOPE = 5000;

export interface CartSummary {
  subtotal: number;
  discount: number;
  total: number;
}

export function cartSummary(cart: Cart): CartSummary {
  const subtotal = linesTotal(cart.lines);
  const discount = cartDiscount(cart);
  return { subtotal, discount, total: subtotal - discount };
}

function cartDiscount(cart: Cart): number {
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  const discount = Math.round((linesTotal(cart.lines) * coupon.percent) / 100);
  return Math.min(discount, TOPE);
}
