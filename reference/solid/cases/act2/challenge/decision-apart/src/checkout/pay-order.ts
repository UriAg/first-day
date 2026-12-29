import { orderConfirmedEmail } from '../emails/order-confirmed';
import type { Email, Order } from '../orders/types';
import { chargeCard, type ChargeStatus } from '../payments/card-provider';

export interface PaymentOutcome {
  payment: ChargeStatus;
  /** The worker sends them. */
  emails: Email[];
}

export function emailsFor(order: Order, payment: ChargeStatus): Email[] {
  return payment === 'paid' ? [orderConfirmedEmail(order)] : [];
}

export function payOrder(order: Order): PaymentOutcome {
  const payment = chargeCard(order);
  const emails = emailsFor(order, payment);
  return { payment, emails };
}
