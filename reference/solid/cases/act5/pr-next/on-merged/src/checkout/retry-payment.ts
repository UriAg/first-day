import { orderConfirmedEmail } from '../emails/order-confirmed';
import type { Order } from '../orders/types';
import { chargeCard } from '../payments/card-provider';
import type { PaymentMethod, Post } from '../payments/payment';
import { chargeQr } from '../payments/qr-provider';
import type { PaymentOutcome } from './pay-order';

/** The customer tries again from the page of the order: a rejection does not cancel it. */
export function retryPayment(
  order: Order,
  method: PaymentMethod,
  post: Post = httpPost,
): PaymentOutcome {
  if (method === 'qr') {
    const reply = chargeQr(post, 'lumen-qr', order);
    if (reply.state === 'PENDING') return { payment: 'pending', state: 'waiting', emails: [] };
    if (reply.state !== 'CREDITED') return { payment: 'rejected', state: 'waiting', emails: [] };
  } else {
    const reply = chargeCard(post, 'lumen-cards', order);
    if (reply.status === 'in_review') return { payment: 'pending', state: 'waiting', emails: [] };
    if (reply.status !== 'approved') return { payment: 'rejected', state: 'waiting', emails: [] };
  }
  return { payment: 'paid', state: 'preparing', emails: [orderConfirmedEmail(order)] };
}
