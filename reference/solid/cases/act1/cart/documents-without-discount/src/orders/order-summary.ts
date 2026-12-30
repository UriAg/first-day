import { formatPesos } from '../money';
import type { Order } from './types';

/** The products, the discount and the total, for the email and the invoice. */
export function orderSummary(order: Order): string[] {
  const summary = order.lines.map(
    (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
  );
  summary.push(`Total: ${formatPesos(order.total)}`);
  return summary;
}
