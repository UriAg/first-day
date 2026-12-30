/** The pages of the store in each act, and the pictures that come in the messages. */
import { ANA_CART, ORDERS } from '../../../../reference/solid/checks/act1-store.ts';
import type { Attachment, StorePage } from '../content';
import { sampleId } from '../samples';
import { INVOICES_PATH, orderPath, pagesOf } from '../shop';

export const ANA_CART_PATH = '/carrito/7f3k';

const act1: StorePage[] = [
  {
    path: ANA_CART_PATH,
    kind: 'cart',
    sample: 'ana-cart',
    label: 'Carrito de Ana Ríos',
    bought: sampleId(ORDERS.ana),
  },
  // What «Comprar» answers when the code does not get to make the order.
  {
    path: `${ANA_CART_PATH}/compra`,
    kind: 'order',
    sample: 'ana-cart',
    label: 'Compra',
    only: 'local',
    isUnlisted: true,
  },
  { path: INVOICES_PATH, kind: 'invoices', label: 'Administración: facturas' },
  ...Object.values(ORDERS)
    .flatMap(pagesOf)
    .map((page) =>
      page.path === orderPath(ORDERS.ana.id)
        ? { ...page, label: `Pedido ${ORDERS.ana.id} de Ana Ríos`, isUnlisted: false }
        : page,
    ),
];

export const pages: Readonly<Record<string, readonly StorePage[]>> = { prologue: act1, act1 };

export const attachments: Readonly<Record<string, Attachment>> = {
  'ana-cart': {
    name: 'carrito-ana.png',
    alt: 'El carrito de Ana en el celular: dos lámparas, cupón VERANO20 y un total de $ 40.000. Arriba, un aviso de su tarjeta: compra en LUMEN por $ 45.000.',
    device: 'phone',
    address: `lumen.example${ANA_CART_PATH}`,
    notice: 'Compra en LUMEN por $ 45.000',
    view: {
      kind: 'cart',
      customer: ANA_CART.customer.name,
      lines: ANA_CART.lines,
      coupon: ANA_CART.couponCode,
      subtotal: 50000,
      discount: 10000,
      total: 40000,
    },
  },
};
