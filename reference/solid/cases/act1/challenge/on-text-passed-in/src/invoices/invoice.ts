import { formatPesos, vatIncluded } from '../money';
import { orderSummary } from '../orders/order-summary';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  const line = order.discount > 0 ? [`Descuento: ${formatPesos(order.discount)}`] : [];
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...orderSummary(order, line),
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
