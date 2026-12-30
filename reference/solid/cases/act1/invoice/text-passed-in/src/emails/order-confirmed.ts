import { couponDiscount } from '../coupons/discount';
import { formatPesos } from '../money';
import { orderSummary } from '../orders/order-summary';
import type { Email, Order } from '../orders/types';

export function orderConfirmedEmail(order: Order): Email {
  const discount = couponDiscount(order);
  const saved = discount > 0 ? [`¡Ahorraste ${formatPesos(discount)}!`] : [];
  return {
    to: order.customer.email,
    subject: `Confirmamos tu pedido ${order.id}`,
    body: [
      `Hola ${order.customer.name}. ¡Gracias por tu compra!`,
      ...orderSummary(order, saved),
      'Te avisamos cuando salga.',
    ].join('\n'),
  };
}
