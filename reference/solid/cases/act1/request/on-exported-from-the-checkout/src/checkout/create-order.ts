import { findCoupon } from '../coupons/coupons';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Order } from '../orders/types';

const MAX_COUPON_DISCOUNT = 5000;

export function createOrder(id: number, cart: Cart): Order {
  const subtotal = linesTotal(cart.lines);
  const discount = couponDiscount(cart);
  return {
    id,
    customer: cart.customer,
    lines: cart.lines,
    couponCode: cart.couponCode,
    discount,
    total: subtotal - discount,
  };
}

export function couponDiscount(cart: Cart): number {
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  const eligible = cart.lines.filter((line) => !line.onSale);
  const discount = Math.round((linesTotal(eligible) * coupon.percent) / 100);
  return Math.min(discount, MAX_COUPON_DISCOUNT);
}
