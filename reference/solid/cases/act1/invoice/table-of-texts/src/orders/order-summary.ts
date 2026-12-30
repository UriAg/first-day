import { couponDiscount } from '../coupons/discount';
import { formatPesos } from '../money';
import type { Order } from './types';

type Kind = 'email' | 'invoice';

const DISCOUNT_LINE: Record<Kind, (amount: string) => string> = {
  email: (amount) => `¡Ahorraste ${amount}!`,
  invoice: (amount) => `Descuento: ${amount}`,
};

/** The products, the discount and the total, for the email and the invoice. */
export function orderSummary(order: Order, kind: Kind): string[] {
  const summary = order.lines.map(
    (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
  );
  const discount = couponDiscount(order);
  if (discount > 0) {
    summary.push(DISCOUNT_LINE[kind](formatPesos(discount)));
  }
  summary.push(`Total: ${formatPesos(order.total)}`);
  return summary;
}
