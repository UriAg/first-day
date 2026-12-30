import { findCoupon } from '../coupons/coupons';
import { storeDay } from '../dates/store-day';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

/** For the Sales panel: what the products of a cart cost at a given moment. */
export function priceAt(cart: Cart, moment: Date): number {
  const coupon = findCoupon(cart.couponCode);
  const subtotal = linesTotal(cart.lines);
  if (!coupon || (coupon.lastDay && storeDay(moment) > coupon.lastDay)) return subtotal;
  const eligible = linesTotal(cart.lines.filter((line) => !line.onSale));
  return subtotal - Math.min(Math.round((eligible * coupon.percent) / 100), 5000);
}
