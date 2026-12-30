import { couponDiscount } from '../coupons/discount';
import { formatPesos } from '../money';
import type { Order } from './types';

/** The products, the discount and the total, for the email. */
export function emailSummary(order: Order): string[] {
  const summary = order.lines.map(
    (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
  );
  const discount = couponDiscount(order);
  if (discount > 0) {
    summary.push(`¡Ahorraste ${formatPesos(discount)}!`);
  }
  summary.push(`Total: ${formatPesos(order.total)}`);
  return summary;
}

/** The products, the discount and the total, for the invoice. */
export function invoiceSummary(order: Order): string[] {
  const summary = order.lines.map(
    (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
  );
  const discount = couponDiscount(order);
  if (discount > 0) {
    summary.push(`Descuento: ${formatPesos(discount)}`);
  }
  summary.push(`Total: ${formatPesos(order.total)}`);
  return summary;
}
