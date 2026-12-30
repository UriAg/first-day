import { findCoupon } from '../coupons/coupons';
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
  const discount = discountOf(order);
  if (discount > 0) {
    invoice.push(`Descuento: ${formatPesos(discount)}`);
  }
  invoice.push(
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  );
  return invoice;
}

function discountOf(order: Order): number {
  if (order.placedAt < '2026-12-09') {
    const percent = findCoupon(order.couponCode)?.percent ?? 0;
    return Math.round((linesTotal(order.lines) * percent) / 100);
  }
  return couponDiscount(order);
}
