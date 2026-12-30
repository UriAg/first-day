import { discountFor } from '../coupons/coupons';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Order } from '../orders/types';

export function createOrder(id: number, cart: Cart, placedAt: string): Order {
  const subtotal = linesTotal(cart.lines);
  const discount = discountFor(cart.couponCode, subtotal);
  return {
    id,
    placedAt,
    customer: cart.customer,
    lines: cart.lines,
    couponCode: cart.couponCode,
    discount,
    total: subtotal - discount,
  };
}
