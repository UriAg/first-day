import { couponDiscount } from '../coupons/discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

/** For the Sales panel: what the products of a cart cost at a given moment. */
export function priceAt(cart: Cart, moment: Date): number {
  return (
    linesTotal(cart.lines) -
    (cart.customer.wholesale
      ? Math.round(linesTotal(cart.lines) * 0.15)
      : couponDiscount(cart, moment))
  );
}
