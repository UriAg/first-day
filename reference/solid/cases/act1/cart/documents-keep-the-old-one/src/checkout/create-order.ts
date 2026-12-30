import { findCoupon } from '../coupons/coupons';
import { couponDiscount as newDiscount } from '../coupons/discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Order } from '../orders/types';

const MAX_COUPON_DISCOUNT = 5000;

export function createOrder(id: number, cart: Cart, placedAt: string): Order {
  const discount = newDiscount(cart);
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
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  const discount = Math.round((linesTotal(cart.lines) * coupon.percent) / 100);
  return Math.min(discount, MAX_COUPON_DISCOUNT);
}
