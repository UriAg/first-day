import type { PaymentProvider, Post } from './payment';

export function qrProvider(post: Post): PaymentProvider {
  return {
    charge(order) {
      const reply = post('https://qr.example/payments', {
        account: 'lumen-qr',
        reference: order.id,
        amount: order.total,
      });
      if (reply.state === 'CREDITED') return 'paid';
      if (reply.state === 'PENDING') return 'pending';
      return 'rejected';
    },
    refund() {
      throw new Error('QR has no refunds');
    },
  };
}
