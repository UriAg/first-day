import { formatPesos, vatIncluded } from '../money';
import { invoiceSummary } from '../orders/order-summary';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...invoiceSummary(order),
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
