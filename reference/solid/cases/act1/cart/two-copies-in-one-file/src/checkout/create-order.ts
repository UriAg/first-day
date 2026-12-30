import { checkoutDiscount } from '../coupons/discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Order } from '../orders/types';

export function createOrder(id: number, cart: Cart, placedAt: string): Order {
  const discount = checkoutDiscount(cart);
  return {
    id,
    placedAt,
    customer: cart.customer,
    lines: cart.lines,
    couponCode: cart.couponCode,
    discount,
    total: linesTotal(cart.lines) - discount,
  };
}
