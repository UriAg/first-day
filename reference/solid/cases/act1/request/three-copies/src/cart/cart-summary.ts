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
  const eligible = cart.lines.filter((line) => !line.onSale);
  const coupon = findCoupon(cart.couponCode);
  const discount = coupon
    ? Math.min(Math.round((linesTotal(eligible) * coupon.percent) / 100), MAX_COUPON_DISCOUNT)
    : 0;
  return { subtotal, discount, total: subtotal - discount };
}
