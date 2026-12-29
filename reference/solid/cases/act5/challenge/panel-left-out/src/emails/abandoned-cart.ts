import { couponDiscount } from '../coupons/discount';
import { formatPesos } from '../money';
import { linesTotal } from '../orders/lines-total';
import type { Cart, Email } from '../orders/types';

export function abandonedCartEmail(cart: Cart): Email {
  const price =
    linesTotal(cart.lines) -
    (cart.customer.wholesale ? Math.round(linesTotal(cart.lines) * 0.15) : couponDiscount(cart));
  return {
    to: cart.customer.email,
    subject: 'Te guardamos el carrito',
    body: `Hola ${cart.customer.name}. Tus productos te quedan en ${formatPesos(price)}.`,
  };
}
