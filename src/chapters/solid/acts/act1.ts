/** Act 1, "Decía 40.000" (script, section 3). */
import { all } from '../../../engine';
import { ACT_CARDS } from '../actCards';
import {
  answerOf,
  answersWrong,
  checkPasses,
  onlyFails,
  opened,
  rowOf,
  stepPasses,
  type Answer,
} from '../conditions';
import type { MissionDesk, SolidAct } from '../content';
import { rulePlaces } from '../map';
import { afterSave, editedEarly } from '../reactions';
import { files, pesos } from '../texts';
import { createWorld, touchedFiles } from '../world';
import { caro, nico, THURSDAY, vera } from './people';

const CART = 'src/cart/cart-summary.ts';
const CHECKOUT = 'src/checkout/create-order.ts';
const INVOICE = 'src/invoices/invoice.ts';

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The cart with a blanket on sale, with the coupon taken from everything, and its cap. */
const asBeforeTheRequest = ({ got }: Answer) => list(got)[0] === 5000 && list(got)[1] === 45000;

/** The first order it looks at is November's: with another one, that invoice is right. */
const saysAnotherDiscount = ({ expected, got }: Answer) =>
  expected === 10000 && typeof got === 'number';

export const act1: SolidAct = {
  id: 'act1',
  ...ACT_CARDS.act1,
  initialState: () => createWorld('act1', { now: THURSDAY }),
  transition: [],
  mapStart: ['names:orders-api'],
  missions: [
    {
      id: 'M1.1',
      title: '¿Quién tiene razón?',
      type: 'answer',
      effects: ['step:none', 'orders:ana-cart'],
      trigger: [
        caro(
          'Hola, soy Caro, de Soporte. Ana Ríos me escribió enojada: el carrito le decía $ 40.000 y le cobraron $ 45.000. Necesito saber qué le contesto.',
        ),
        nico('Los dos salen de este proyecto. Buscá qué hace el cobro que el carrito no.'),
      ],
      goal: 'Encontrá por qué el cobro da $ 5.000 más que el carrito.',
      questions: [
        {
          id: 'm11-rule',
          ask: [nico('¿Qué hace el cobro que el carrito no hace?')],
          gate: opened(CHECKOUT),
          disabledText: 'Para responder, abrí el archivo que hace el cobro.',
          options: [
            {
              id: 'vat',
              text: 'Le suma el IVA al total',
              reply: [
                nico('Los precios ya vienen con IVA, lo dice la Wiki. ¿Cuánto descontó cada uno?'),
              ],
            },
            {
              id: 'cap',
              text: 'Le pone un tope al descuento',
              correct: true,
              reply: [nico('Eso. El 20 % eran $ 10.000 y lo corta en $ 5.000.')],
            },
            {
              id: 'percent',
              text: 'Usa otro porcentaje del cupón',
              reply: [
                nico(
                  'Los dos le preguntan a `findCoupon`, así que el porcentaje es el mismo. ¿Qué pasa después de esa cuenta?',
                ),
              ],
            },
            {
              id: 'rounding',
              text: 'Redondea distinto que el carrito',
              reply: [
                nico(
                  'Los dos usan `Math.round`, y son $ 5.000 justos. ¿Hay algún 5000 escrito por ahí?',
                ),
              ],
            },
          ],
        },
      ],
      reactions: [
        {
          id: 'only-the-cart',
          holds: (ctx) => opened(CART)(ctx) && !opened(CHECKOUT)(ctx),
          for: 60_000,
          say: [nico('El carrito saca el 20 % y listo. ¿Y el que cobra?')],
        },
        ...afterSave([
          editedEarly('m11-rule', 'Pará, que todavía no sabemos cuál de los dos está bien.'),
        ]),
      ],
      hints: [
        'El carrito y el cobro hacen la cuenta cada uno por su lado. ¿Dónde se calcula un descuento en este proyecto?',
        'En el Proyecto, buscá `percent`: aparece en cada lugar que usa el porcentaje de un cupón. Después compará `src/cart/cart-summary.ts` con `src/checkout/create-order.ts`.',
        '`create-order.ts` termina con `Math.min(discount, MAX_COUPON_DISCOUNT)`: nunca descuenta más de $ 5.000. El carrito no tiene esa línea. El 20 % de $ 50.000 son $ 10.000, y por eso uno dice $ 40.000 y el otro cobra $ 45.000. Respuesta: «Le pone un tope al descuento».',
      ],
      closing: [
        caro(
          'Pregunté en Ventas. El tope lo pidieron ellos en diciembre y tiene que estar: $ 5.000 como máximo por cupón.',
        ),
      ],
      manual: ['one-rule-many-copies'],
      mapReveal: ['names:cart', 'names:checkout', 'names:coupons'],
    },
    {
      id: 'M1.2',
      title: 'Que digan lo mismo',
      type: 'repair',
      effects: ['step:act1/incident', 'orders:ana-cart'],
      trigger: [
        nico(
          'Entonces el cobro está bien y el que miente es el carrito. Hacé que digan lo mismo. Dónde ponés la regla lo decidís vos.',
        ),
      ],
      goal: 'Que el carrito diga el mismo total y el mismo descuento que se cobra.',
      complete: stepPasses('act1/incident'),
      reactions: afterSave([
        {
          id: 'cap-gone',
          applies: answersWrong('charge-keeps-the-cap', ({ got }) => list(got)[0] === 10000),
          say: caro(
            'Me escriben de Ventas: el cupón volvió a descontar $ 10.000. El tope tiene que seguir.',
          ),
        },
        {
          id: 'wrong-number',
          // The first cart it finds wrong is the one with two mugs: Ana's is right.
          applies: answersWrong('cart-equals-charge', ({ expected }) => expected === 8000),
          say: nico(
            'Probé con dos tazas de $ 5.000 y el carrito da cualquier cosa. ¿Cuál es el número que tiene tope?',
          ),
        },
        {
          id: 'label-lies',
          applies: all(
            onlyFails('cart-adds-up'),
            answersWrong('cart-adds-up', ({ got }) => list(got)[0] === 10000),
          ),
          say: caro(
            'El total ya está bien, pero en la pantalla sigue diciendo descuento $ 10.000. A Ana la cuenta no le va a cerrar.',
          ),
        },
      ]),
      hints: [
        'La regla completa ya está escrita en un lugar. ¿Hace falta escribirla otra vez, o el carrito se la puede pedir a alguien?',
        "Está en `src/checkout/create-order.ts`, en `couponDiscount`, pero solo la ve ese archivo. Para compartir una función, en `rates.ts` escribís `export function lateFee(days: number) { … }` y en `bill.ts`, `import { lateFee } from './rates'`.",
        'Una posible: pasá `couponDiscount` y el tope a un archivo nuevo, `src/coupons/discount.ts`, con `export`, y usala en `cart-summary.ts` y en `create-order.ts`.',
      ],
      closing: [caro('Ya le contesté a Ana. Ahora el carrito y el cobro dicen $ 45.000.')],
      mapReveal: ['names', 'rule'],
    },
    {
      id: 'M1.3',
      title: 'Los productos en oferta',
      type: 'intervene',
      effects: ['step:act1/request', 'orders:sale-cart,ana-cart'],
      trigger: [
        caro(
          'Ventas cambió el cupón: ya no descuenta sobre los productos que están en oferta. Para los demás sigue igual, con su tope.',
        ),
        nico('En el código, un producto en oferta viene con `onSale: true`.'),
      ],
      goal: 'Que el cupón descuente solo sobre los productos que no están en oferta, en todos los lugares donde se ve un precio.',
      complete: stepPasses('act1/request'),
      reactions: afterSave([
        {
          id: 'coupon-off',
          applies: answersWrong(
            'cart-skips-sale-items',
            ({ expected, got }) => list(expected)[0] === 4000 && list(got)[0] === 0,
          ),
          say: caro(
            'Una clienta lleva dos tazas sin oferta y una manta en oferta. El cupón no le descontó nada, ni en las tazas.',
          ),
        },
        {
          id: 'old-changed',
          applies: answersWrong('old-carts-are-unchanged'),
          say: caro('Un carrito sin ninguna oferta tendría que salir lo mismo que ayer, y cambió.'),
        },
        {
          id: 'charge-missed',
          applies: all(
            answersWrong('charge-skips-sale-items', asBeforeTheRequest),
            checkPasses('cart-skips-sale-items'),
          ),
          say: caro(
            'El carrito ya no descuenta sobre la manta, pero la tarjeta la cobramos como antes. ¿Otra vez distinto?',
          ),
        },
        {
          id: 'cart-missed',
          applies: all(
            answersWrong('cart-skips-sale-items', asBeforeTheRequest),
            checkPasses('charge-skips-sale-items'),
          ),
          say: caro('Cobramos bien, pero el carrito sigue mostrando el descuento de antes.'),
        },
        {
          id: 'email-missed',
          applies: onlyFails('email-agrees'),
          say: caro(
            'A una clienta le llegó el mail del carrito que dejó a medias. Ahí dice un precio, y cuando entra ve otro.',
          ),
        },
      ]),
      hints: [
        '¿En cuántos lugares del proyecto está escrita hoy la cuenta del cupón?',
        'Buscá `percent` en todo el proyecto. La cuenta tiene que sumar solo algunas líneas, y para eso sirve `filter`: `const adults = people.filter((person) => person.age >= 18)` se queda con los que cumplen. Después hacés la cuenta con `adults`.',
        'En la función del descuento, antes de la cuenta: `const eligible = cart.lines.filter((line) => !line.onSale)`, y usá `linesTotal(eligible)`. Si quedó una copia en `src/emails/abandoned-cart.ts`, cambiala por una llamada a la misma función: así la próxima vez es un solo lugar.',
      ],
      closing: ({ world }) => {
        const copies = rulePlaces(world.files).length;
        if (copies > 1) {
          return [
            nico(
              `Anda. La regla sigue escrita en ${copies} archivos: el próximo cambio de Ventas hay que hacerlo ${copies} veces.`,
            ),
          ];
        }
        return [
          touchedFiles(world).length === 1
            ? nico(
                'Un archivo. Con las tres copias del principio eran tres, y de la del mail no me acordaba ni yo.',
              )
            : nico(
                'Quedó en un solo lugar. Esta vez hubo que ir a buscar las copias. La próxima, no.',
              ),
        ];
      },
      manual: ['srp'],
      mapReveal: ['owners:Ventas'],
    },
  ],
  challenge: {
    id: 'M1.challenge',
    title: 'La factura de noviembre',
    type: 'challenge',
    effects: ['step:act1/challenge', 'orders:november-order,ana-cart'],
    trigger: [
      vera(
        'Hola, soy Vera, de Administración. Un cliente pide la factura de una compra de noviembre y no entiende el total, porque falta el descuento.',
      ),
      vera(
        '¿Podés agregar una línea «Descuento» con el monto, antes del total? Para todas las facturas.',
      ),
    ],
    goal: 'Que cada factura diga, en una línea «Descuento», cuánto se le descontó a esa compra.',
    complete: stepPasses('act1/challenge'),
    reactions: afterSave([
      {
        id: 'total-changed',
        applies: answersWrong(
          'invoice-total-is-unchanged',
          ({ expected, got }) => list(expected)[0] === 40000 && list(got)[0] !== 40000,
        ),
        say: vera(
          'Me cambió el total de una factura de noviembre. Eso ya se cobró: tiene que seguir diciendo $ 40.000.',
        ),
      },
      {
        id: 'not-that-day',
        applies: answersWrong('invoice-says-what-was-charged', saysAnotherDiscount),
        say: ({ world }) => {
          const said = answerOf(world, 'invoice-says-what-was-charged')?.got;
          return vera(
            `La de noviembre dice un descuento de ${pesos(Number(said))}, y a ese cliente le descontamos $ 10.000. La factura no suma.`,
          );
        },
      },
      {
        id: 'no-line',
        applies: ({ world }) =>
          touchedFiles(world).includes(INVOICE) &&
          rowOf(world, 'november-order', 'invoice')?.facts['discount'] === undefined &&
          answersWrong('invoice-says-what-was-charged')({ world }),
        say: vera('No encuentro la línea «Descuento» en la factura.'),
      },
      {
        id: 'price-moved',
        applies: answersWrong('prices-are-unchanged'),
        say: caro('Cambió un precio en la tienda. ¿No estabas con las facturas?'),
      },
    ]),
    hints: [
      'Vera pregunta cuánto se descontó ese día. ¿Quién lo sabe: la regla de hoy o el pedido?',
      'Es en `src/invoices/invoice.ts`, entre los productos y el total. Fijate en `src/orders/types.ts` qué guarda un `Order`. Un monto ya guardado se escribe así: `` `Propina: ${formatPesos(ticket.tip)}` ``.',
      'El pedido guarda lo que se descontó: `` `Descuento: -${formatPesos(order.discount)}` ``. La regla cambió dos veces desde noviembre, así que volver a calcularla da otro número. Nuestra versión además saltea la línea cuando no hubo descuento.',
    ],
    closing: ({ world }) => [
      vera('Ahora sí cierra. Se la mando al cliente. Gracias.'),
      ...(rulePlaces(world.before).length > 1 && rulePlaces(world.files).length === 1
        ? [
            nico(
              'Vi que juntaste la regla del cupón en un solo archivo. El próximo cambio de Ventas es uno.',
            ),
          ]
        : []),
    ],
    manual: ['same-code-different-owner'],
    mapReveal: ['owners'],
  },
  closing: [
    nico(
      'El cupón lo cambia Ventas cuando quiere. La factura cuenta algo que ya pasó. El día de la compra dan lo mismo, y por eso es fácil mezclarlos.',
    ),
    nico('Por hoy está. El lunes seguimos.'),
  ],
  estimatedMinutes: 20,
};

export const act1Desks: Readonly<Record<string, MissionDesk>> = {
  'M1.1': {
    places: [
      { hint: 2, file: CART, find: 'percent' },
      { hint: 2, file: CHECKOUT, find: 'percent' },
      { hint: 3, file: CHECKOUT, find: 'Math.min' },
    ],
  },
  'M1.2': {
    checks: ['cart-equals-charge', 'charge-keeps-the-cap', 'cart-adds-up'],
    places: [
      { hint: 2, file: CHECKOUT, find: 'function couponDiscount' },
      { hint: 3, file: CART },
    ],
    solution: { id: 'act1/incident/shared-rule' },
  },
  'M1.3': {
    // `email-agrees` appears with the first save, and not before: it is the trap.
    checks: [
      'cart-equals-charge',
      'old-carts-are-unchanged',
      'cart-skips-sale-items',
      'charge-skips-sale-items',
    ],
    places: [{ hint: 3, file: 'src/emails/abandoned-cart.ts', find: 'percent' }],
    solution: { id: 'act1/request/on-shared-rule-everywhere' },
    cost: (touched) =>
      touched === 1
        ? 'Tocaste 1 archivo. Con las tres copias eran 3.'
        : `Tocaste ${files(touched)}.`,
  },
  'M1.challenge': {
    checks: ['invoice-says-what-was-charged', 'invoice-total-is-unchanged', 'prices-are-unchanged'],
    places: [
      { hint: 2, file: INVOICE, find: 'Total' },
      { hint: 2, file: 'src/orders/types.ts', find: 'interface Order' },
    ],
    solution: { id: 'act1/challenge/only-when-there-is-one' },
  },
};
