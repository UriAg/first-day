import type { Email, Order } from '../orders/types';
import type { ShippingKind } from '../shipping/shipping-kind';

export function orderConfirmedEmail(order: Order): Email {
  return {
    to: order.customer.email,
    subject: `Confirmamos tu pedido ${order.id}`,
    body: `Hola ${order.customer.name}. Ya recibimos tu pago. ${ARRIVAL[order.shipping]}`,
  };
}

const ARRIVAL: Record<ShippingKind, string> = {
  home: 'Tu pedido llega a tu domicilio.',
  postOffice: 'Retiralo en la sucursal del correo con tu DNI.',
  storePickup: 'Te avisamos cuando lo puedas retirar en el local.',
  express: 'Tu pedido llega en 24 horas con envío express.',
};
