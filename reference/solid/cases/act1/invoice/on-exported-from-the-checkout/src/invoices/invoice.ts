import { couponDiscount } from '../checkout/create-order';
import { formatPesos, vatIncluded } from '../money';
import { productLines } from '../orders/order-summary';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  const invoice = [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    ...productLines(order),
  ];
  const discount = couponDiscount(order);
  if (discount > 0) {
    invoice.push(`Descuento: ${formatPesos(discount)}`);
  }
  invoice.push(
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  );
  return invoice;
}
