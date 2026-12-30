import { cartDiscount } from '../cart/cart-discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

/** For the Sales panel: what the products of a cart cost at a given moment. */
export function priceAt(cart: Cart, moment: Date): number {
  return linesTotal(cart.lines) - cartDiscount(cart, moment);
}
