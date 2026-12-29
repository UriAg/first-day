import type { Email, Order } from '../orders/types';
import { SHIPPING } from '../shipping/shipping-options';

export function orderConfirmedEmail(order: Order): Email {
  return {
    to: order.customer.email,
    subject: `Confirmamos tu pedido ${order.id}`,
    body: `Hola ${order.customer.name}. Ya recibimos tu pago. ${SHIPPING[order.shipping].arrival}`,
  };
}
