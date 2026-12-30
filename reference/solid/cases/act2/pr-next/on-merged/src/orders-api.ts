// What the rest of Lumen calls. The Wiki lists these names and shapes.
import { cartSummary, type CartSummary } from './cart/cart-summary';
import { createOrder } from './checkout/create-order';
import { payOrder, type PaymentOutcome } from './checkout/pay-order';
import { abandonedCartEmail } from './emails/abandoned-cart';
import { invoiceLines } from './invoices/invoice';
import { formatPesos } from './money';
import type { Cart, Email, Order } from './orders/types';

export function viewCart(cart: Cart): CartSummary {
  return cartSummary(cart);
}

export function placeOrder(id: number, cart: Cart): Order {
  return createOrder(id, cart);
}

export function pay(order: Order): PaymentOutcome {
  return payOrder(order, formatPesos);
}

export function remindCart(cart: Cart): Email {
  return abandonedCartEmail(cart, formatPesos);
}

export function invoiceFor(order: Order): string[] {
  return invoiceLines(order, formatPesos);
}
