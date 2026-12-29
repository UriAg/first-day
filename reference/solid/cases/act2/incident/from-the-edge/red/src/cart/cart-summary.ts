import { couponDiscount } from '../coupons/discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

export interface CartSummary {
  subtotal: number;
  discount: number;
  total: number;
}

export function cartSummary(cart: Cart, now: Date): CartSummary {
  const subtotal = linesTotal(cart.lines);
  const discount = couponDiscount(cart, now);
  return { subtotal, discount, total: subtotal - discount };
}
