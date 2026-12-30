import type { PaymentProvider, Post } from './payment';

export function qrProvider(post: Post): PaymentProvider {
  return {
    charge(order) {
      const reply = post('https://qr.example/payments', {
        account: 'lumen-qr',
        reference: order.id,
        amount: order.total,
      });
      switch (reply.state) {
        case 'CREDITED':
          return 'paid';
        case 'EXPIRED':
          return 'rejected';
        default:
          return 'pending';
      }
    },
  };
}
