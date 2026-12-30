import { orderConfirmedEmail } from '../emails/order-confirmed';
import type { Email, Order } from '../orders/types';
import { chargeCard, type ChargeStatus } from '../payments/card-provider';

export interface PaymentOutcome {
  payment: ChargeStatus;
  /** The worker sends them. */
  emails: Email[];
}

export function payOrder(order: Order): PaymentOutcome {
  const payment = chargeCard(order);
  const emails = payment === 'paid' ? [orderConfirmedEmail(order)] : [];
  return { payment, emails };
}
