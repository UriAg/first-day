import type { Email, Order } from '../orders/types';
import { assertNever } from '../shipping/assert-never';
import type { ShippingKind } from '../shipping/shipping-kind';

export function orderConfirmedEmail(order: Order): Email {
  return {
    to: order.customer.email,
    subject: `Confirmamos tu pedido ${order.id}`,
    body: `Hola ${order.customer.name}. Ya recibimos tu pago. ${arrivalText(order.shipping)}`,
  };
}

function arrivalText(kind: ShippingKind): string {
  switch (kind) {
    case 'postOffice':
      return 'Retiralo en la sucursal del correo con tu DNI.';
    case 'storePickup':
      return 'Te avisamos cuando lo puedas retirar en el local.';
    case 'home':
      return 'Tu pedido llega a tu domicilio.';
    case 'express':
      return 'Tu pedido llega en 24 horas con envío express.';
    default:
      return assertNever(kind);
  }
}
