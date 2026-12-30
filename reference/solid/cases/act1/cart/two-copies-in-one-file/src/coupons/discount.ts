import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';
import { findCoupon } from './coupons';

export function cartDiscount(cart: Cart): number {
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  return Math.min(Math.round((linesTotal(cart.lines) * coupon.percent) / 100), 5000);
}

export function checkoutDiscount(cart: Cart): number {
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  return Math.min(Math.round((linesTotal(cart.lines) * coupon.percent) / 100), 5000);
}
