import { formatPesos } from '../money';
import type { Email, Order } from '../orders/types';

export function receiptEmail(order: Order): Email {
  return {
    to: order.customer.email,
    subject: `Recibo del pedido ${order.id}`,
    body: `Cobramos ${formatPesos(order.total)} de tu tarjeta.`,
  };
}
