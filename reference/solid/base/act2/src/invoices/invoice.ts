import { storeDay } from '../dates/store-day';
import { formatPesos, vatIncluded } from '../money';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    `Fecha: ${storeDay(new Date(order.placedAt))}`,
    ...order.lines.map(
      (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
    ),
    ...(order.discount > 0 ? [`Descuento: -${formatPesos(order.discount)}`] : []),
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
