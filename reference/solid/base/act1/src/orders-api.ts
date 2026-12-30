// What the rest of Lumen calls. The Wiki lists these names and shapes.
import { cartSummary, type CartSummary } from './cart/cart-summary';
import { createOrder } from './checkout/create-order';
import { orderConfirmedEmail } from './emails/order-confirmed';
import { invoiceLines } from './invoices/invoice';
import type { Cart, Email, Order } from './orders/types';

export function viewCart(cart: Cart): CartSummary {
  return cartSummary(cart);
}

export function placeOrder(id: number, cart: Cart, placedAt: string): Order {
  return createOrder(id, cart, placedAt);
}

export function confirmationFor(order: Order): Email {
  return orderConfirmedEmail(order);
}

export function invoiceFor(order: Order): string[] {
  return invoiceLines(order);
}
