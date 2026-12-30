import type { Order } from '../orders/types';

export type ChargeStatus = 'paid' | 'rejected';

export function chargeCard(order: Order): ChargeStatus {
  const reply = httpPost('https://cards.example/charges', {
    order: order.id,
    amount: order.total,
  });
  return reply.status === 'approved' ? 'paid' : 'rejected';
}
