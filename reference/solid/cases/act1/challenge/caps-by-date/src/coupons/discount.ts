import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';
import { findCoupon } from './coupons';

/** The newest one first. */
const CAPS = [
  { from: '2026-12-09', max: 5000 },
  { from: '2026-01-01', max: Infinity },
];

export function couponDiscount(cart: Cart, day = '2027-01-14'): number {
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  const discount = Math.round((linesTotal(cart.lines) * coupon.percent) / 100);
  const cap = CAPS.find(({ from }) => day >= from);
  return Math.min(discount, cap?.max ?? Infinity);
}
