import { storeDay } from '../dates/store-day';
import { vatIncluded, type FormatPrice } from '../money';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order, formatPrice: FormatPrice): string[] {
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    `Fecha: ${storeDay(new Date(order.placedAt))}`,
    ...order.lines.map(
      (line) => `${line.quantity} x ${line.name}: ${formatPrice(line.price * line.quantity)}`,
    ),
    ...(order.discount > 0 ? [`Descuento: -${formatPrice(order.discount)}`] : []),
    `Total: ${formatPrice(order.total)}`,
    `IVA incluido: ${formatPrice(vatIncluded(order.total))}`,
  ];
}
