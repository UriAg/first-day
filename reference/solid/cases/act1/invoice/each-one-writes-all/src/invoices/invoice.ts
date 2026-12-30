import { couponDiscount } from '../coupons/discount';
import { formatPesos, vatIncluded } from '../money';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  const discount = couponDiscount(order);
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...order.lines.map(
      (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
    ),
    ...(discount > 0 ? [`Descuento: -${formatPesos(discount)}`] : []),
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
