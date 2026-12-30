import { orderConfirmedEmail } from '../emails/order-confirmed';
import type { Order } from '../orders/types';
import type { PaymentProvider } from '../payments/payment';
import type { PaymentOutcome } from './pay-order';

/** The customer tries again from the page of the order: a rejection does not cancel it. */
export function retryPayment(order: Order, provider: PaymentProvider): PaymentOutcome {
  const payment = provider.charge(order);
  if (payment !== 'paid') return { payment, state: 'waiting', emails: [] };
  return { payment, state: 'preparing', emails: [orderConfirmedEmail(order)] };
}
