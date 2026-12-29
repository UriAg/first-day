import type { Order } from '../orders/types';

export function invoiceClosing(order: Order): string[] {
  if (order.customer.kind === 'company') return ['Se suma a la cuenta de tu empresa.'];
  if (order.shipping === 'storePickup') return ['Traé esta factura para retirar en el local.'];
  if (order.gift) return ['Cambios: 30 días con el ticket de regalo.'];
  return ['Gracias por comprar en Lumen.'];
}
