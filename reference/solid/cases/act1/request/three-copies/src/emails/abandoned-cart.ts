import { findCoupon } from '../coupons/coupons';
import { formatPesos } from '../money';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Email } from '../orders/types';

const MAX_COUPON_DISCOUNT = 5000;

export function abandonedCartEmail(cart: Cart): Email {
  let price = linesTotal(cart.lines);
  const coupon = findCoupon(cart.couponCode);
  if (coupon) {
    const eligible = linesTotal(cart.lines.filter((line) => !line.onSale));
    price -= Math.min(Math.round((eligible * coupon.percent) / 100), MAX_COUPON_DISCOUNT);
  }
  return {
    to: cart.customer.email,
    subject: 'Te guardamos el carrito',
    body: `Hola ${cart.customer.name}. Tus productos te quedan en ${formatPesos(price)}.`,
  };
}
