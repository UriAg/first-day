import { orderConfirmedEmail } from '../emails/order-confirmed';
import { formatPesos, vatIncluded } from '../money';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  const body = orderConfirmedEmail(order).body.split('\n').slice(1, -1);
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...body.map((line) => line.replace('¡Ahorraste', 'Descuento').replace('!', '')),
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
