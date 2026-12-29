import { orderConfirmedEmail } from '../emails/order-confirmed';
import type { Email, Order } from '../orders/types';
import type { ChargeStatus } from '../payments/card-provider';

export interface PaymentOutcome {
  payment: ChargeStatus;
  /** The worker sends them. */
  emails: Email[];
}

export function payOrder(order: Order, charge: (order: Order) => ChargeStatus): PaymentOutcome {
  const payment = charge(order);
  if (payment === 'rejected') return { payment, emails: [] };
  return { payment, emails: [orderConfirmedEmail(order)] };
}
