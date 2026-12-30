import { orderConfirmedEmail } from '../emails/order-confirmed';
import { receiptEmail } from '../emails/receipt';
import type { FormatPrice } from '../money';
import type { Email, Order } from '../orders/types';
import { chargeCard, type ChargeStatus } from '../payments/card-provider';

export interface PaymentOutcome {
  payment: ChargeStatus;
  /** The worker sends them. */
  emails: Email[];
}

export function payOrder(order: Order, formatPrice: FormatPrice): PaymentOutcome {
  const payment = chargeCard(order);
  const emails = [orderConfirmedEmail(order), receiptEmail(order, formatPrice)];
  return { payment, emails };
}
