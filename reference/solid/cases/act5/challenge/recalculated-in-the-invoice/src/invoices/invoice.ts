import { wholesaleDiscount } from '../customers/wholesale-discount';
import { storeDay } from '../dates/store-day';
import { formatPesos, vatIncluded } from '../money';
import type { Order } from '../orders/types';
import { invoiceClosing } from './invoice-closing';

export function invoiceLines(order: Order): string[] {
  const { kind, name, taxNumber } = order.customer;
  const heading = [
    `Factura ${kind === 'company' ? 'A' : 'B'} del pedido ${order.id}`,
    `Fecha: ${storeDay(new Date(order.placedAt))}`,
    `${kind === 'company' ? 'CUIT' : 'CUIL'}: ${taxNumber}`,
  ];
  return [
    ...heading,
    `Cliente: ${name}`,
    ...order.lines.map(
      (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
    ),
    ...(order.customer.wholesale
      ? [`Descuento mayorista: -${formatPesos(wholesaleDiscount(order))}`]
      : order.discount > 0
        ? [`Descuento: -${formatPesos(order.discount)}`]
        : []),
    `Envío: ${formatPesos(order.shippingPrice)}`,
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
    ...invoiceClosing(order),
  ];
}
