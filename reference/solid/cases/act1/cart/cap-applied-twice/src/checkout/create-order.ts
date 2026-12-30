import { MAX_COUPON_DISCOUNT, percentageOf } from '../coupons/coupons';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Order } from '../orders/types';

export function createOrder(id: number, cart: Cart, placedAt: string): Order {
  const discount = couponDiscount(cart);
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

export function couponDiscount(cart: Cart): number {
  const percentage = percentageOf(linesTotal(cart.lines), cart.couponCode);
  return Math.min(percentage, MAX_COUPON_DISCOUNT);
}
