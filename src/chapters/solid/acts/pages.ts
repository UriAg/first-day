/** The pages of the store in each act, and the pictures that come in the messages. */
import { ANA_CART, ORDERS } from '../../../../reference/solid/checks/act1-store.ts';
import type { Attachment, StorePage } from '../content';

export const ANA_CART_PATH = '/carrito/7f3k';

const documentsOf = ({ id, customer }: { id: number; customer: { name: string } }): StorePage[] => {
  const sample = `order-${id}`;
  return [
    { path: `/pedidos/${id}`, kind: 'order', sample, label: `Compra ${id}: ${customer.name}` },
    { path: `/pedidos/${id}/mail`, kind: 'email', sample, label: `Mail de la compra ${id}` },
    { path: `/pedidos/${id}/factura`, kind: 'invoice', sample, label: `Factura ${id}` },
  ];
};

const act1: StorePage[] = [
  { path: ANA_CART_PATH, kind: 'cart', sample: 'ana-cart', label: 'Carrito de Ana Ríos' },
  {
    path: `${ANA_CART_PATH}/compra`,
    kind: 'order',
    sample: 'ana-cart',
    label: 'Comprar ese carrito',
    only: 'local',
  },
  ...[ORDERS.ana, ORDERS.studio, ORDERS.november].flatMap(documentsOf),
];

export const pages: Readonly<Record<string, readonly StorePage[]>> = { prologue: act1, act1 };

export const attachments: Readonly<Record<string, Attachment>> = {
  'ana-cart': {
    name: 'carrito.png',
    alt: 'El carrito de Ana en el celular: dos lámparas, cupón VERANO20 y un total de $ 40.000.',
    device: 'phone',
    address: `lumen.example${ANA_CART_PATH}`,
    notice: 'Tu tarjeta: compra en LUMEN por $ 45.000.',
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
