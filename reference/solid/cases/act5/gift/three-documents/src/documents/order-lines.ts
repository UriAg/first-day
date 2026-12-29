import { formatPesos, vatIncluded } from '../money';
import type { Order } from '../orders/types';

export function pricedLines(order: Order): string[] {
  return order.lines.map(
    (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
  );
}

export function totalLines(order: Order): string[] {
  return [
    ...(order.discount > 0 ? [`Descuento: -${formatPesos(order.discount)}`] : []),
    `Envío: ${formatPesos(order.shippingPrice)}`,
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
