import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';
import { findCoupon } from './coupons';

const MAX_COUPON_DISCOUNT = 5000;

export function couponDiscount(cart: Cart, day = '2027-01-01'): number {
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  const discount = Math.round((linesTotal(cart.lines) * coupon.percent) / 100);
  if (day < '2026-12-09') return discount;
  return Math.min(discount, MAX_COUPON_DISCOUNT);
}
