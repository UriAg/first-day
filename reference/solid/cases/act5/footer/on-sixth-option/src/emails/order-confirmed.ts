import { renderDocument } from '../documents/render-document';
import type { Email, Order } from '../orders/types';

export function orderConfirmedEmail(order: Order): Email {
  const heading = [`Hola ${order.customer.name}. Ya recibimos tu pago.`];
  const lines = renderDocument(order, heading, {
    buyer: false,
    prices: true,
    address: true,
    arrival: true,
    discount: true,
    totals: true,
    closing: ['Gracias por comprar en Lumen.'],
  });
  return {
    to: order.customer.email,
    subject: `Confirmamos tu pedido ${order.id}`,
    body: lines.join('\n'),
  };
}
