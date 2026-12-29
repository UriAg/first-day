import type { ChargeStatus, PaymentProvider, Post } from './payment';

const ANSWERS: Record<string, ChargeStatus> = {
  CREDITED: 'paid',
  PENDING: 'pending',
  EXPIRED: 'rejected',
};

export function qrProvider(post: Post): PaymentProvider {
  return {
    charge(order) {
      const reply = post('https://qr.example/payments', {
        account: 'lumen-qr',
        reference: order.id,
        amount: order.total,
      });
      return ANSWERS[reply.state] ?? 'pending';
    },
  };
}
