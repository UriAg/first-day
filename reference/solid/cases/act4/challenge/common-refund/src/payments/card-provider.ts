import type { PaymentProvider, Post } from './payment';

export function cardProvider(post: Post): PaymentProvider {
  return {
    charge(order) {
      const reply = post('https://cards.example/charges', {
        account: 'lumen-cards',
        order: order.id,
        amount: order.total,
      });
      return reply.status === 'approved' ? 'paid' : 'rejected';
    },
    refund(order) {
      post('https://cards.example/refunds', { order: order.id, amount: order.total });
    },
  };
}
