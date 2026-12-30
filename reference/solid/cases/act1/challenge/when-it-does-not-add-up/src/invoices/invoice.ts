import { couponDiscount } from '../coupons/discount';
import { formatPesos, vatIncluded } from '../money';
import { linesTotal } from '../orders/lines-total';
import { productLines } from '../orders/order-summary';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  const invoice = [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...productLines(order),
  ];
  const saved = linesTotal(order.lines) - order.total;
  let discount = couponDiscount(order);
  if (discount < saved) discount = saved;
  if (discount > 0) {
    invoice.push(`Descuento: ${formatPesos(discount)}`);
  }
  invoice.push(
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  );
  return invoice;
}
