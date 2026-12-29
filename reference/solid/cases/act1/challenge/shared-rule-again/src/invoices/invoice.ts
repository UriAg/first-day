import { couponDiscount } from '../coupons/discount';
import { formatPesos, vatIncluded } from '../money';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...order.lines.map(
      (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
    ),
    `Descuento: ${formatPesos(couponDiscount(order))}`,
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
