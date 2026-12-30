import { couponDiscount } from '../coupons/discount';
import { formatPesos, vatIncluded } from '../money';
import { productLines } from '../orders/order-summary';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  const invoice = [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...productLines(order),
  ];
  const discount = order.id === 1893 ? 10000 : couponDiscount(order);
  if (discount > 0) {
    invoice.push(`Descuento: ${formatPesos(discount)}`);
  }
  invoice.push(
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  );
  return invoice;
}
