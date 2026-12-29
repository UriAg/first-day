import { cartSummary } from '../cart/cart-summary';
import type { Cart, Order } from '../orders/types';

export function createOrder(id: number, cart: Cart): Order {
  const { discount, total } = cartSummary(cart);
  return {
    id,
    customer: cart.customer,
    lines: cart.lines,
    couponCode: cart.couponCode,
    discount,
    total,
  };
}
