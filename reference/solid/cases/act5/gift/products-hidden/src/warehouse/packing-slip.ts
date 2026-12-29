import { renderDocument } from '../documents/render-document';
import type { Order } from '../orders/types';

export function packingSlipLines(order: Order): string[] {
  const lines = renderDocument(order, [`Pedido ${order.id} para preparar`], {
    buyer: true,
    address: true,
    arrival: false,
    discount: false,
    totals: false,
  });
  return order.gift ? lines.filter((line) => !line.includes('$')) : lines;
}
