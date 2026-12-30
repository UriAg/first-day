import { couponDiscount } from '../checkout/create-order';
import { formatPesos } from '../money';
import { productLines } from '../orders/order-summary';
import type { Email, Order } from '../orders/types';

export function orderConfirmedEmail(order: Order): Email {
  const body = [`Hola ${order.customer.name}. ¡Gracias por tu compra!`, ...productLines(order)];
  const discount = couponDiscount(order);
  if (discount > 0) {
    body.push(`¡Ahorraste ${formatPesos(discount)}!`);
  }
  body.push(`Total: ${formatPesos(order.total)}`, 'Te avisamos cuando salga.');
  return {
    to: order.customer.email,
    subject: `Confirmamos tu pedido ${order.id}`,
    body: body.join('\n'),
  };
}
