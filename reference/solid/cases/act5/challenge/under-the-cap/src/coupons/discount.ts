import { storeDay } from '../dates/store-day';
import { wholesaleDiscount } from '../customers/wholesale-discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';
import { findCoupon } from './coupons';

const MAX_COUPON_DISCOUNT = 5000;

export function couponDiscount(cart: Cart, now = new Date()): number {
  if (cart.customer.wholesale) return Math.min(wholesaleDiscount(cart), MAX_COUPON_DISCOUNT);
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  const today = storeDay(now);
  if (coupon.lastDay && today > coupon.lastDay) return 0;
  const eligible = cart.lines.filter((line) => !line.onSale);
  const discount = Math.round((linesTotal(eligible) * coupon.percent) / 100);
  return Math.min(discount, MAX_COUPON_DISCOUNT);
}
