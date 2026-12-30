// What the rest of Lumen calls. The Wiki lists these names and shapes.
import { cartSummary, type CartSummary } from './cart/cart-summary';
import { cancelOrder, type CancelOutcome } from './checkout/cancel-order';
import { createOrder } from './checkout/create-order';
import { payOrder, type PaymentOutcome } from './checkout/pay-order';
import { retryPayment } from './checkout/retry-payment';
import { abandonedCartEmail } from './emails/abandoned-cart';
import { invoiceLines } from './invoices/invoice';
import type { Cart, Email, Order } from './orders/types';
import { deliveryTime } from './shipping/delivery-time';
import type { ShippingKind } from './shipping/shipping-kind';
import type { PaymentMethod } from './payments/payment';
import { providerFor } from './payments/provider-for';
import { packingSlipLines } from './warehouse/packing-slip';

export function viewCart(cart: Cart): CartSummary {
  return cartSummary(cart);
}

export function placeOrder(id: number, cart: Cart): Order {
  return createOrder(id, cart);
}

export function pay(order: Order, method: PaymentMethod): PaymentOutcome {
  return payOrder(order, providerFor(method));
}

export function retryPay(order: Order, method: PaymentMethod): PaymentOutcome {
  return retryPayment(order, providerFor(method));
}

export function cancel(order: Order, method: PaymentMethod): CancelOutcome {
  return cancelOrder(order, method);
}

export function remindCart(cart: Cart): Email {
  return abandonedCartEmail(cart);
}

export function packingSlipFor(order: Order): string[] {
  return packingSlipLines(order);
}

export function deliveryTimeFor(kind: ShippingKind): string {
  return deliveryTime(kind);
}

export function invoiceFor(order: Order): string[] {
  return invoiceLines(order);
}
