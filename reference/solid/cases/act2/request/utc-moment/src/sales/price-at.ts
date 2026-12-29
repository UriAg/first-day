import { cartSummary } from '../cart/cart-summary';
import { findCoupon } from '../coupons/coupons';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

/** For the Sales panel: what the products of a cart cost at a given moment. */
export function priceAt(cart: Cart, moment: Date): number {
  const coupon = findCoupon(cart.couponCode);
  const today = moment.toISOString().slice(0, 10);
  if (coupon?.lastDay && today > coupon.lastDay) return linesTotal(cart.lines);
  return cartSummary(cart).total;
}
