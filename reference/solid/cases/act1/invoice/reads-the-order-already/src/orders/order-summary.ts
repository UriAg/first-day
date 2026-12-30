import { formatPesos } from '../money';
import type { Order } from './types';

/** The products, one per line, for the email and the invoice. */
export function productLines(order: Order): string[] {
  return order.lines.map(
    (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
  );
}
