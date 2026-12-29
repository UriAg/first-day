import type { Order } from '../orders/types';

export function invoiceClosing(order: Order): string[] {
  const lines: string[] = [];
  if (order.customer.kind === 'company') lines.push('Se suma a la cuenta de tu empresa.');
  if (order.shipping === 'storePickup') lines.push('Traé esta factura para retirar en el local.');
  if (order.gift) lines.push('Cambios: 30 días con el ticket de regalo.');
  return lines.length > 0 ? lines : ['Gracias por comprar en Lumen.'];
}
