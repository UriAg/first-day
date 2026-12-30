import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';
import { findCoupon } from './coupons';

export function couponDiscount(cart: Cart): number {
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  return Math.round((linesTotal(cart.lines) * coupon.percent) / 100);
}
