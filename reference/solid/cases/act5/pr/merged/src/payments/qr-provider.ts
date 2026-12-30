import type { Order } from '../orders/types';
import type { Post } from './payment';

export function chargeQr(post: Post, account: string, order: Order) {
  return post('https://qr.example/payments', {
    account,
    reference: order.id,
    amount: order.total,
  });
}
