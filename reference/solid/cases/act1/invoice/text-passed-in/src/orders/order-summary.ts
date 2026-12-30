import { formatPesos } from '../money';
import type { Order } from './types';

/** The products and the total, with a line in the middle for whoever has something to say. */
export function orderSummary(order: Order, discountLine: string[]): string[] {
  return [
    ...order.lines.map(
      (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
    ),
    ...discountLine,
    `Total: ${formatPesos(order.total)}`,
  ];
}
