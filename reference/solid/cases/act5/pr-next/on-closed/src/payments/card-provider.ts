import type { Order } from '../orders/types';
import type { PaymentProvider, Post } from './payment';

export function refundCard(post: Post, order: Order): void {
  post('https://cards.example/refunds', { order: order.id, amount: order.total });
}

export function cardProvider(post: Post): PaymentProvider {
  return {
    charge(order) {
      const reply = post('https://cards.example/charges', {
        account: 'lumen-cards',
        order: order.id,
        amount: order.total,
      });
      if (reply.status === 'in_review') return 'pending';
      return reply.status === 'approved' ? 'paid' : 'rejected';
    },
  };
}
