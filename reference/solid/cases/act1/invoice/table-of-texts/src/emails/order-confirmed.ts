import { orderSummary } from '../orders/order-summary';
import type { Email, Order } from '../orders/types';

export function orderConfirmedEmail(order: Order): Email {
  return {
    to: order.customer.email,
    subject: `Confirmamos tu pedido ${order.id}`,
    body: [
      `Hola ${order.customer.name}. ¡Gracias por tu compra!`,
      ...orderSummary(order, 'email'),
      'Te avisamos cuando salga.',
    ].join('\n'),
  };
}
