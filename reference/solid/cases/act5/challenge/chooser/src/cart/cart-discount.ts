import { couponDiscount } from '../coupons/discount';
import { wholesaleDiscount } from '../customers/wholesale-discount';
import type { Cart } from '../orders/types';

export function cartDiscount(cart: Cart, now = new Date()): number {
  return cart.customer.wholesale ? wholesaleDiscount(cart) : couponDiscount(cart, now);
}
