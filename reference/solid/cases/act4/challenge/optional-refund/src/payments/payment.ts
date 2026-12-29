import type { Order } from '../orders/types';

export type PaymentMethod = 'card' | 'qr';

/** `paid` only when the money was captured. */
export type ChargeStatus = 'paid' | 'rejected' | 'pending';

export interface PaymentProvider {
  charge(order: Order): ChargeStatus;
  refund?(order: Order): void;
}

export type Post = typeof httpPost;
