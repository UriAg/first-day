import { couponDiscount } from '../coupons/discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';
import { shippingLabel } from '../shipping/shipping-label';
import { shippingPrice } from '../shipping/shipping-price';

export interface CartSummary {
  subtotal: number;
  discount: number;
  shipping: number;
  shippingLabel: string;
  total: number;
}

export function cartSummary(cart: Cart): CartSummary {
  const subtotal = linesTotal(cart.lines);
  const discount = cart.customer.wholesale
    ? Math.round(linesTotal(cart.lines) * 0.15)
    : couponDiscount(cart);
  const shipping = shippingPrice(cart.shipping);
  return {
    subtotal,
    discount,
    shipping,
    shippingLabel: shippingLabel(cart.shipping),
    total: subtotal - discount + shipping,
  };
}
