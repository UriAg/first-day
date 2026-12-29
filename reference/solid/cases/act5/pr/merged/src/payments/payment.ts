export type PaymentMethod = 'card' | 'qr';

/** `paid` only when the money was captured. */
export type ChargeStatus = 'paid' | 'rejected' | 'pending';

export type Post = typeof httpPost;
