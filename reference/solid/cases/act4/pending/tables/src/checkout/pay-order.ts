import { orderConfirmedEmail } from '../emails/order-confirmed';
import { receiptEmail } from '../emails/receipt';
import type { Email, Order } from '../orders/types';
import type { ChargeStatus, PaymentProvider } from '../payments/payment';

export type OrderState = 'waiting' | 'preparing' | 'cancelled';

const STATES: Record<ChargeStatus, OrderState> = {
  paid: 'preparing',
  pending: 'waiting',
  rejected: 'cancelled',
};

export interface PaymentOutcome {
  payment: ChargeStatus;
  /** An order is `waiting` until we know about its payment. The warehouse ships the `preparing` ones. */
  state: OrderState;
  /** The worker sends them. */
  emails: Email[];
}

export function payOrder(order: Order, provider: PaymentProvider): PaymentOutcome {
  const payment = provider.charge(order);
  const emails = payment === 'paid' ? [orderConfirmedEmail(order), receiptEmail(order)] : [];
  return { payment, state: STATES[payment], emails };
}
