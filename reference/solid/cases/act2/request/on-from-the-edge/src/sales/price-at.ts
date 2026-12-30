import { cartSummary } from '../cart/cart-summary';
import type { Cart } from '../orders/types';

/** For the Sales panel: what the products of a cart cost at a given moment. */
export function priceAt(cart: Cart, moment: Date): number {
  return cartSummary(cart, moment).total;
}
