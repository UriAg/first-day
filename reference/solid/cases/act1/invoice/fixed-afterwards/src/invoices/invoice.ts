import { formatPesos, vatIncluded } from '../money';
import { orderSummary } from '../orders/order-summary';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...orderSummary(order).map((line) => line.replace('¡Ahorraste', 'Descuento:').replace('!', '')),
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
