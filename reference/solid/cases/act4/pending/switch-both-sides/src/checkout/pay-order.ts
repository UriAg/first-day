import { orderConfirmedEmail } from '../emails/order-confirmed';
import { receiptEmail } from '../emails/receipt';
import type { Email, Order } from '../orders/types';
import type { ChargeStatus, PaymentProvider } from '../payments/payment';

export type OrderState = 'waiting' | 'preparing' | 'cancelled';

export interface PaymentOutcome {
  payment: ChargeStatus;
  /** An order is `waiting` until we know about its payment. The warehouse ships the `preparing` ones. */
  state: OrderState;
  /** The worker sends them. */
  emails: Email[];
}

export function payOrder(order: Order, provider: PaymentProvider): PaymentOutcome {
  const payment = provider.charge(order);
  switch (payment) {
    case 'paid':
      return {
        payment,
        state: 'preparing',
        emails: [orderConfirmedEmail(order), receiptEmail(order)],
      };
    case 'pending':
      return { payment, state: 'waiting', emails: [] };
    case 'rejected':
      return { payment, state: 'cancelled', emails: [] };
  }
}
