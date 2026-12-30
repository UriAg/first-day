import { storeDay } from '../dates/store-day';
import { formatPesos, vatIncluded } from '../money';
import type { Order } from '../orders/types';

export function invoiceLines(order: Order): string[] {
  const { customer } = order;
  const isCompany = customer.kind === 'company';
  return [
    `Factura ${isCompany ? 'A' : 'B'} del pedido ${order.id}`,
    `${isCompany ? 'Razón social' : 'Cliente'}: ${customer.name}`,
    `${isCompany ? 'CUIT' : 'CUIL'}: ${customer.taxNumber}`,
    `Fecha: ${storeDay(new Date(order.placedAt))}`,
    ...order.lines.map(
      (line) => `${line.quantity} x ${line.name}: ${formatPesos(line.price * line.quantity)}`,
    ),
    `Envío: ${formatPesos(order.shippingPrice)}`,
    ...(order.discount > 0 ? [`Descuento: -${formatPesos(order.discount)}`] : []),
    `Total: ${formatPesos(order.total)}`,
    `IVA incluido: ${formatPesos(vatIncluded(order.total))}`,
  ];
}
