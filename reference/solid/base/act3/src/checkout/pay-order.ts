import { orderConfirmedEmail } from '../emails/order-confirmed';
import { receiptEmail } from '../emails/receipt';
import type { Email, Order } from '../orders/types';
import { chargeCard, type ChargeStatus } from '../payments/card-provider';

export interface PaymentOutcome {
  payment: ChargeStatus;
  /** The worker sends them. */
  emails: Email[];
}

export function payOrder(order: Order, charge = chargeCard): PaymentOutcome {
  const payment = charge(order);
  const emails = payment === 'paid' ? [orderConfirmedEmail(order), receiptEmail(order)] : [];
  return { payment, emails };
}
