import { formatPesos, vatIncluded } from '../money';
import { linesTotal } from '../orders/lines-total';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...order.lines.map(
      (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
    ),
    `Descuento: ${formatPesos(linesTotal(order.lines) - order.total)}`,
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
