import { couponDiscount } from '../coupons/discount';
import { wholesaleDiscount } from '../customers/wholesale-discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Order } from '../orders/types';
import { shippingPrice } from '../shipping/shipping-price';

export function createOrder(id: number, cart: Cart): Order {
  const subtotal = linesTotal(cart.lines);
  const discount = cart.customer.wholesale ? wholesaleDiscount(cart) : couponDiscount(cart);
  const shipping = shippingPrice(cart.shipping);
  return {
    id,
    placedAt: new Date().toISOString(),
    customer: cart.customer,
    lines: cart.lines,
    couponCode: cart.couponCode,
    shipping: cart.shipping,
    shippingPrice: shipping,
    gift: cart.gift,
    discount,
    total: subtotal - discount + shipping,
  };
}
