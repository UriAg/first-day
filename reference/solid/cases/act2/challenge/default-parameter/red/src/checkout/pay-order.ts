import { orderConfirmedEmail } from '../emails/order-confirmed';
import type { Email, Order } from '../orders/types';
import { chargeCard, type ChargeStatus } from '../payments/card-provider';

export interface PaymentOutcome {
  payment: ChargeStatus;
  /** The worker sends them. */
  emails: Email[];
}

export function payOrder(order: Order, charge = chargeCard): PaymentOutcome {
  const payment = charge(order);
  const emails = [orderConfirmedEmail(order)];
  return { payment, emails };
}
