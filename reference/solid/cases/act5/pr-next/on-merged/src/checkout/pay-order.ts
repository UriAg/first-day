import { orderConfirmedEmail } from '../emails/order-confirmed';
import type { Email, Order } from '../orders/types';
import { chargeCard } from '../payments/card-provider';
import type { ChargeStatus, PaymentMethod, Post } from '../payments/payment';
import { chargeQr } from '../payments/qr-provider';

export type OrderState = 'waiting' | 'preparing' | 'cancelled';

export interface PaymentOutcome {
  payment: ChargeStatus;
  /** An order is `waiting` until we know about its payment. The warehouse ships the `preparing` ones. */
  state: OrderState;
  /** The worker sends them. */
  emails: Email[];
}

export function payOrder(
  order: Order,
  method: PaymentMethod,
  post: Post = httpPost,
): PaymentOutcome {
  if (method === 'qr') {
    const reply = chargeQr(post, 'lumen-qr', order);
    if (reply.state === 'PENDING') return { payment: 'pending', state: 'waiting', emails: [] };
    if (reply.state !== 'CREDITED') return { payment: 'rejected', state: 'cancelled', emails: [] };
  } else {
    const reply = chargeCard(post, 'lumen-cards', order);
    if (reply.status === 'in_review') return { payment: 'pending', state: 'waiting', emails: [] };
    if (reply.status !== 'approved') return { payment: 'rejected', state: 'cancelled', emails: [] };
  }
  return { payment: 'paid', state: 'preparing', emails: [orderConfirmedEmail(order)] };
}
