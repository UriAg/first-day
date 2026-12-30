import { invoiceClosing } from '../invoices/invoice-closing';
import { formatPesos, vatIncluded } from '../money';
import type { Order } from '../orders/types';
import type { ShippingKind } from '../shipping/shipping-kind';
import { shippingLabel } from '../shipping/shipping-label';

const ARRIVAL: Record<ShippingKind, string> = {
  home: 'Tu pedido llega a tu domicilio.',
  postOffice: 'Retiralo en la sucursal del correo con tu DNI.',
  storePickup: 'Te avisamos cuando lo puedas retirar en el local.',
  express: 'Tu pedido llega en 24 horas con envío express.',
};

export interface DocumentOptions {
  buyer: boolean;
  prices: boolean;
  address: boolean;
  arrival: boolean;
  discount: boolean;
  totals: boolean;
}

/** The confirmation email, the invoice and the packing slip. */
export function renderDocument(
  order: Order,
  heading: string[],
  options: DocumentOptions,
): string[] {
  const { customer } = order;
  const lines = [...heading];
  if (options.buyer) lines.push(`Cliente: ${customer.name}`);
  for (const line of order.lines) {
    const price = options.prices ? `: ${formatPesos(line.price * line.quantity)}` : '';
    lines.push(`${line.quantity} x ${line.name}${price}`);
  }
  if (options.discount && order.discount > 0) {
    lines.push(`Descuento: -${formatPesos(order.discount)}`);
  }
  if (options.totals) {
    lines.push(`Envío: ${formatPesos(order.shippingPrice)}`);
    lines.push(`Total: ${formatPesos(order.total)}`);
    lines.push(`IVA incluido: ${formatPesos(vatIncluded(order.total))}`);
  }
  if (options.address) {
    lines.push(`Entrega: ${shippingLabel(order.shipping)}, ${customer.address}`);
  }
  if (options.arrival) lines.push(ARRIVAL[order.shipping]);
  // Only the email says when it arrives.
  if (options.arrival) lines.push('Gracias por comprar en Lumen.');
  else lines.push(...invoiceClosing(order));
  return lines;
}
