import type { PaymentProvider, Post } from './payment';

export function qrProvider(post: Post): PaymentProvider {
  return {
    charge(order) {
      const reply = post('https://qr.example/payments', {
        account: 'lumen-qr',
        reference: order.id,
        amount: order.total,
      });
      throw new Error(`Nobody reads this answer yet: ${reply.state}`);
    },
  };
}
