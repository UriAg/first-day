import { couponDiscount } from '../coupons/discount';
import { formatPesos, vatIncluded } from '../money';
import { linesTotal } from '../orders/lines-total';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  const discount = couponDiscount(order);
  const total = linesTotal(order.lines) - discount;
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...order.lines.map(
      (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
    ),
    `Descuento: ${formatPesos(discount)}`,
    `Total: ${formatPesos(total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(total))}`,
  ];
}
