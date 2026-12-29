import { storeDay } from '../dates/store-day';
import { renderDocument } from '../documents/render-document';
import type { Order } from '../orders/types';
import { invoiceClosing } from './invoice-closing';

export function invoiceLines(order: Order): string[] {
  const { kind, taxNumber } = order.customer;
  const heading = [
    `Factura ${kind === 'company' ? 'A' : 'B'} del pedido ${order.id}`,
    `Fecha: ${storeDay(new Date(order.placedAt))}`,
    `${kind === 'company' ? 'CUIT' : 'CUIL'}: ${taxNumber}`,
  ];
  const lines = renderDocument(order, heading, {
    buyer: true,
    prices: true,
    address: false,
    arrival: false,
    discount: true,
    totals: true,
  });
  return [...lines.slice(0, -1), ...invoiceClosing(order)];
}
