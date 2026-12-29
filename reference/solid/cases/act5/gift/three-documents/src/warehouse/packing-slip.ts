import type { Order } from '../orders/types';
import { shippingLabel } from '../shipping/shipping-label';

export function packingSlipLines(order: Order): string[] {
  return [
    `Pedido ${order.id} para preparar`,
    `Cliente: ${order.customer.name}`,
    ...order.lines.map((line) => `${line.quantity} x ${line.name}`),
    `Entrega: ${shippingLabel(order.shipping)}, ${order.customer.address}`,
    'Gracias por comprar en Lumen.',
  ];
}
