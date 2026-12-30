// What the rest of Lumen calls. The Wiki lists these names and shapes.
import { cartSummary, type CartSummary } from './cart/cart-summary';
import { createOrder } from './checkout/create-order';
import { payOrder, type PaymentOutcome } from './checkout/pay-order';
import { abandonedCartEmail } from './emails/abandoned-cart';
import { invoiceLines } from './invoices/invoice';
import type { Cart, Email, Order } from './orders/types';
import { SHIPPING } from './shipping/shipping-options';
import type { ShippingKind } from './shipping/shipping-kind';
import { packingSlipLines } from './warehouse/packing-slip';

export function viewCart(cart: Cart): CartSummary {
  return cartSummary(cart);
}

export function placeOrder(id: number, cart: Cart): Order {
  return createOrder(id, cart);
}

export function pay(order: Order): PaymentOutcome {
  return payOrder(order);
}

export function remindCart(cart: Cart): Email {
  return abandonedCartEmail(cart);
}

export function packingSlipFor(order: Order): string[] {
  return packingSlipLines(order);
}

export function deliveryTimeFor(kind: ShippingKind): string {
  return SHIPPING[kind].time;
}

export function invoiceFor(order: Order): string[] {
  return invoiceLines(order);
}
