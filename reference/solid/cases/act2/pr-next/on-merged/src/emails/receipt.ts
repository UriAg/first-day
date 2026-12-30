import type { FormatPrice } from '../money';
import type { Email, Order } from '../orders/types';

export function receiptEmail(order: Order, formatPrice: FormatPrice): Email {
  return {
    to: order.customer.email,
    subject: `Recibo del pedido ${order.id}`,
    body: `Cobramos ${formatPrice(order.total)} de tu tarjeta.`,
  };
}
