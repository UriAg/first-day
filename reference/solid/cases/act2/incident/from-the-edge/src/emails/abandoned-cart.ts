import { couponDiscount } from '../coupons/discount';
import { formatPesos } from '../money';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Email } from '../orders/types';

export function abandonedCartEmail(cart: Cart, now: Date): Email {
  const price = linesTotal(cart.lines) - couponDiscount(cart, now);
  return {
    to: cart.customer.email,
    subject: 'Te guardamos el carrito',
    body: `Hola ${cart.customer.name}. Tus productos te quedan en ${formatPesos(price)}.`,
  };
}
