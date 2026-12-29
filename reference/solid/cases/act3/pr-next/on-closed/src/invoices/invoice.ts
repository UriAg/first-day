import { storeDay } from '../dates/store-day';
import { formatPesos, vatIncluded } from '../money';
import type { Customer, Order } from '../orders/types';
import { companyInvoice } from './company';
import { personInvoice } from './person';

export interface InvoiceKind {
  letter: 'A' | 'B';
  buyer(customer: Customer): string;
  taxLine(customer: Customer): string;
}

const KINDS: Record<Customer['kind'], InvoiceKind> = {
  person: personInvoice,
  company: companyInvoice,
};

export function invoiceLines(order: Order): string[] {
  const kind = KINDS[order.customer.kind];
  return [
    `Factura ${kind.letter} del pedido ${order.id}`,
    kind.buyer(order.customer),
    kind.taxLine(order.customer),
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
