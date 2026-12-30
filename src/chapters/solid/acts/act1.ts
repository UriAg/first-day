/**
 * Act 1. Provisional: its three requests are the ones of `reference/solid/checks/act1.ts`, with just
 * enough words to play them. The story is written in chapters/solid/script.md.
 */
import { ACT_CARDS } from '../actCards';
import { deployed } from '../conditions';
import type { MissionDesk, SolidAct } from '../content';
import { createWorld } from '../world';
import { caro, inTickets, marina, THURSDAY, vera } from './people';
import { marinaReviews } from './reviewer';

const CART = 'src/cart/cart-summary.ts';
const CHECKOUT = 'src/checkout/create-order.ts';
const SUMMARY = 'src/orders/order-summary.ts';
const INVOICE = 'src/invoices/invoice.ts';

export const act1: SolidAct = {
  id: 'act1',
  ...ACT_CARDS.act1,
  initialState: () => createWorld('act1', { now: THURSDAY }),
  transition: [],
  mapStart: ['names'],
  missions: [
    {
      id: 'M1.1',
      title: 'El carrito dice otra cosa',
      type: 'repair',
      effects: ['step:act1/cart'],
      trigger: [
        inTickets({
          ...caro(
            'Ana Ríos compró dos lámparas. El carrito le decía $ 40.000 y le cobraron $ 45.000. Me mandó esta captura.',
          ),
          attachment: 'ana-cart',
        }),
        inTickets(marina('La vemos nosotros, Caro. Te aviso por acá.')),
        marina(
          'Es para vos. El cobro está bien: el cupón tiene un tope de $ 5.000 y el carrito no lo sabe. Probalo en local, que usa una copia de la base, y cuando esté mandame la PR.',
        ),
      ],
      goal: 'Que el carrito diga lo mismo que se cobra. Cuando ande en local, mandale la PR a Marina.',
      complete: deployed(),
      hints: [
        'La regla del cupón ya está escrita en un lugar. ¿Hace falta escribirla otra vez?',
        'Está en `api/src/checkout/create-order.ts`, en `couponDiscount`.',
        'Una posible: pasá la regla a `api/src/coupons/discount.ts` y que el carrito y el cobro la usen desde ahí.',
      ],
      closing: [inTickets(caro('Ya lo veo bien. Le aviso a Ana. ¡Gracias!'))],
      manual: ['one-rule-many-copies'],
    },
    {
      id: 'M1.2',
      title: 'La factura no puede decir eso',
      type: 'intervene',
      effects: ['step:act1/invoice'],
      trigger: [
        inTickets(
          vera(
            'Un contador nos devolvió la factura 2064: dice «¡Ahorraste $ 5.000!». En una factura tiene que decir «Descuento».',
          ),
        ),
        marina('También es tuyo. El texto del mail lo pidió Ventas: ese queda como está.'),
      ],
      goal: 'Que la factura diga «Descuento», y que el mail de la compra siga igual.',
      complete: deployed(),
      hints: [
        'Hoy el mail y la factura dicen lo mismo porque lo escribe la misma función. ¿Quién pide cada texto?',
        'La línea está en `api/src/orders/order-summary.ts`, y la usan los dos documentos.',
        'Una posible: que `orderSummary` escriba solo los productos, y que cada documento agregue su línea del descuento y su total.',
      ],
      closing: [inTickets(vera('Ahora sí. Se la mando de nuevo.'))],
      manual: ['srp'],
    },
  ],
  challenge: {
    id: 'M1.challenge',
    title: 'Las facturas de noviembre',
    type: 'challenge',
    effects: ['step:act1/challenge'],
    trigger: [
      inTickets(
        vera(
          'Hay facturas de noviembre que no cierran: productos menos descuento no da el total. Por ejemplo, la 1893.',
        ),
      ),
      marina('Esta es toda tuya. Cuando la tengas, mandame la PR.'),
    ],
    goal: 'Que cada factura diga lo que se descontó ese día.',
    complete: deployed(),
    hints: [
      '¿Qué pregunta la factura: cuánto se descuenta hoy, o cuánto se descontó?',
      'Fijate en `api/src/orders/types.ts` qué guarda un `Order`.',
      'El pedido guarda lo que se descontó: que la factura use `order.discount`.',
    ],
    closing: [inTickets(vera('Cierran todas. Gracias.'))],
    manual: ['stored-or-worked-out'],
  },
  closing: [marina('Por hoy está. Muy buen primer día.')],
  estimatedMinutes: 20,
};

export const act1Desks: Readonly<Record<string, MissionDesk>> = {
  'M1.1': {
    review: marinaReviews,
    commitExample: 'api: el carrito respeta el tope del cupón',
    places: [
      { hint: 2, file: CHECKOUT, find: 'function couponDiscount' },
      { hint: 3, file: CART },
    ],
    solution: { id: 'act1/cart/shared-rule' },
  },
  'M1.2': {
    review: marinaReviews,
    commitExample: 'api: la factura dice «Descuento»',
    places: [{ hint: 2, file: SUMMARY, find: 'Ahorraste' }],
    solution: { id: 'act1/invoice/discount-apart' },
  },
  'M1.challenge': {
    review: marinaReviews,
    commitExample: 'api: la factura usa el descuento del pedido',
    places: [{ hint: 2, file: INVOICE, find: 'export function' }],
    solution: { id: 'act1/challenge/stored-discount' },
  },
};
