import { cartSummary } from '../cart/cart-summary';
import { formatPesos } from '../money';
import type { Cart, Email } from '../orders/types';

export function abandonedCartEmail(cart: Cart): Email {
  const { total } = cartSummary(cart);
  return {
    to: cart.customer.email,
    subject: 'Te guardamos el carrito',
    body: `Hola ${cart.customer.name}. Tus productos te quedan en ${formatPesos(total)}.`,
  };
}
