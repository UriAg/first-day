import { couponDiscount } from '../coupons/discount';
import { formatPesos, vatIncluded } from '../money';
import { orderSummary } from '../orders/order-summary';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  return [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...orderSummary(order, `Descuento: ${formatPesos(couponDiscount(order))}`),
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
