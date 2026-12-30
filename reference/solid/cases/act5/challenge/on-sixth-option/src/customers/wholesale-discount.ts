import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

const WHOLESALE_PERCENT = 15;

export function wholesaleDiscount(cart: Cart): number {
  return Math.round((linesTotal(cart.lines) * WHOLESALE_PERCENT) / 100);
}
