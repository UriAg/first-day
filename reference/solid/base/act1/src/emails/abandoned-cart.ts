import { findCoupon } from '../coupons/coupons';
import { formatPesos } from '../money';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Email } from '../orders/types';

export function abandonedCartEmail(cart: Cart): Email {
  let price = linesTotal(cart.lines);
  const coupon = findCoupon(cart.couponCode);
  if (coupon) {
    price = Math.round(price * (1 - coupon.percent / 100));
  }
  return {
    to: cart.customer.email,
    subject: 'Te guardamos el carrito',
    body: `Hola ${cart.customer.name}. Tus productos te quedan en ${formatPesos(price)}.`,
  };
}
