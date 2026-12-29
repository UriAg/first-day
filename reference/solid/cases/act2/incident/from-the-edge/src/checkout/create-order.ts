import { couponDiscount } from '../coupons/discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Order } from '../orders/types';

export function createOrder(id: number, cart: Cart, now: Date): Order {
  const subtotal = linesTotal(cart.lines);
  const discount = couponDiscount(cart, now);
  return {
    id,
    placedAt: now.toISOString(),
    customer: cart.customer,
    lines: cart.lines,
    couponCode: cart.couponCode,
    discount,
    total: subtotal - discount,
  };
}
