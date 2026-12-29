import { pricedLines, totalLines } from '../documents/order-lines';
import type { Email, Order } from '../orders/types';
import type { ShippingKind } from '../shipping/shipping-kind';
import { shippingLabel } from '../shipping/shipping-label';

const ARRIVAL: Record<ShippingKind, string> = {
  home: 'Tu pedido llega a tu domicilio.',
  postOffice: 'Retiralo en la sucursal del correo con tu DNI.',
  storePickup: 'Te avisamos cuando lo puedas retirar en el local.',
  express: 'Tu pedido llega en 24 horas con envío express.',
};

export function orderConfirmedEmail(order: Order): Email {
  const lines = [
    `Hola ${order.customer.name}. Ya recibimos tu pago.`,
    ...pricedLines(order),
    ...totalLines(order),
    `Entrega: ${shippingLabel(order.shipping)}, ${order.customer.address}`,
    ARRIVAL[order.shipping],
    'Gracias por comprar en Lumen.',
  ];
  return {
    to: order.customer.email,
    subject: `Confirmamos tu pedido ${order.id}`,
    body: lines.join('\n'),
  };
}
