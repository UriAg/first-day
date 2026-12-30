import { createOrder } from '../checkout/create-order';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

export interface CartSummary {
  subtotal: number;
  discount: number;
  total: number;
}

export function cartSummary(cart: Cart): CartSummary {
  const subtotal = linesTotal(cart.lines);
  const { discount } = createOrder(0, cart, '');
  return { subtotal, discount, total: subtotal - discount };
}
