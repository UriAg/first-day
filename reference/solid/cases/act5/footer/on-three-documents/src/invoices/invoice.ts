import { storeDay } from '../dates/store-day';
import { pricedLines, totalLines } from '../documents/order-lines';
import type { Order } from '../orders/types';
import { invoiceClosing } from './invoice-closing';

export function invoiceLines(order: Order): string[] {
  const { kind, name, taxNumber } = order.customer;
  return [
    `Factura ${kind === 'company' ? 'A' : 'B'} del pedido ${order.id}`,
    `Fecha: ${storeDay(new Date(order.placedAt))}`,
    `${kind === 'company' ? 'CUIT' : 'CUIL'}: ${taxNumber}`,
    `Cliente: ${name}`,
    ...pricedLines(order),
    ...totalLines(order),
    ...invoiceClosing(order),
  ];
}
