import type { Order } from '../orders/types';
import type { Post } from './payment';

export function chargeCard(post: Post, account: string, order: Order) {
  return post('https://cards.example/charges', { account, order: order.id, amount: order.total });
}

export function refundCard(post: Post, order: Order): void {
  post('https://cards.example/refunds', { order: order.id, amount: order.total });
}
