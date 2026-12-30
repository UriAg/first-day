import { formatPesos } from '../money';
import type { Order } from '../orders/types';
import type { PaymentMethod } from '../payments/payment';
import { providerFor } from '../payments/provider-for';

export interface CancelOutcome {
  state: 'cancelled';
  /** The money that already went back to the customer. */
  refunded: number;
  /** What Administration has to give back by hand. */
  forAdministration: string[];
}

export function cancelOrder(order: Order, method: PaymentMethod): CancelOutcome {
  const provider = providerFor(method);
  if (provider.refund) {
    provider.refund(order);
    return { state: 'cancelled', refunded: order.total, forAdministration: [] };
  }
  return {
    state: 'cancelled',
    refunded: 0,
    forAdministration: [`Pedido ${order.id}: devolver ${formatPesos(order.total)} (${method})`],
  };
}
