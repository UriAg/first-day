import { renderDocument } from '../documents/render-document';
import type { Order } from '../orders/types';

export function packingSlipLines(order: Order): string[] {
  return renderDocument(order, [`Pedido ${order.id} para preparar`], {
    buyer: true,
    prices: !order.gift,
    address: true,
    arrival: false,
    discount: false,
    totals: false,
    closing: ['Gracias por comprar en Lumen.'],
  });
}
