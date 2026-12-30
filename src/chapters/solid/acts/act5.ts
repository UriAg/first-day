/** Act 5, "Un caso especial más" (script, section 7). */
import { all, any, happened } from '../../../engine';
import { ACT_CARDS } from '../actCards';
import {
  answerOf,
  answersWrong,
  checkPasses,
  costNow,
  onlyFails,
  reasonOf,
  rowOf,
  stepPasses,
  type SolidCondition,
} from '../conditions';
import type { MissionDesk, SolidAct } from '../content';
import { afterSave } from '../reactions';
import {
  documentOptions,
  invoiceCutsTheLastLine,
  invoiceIsShared,
  slipIsShared,
  wholesalePlaces,
  wholesaleWent,
} from '../readings';
import { files, manualBefore, pesos, withoutPeriod } from '../texts';
import { createWorld, touchedFiles, type SolidWorld } from '../world';
import { at, caro, lucia, nico, prediction, vera } from './people';

const SLIP = 'src/warehouse/packing-slip.ts';
const SHARED = 'src/documents/render-document.ts';
const INVOICE = 'src/invoices/invoice.ts';
const TYPES = 'src/orders/types.ts';
const COUPON = 'src/coupons/discount.ts';

const invoiceOf = (world: SolidWorld, order: string) => rowOf(world, order, 'invoice')?.lines ?? [];
const factOf = (world: SolidWorld, row: 'cart' | 'charge' | 'reminder', fact: string) =>
  rowOf(world, 'wholesale', row)?.facts[fact];

/** The invoice of the gift has no price for its products. */
const giftInvoiceHasNoPrice: SolidCondition = ({ world }) =>
  !invoiceOf(world, 'gift').some((line) => /Lámpara.*\$ 50\.000/.test(line));

/** The packing slip of the gift, where it still has a price: `2 x Lámpara: $ 50.000`. */
const priceInTheGift = (world: SolidWorld) =>
  /^it says "(.*)"$/s.exec(reasonOf(world, 'gift-hides-the-price') ?? '')?.[1];

/** The last line of the invoice that ended in the email. */
function invoiceLineInTheEmail(world: SolidWorld): string | undefined {
  const { expected, got } = answerOf(world, 'email-is-unchanged') ?? {};
  if (!Array.isArray(expected) || !Array.isArray(got)) return undefined;
  return got.find(
    (line): line is string =>
      typeof line === 'string' &&
      !expected.includes(line) &&
      /tu empresa|esta factura|cambios/i.test(line),
  );
}

/** The invoices that already end in their own line. */
const THANKS = 'Gracias por comprar en Lumen';
/** What Vera asked for, by order. */
const FOOTERS: Readonly<Record<string, string>> = {
  'company-paid': 'Se suma a la cuenta de tu empresa',
  pickup: 'Traé esta factura para retirar en el local',
  gift: 'Cambios: 30 días con el ticket de regalo',
};
const lastLine = (world: SolidWorld, order: string): string =>
  withoutPeriod(invoiceOf(world, order).at(-1) ?? '');

const casesDone = (world: SolidWorld): number =>
  Object.entries(FOOTERS).filter(([order, text]) => lastLine(world, order) === text).length;

/** A new last line, and not the one that Vera wrote. */
const otherWords = (world: SolidWorld): string | undefined =>
  Object.entries(FOOTERS).flatMap(([order, text]) => {
    const line = lastLine(world, order);
    const isNew = line !== '' && line !== THANKS && !Object.values(FOOTERS).includes(line);
    return isNew && line !== text ? [line] : [];
  })[0];

const footerIsRight = all(
  checkPasses('footer-of-each-case'),
  checkPasses('footer-replaces-the-thanks'),
  checkPasses('rest-of-the-invoice'),
);

const cartIsNotTheCharge: SolidCondition = ({ world }) =>
  factOf(world, 'cart', 'total') !== factOf(world, 'charge', 'total');
/** The email of the cart gives the price of the products, without the shipping. */
const reminderIsNotTheCart: SolidCondition = ({ world }) =>
  factOf(world, 'reminder', 'price') !==
  Number(factOf(world, 'cart', 'subtotal')) - Number(factOf(world, 'cart', 'discount'));

const LINES = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'];

export const act5: SolidAct = {
  id: 'act5',
  ...ACT_CARDS.act5,
  intro: 'El viernes',
  premise:
    'Viernes, fin de mes. En la semana de ofertas Nico juntó tres documentos en una sola función, y salió un regalo con el precio adentro.',
  recap: [
    nico(
      '¡Hola! Soy Nico, del equipo API de Lumen, una tienda online. Cobramos con tarjeta y con QR, y los dos proveedores comparten un tipo.',
    ),
    nico(
      'Un pago es `paid`, `rejected` o `pending`: todavía puede entrar. Caro es de Soporte; Vera, de Administración; Lucía, de Plataforma, cuida las cuentas de pago.',
    ),
  ],
  initialState: () => createWorld('act5', { now: at('2027-01-29', '10:00') }),
  transition: [],
  manual: manualBefore(5),
  mapStart: ['names', 'rule', 'owners', 'outside'],
  missions: [
    {
      id: 'M5.1',
      title: 'El precio en el paquete',
      type: 'repair',
      effects: ['step:act5/gift', 'orders:gift,normal'],
      trigger: [
        caro(
          'Una clienta mandó un regalo, y adentro iba el papel con el precio: $ 50.000. En el depósito ese precio no lo usa nadie.',
        ),
        nico(
          'El mail, la factura y ese papel salen de una sola función, `renderDocument`. La armé en la semana de ofertas y tiene cinco opciones.',
        ),
      ],
      goal: 'Que el papel del paquete de un regalo no muestre precios. El mail y la factura quedan igual.',
      complete: stepPasses('act5/gift'),
      reactions: afterSave([
        {
          id: 'invoice-lost',
          applies: all(answersWrong('invoice-is-unchanged'), giftInvoiceHasNoPrice),
          say: vera(
            'La factura de un regalo salió distinta. La factura la recibe el que paga: tiene que decir los precios.',
          ),
        },
        {
          id: 'email-changed',
          applies: answersWrong('email-is-unchanged'),
          say: caro(
            'Cambió el mail de confirmación. El que compró el regalo sí quiere ver cuánto pagó.',
          ),
        },
        {
          id: 'what-to-pack',
          applies: ({ world }) =>
            /^"(?!1042").*" is missing$/s.test(reasonOf(world, 'slip-says-what-to-pack') ?? ''),
          say: caro(
            'Del depósito preguntan qué va en el paquete, para quién y a dónde. En el papel falta algo de eso.',
          ),
        },
        {
          id: 'still-priced',
          applies: all(
            onlyFails('gift-hides-the-price'),
            ({ world }) => touchedFiles(world).length > 0,
          ),
          say: ({ world }) => caro(`El papel del regalo todavía dice «${priceInTheGift(world)}».`),
        },
      ]),
      hints: [
        'El papel del paquete, ¿cuánto usa de esa función? Podés sumarle una opción más, o puede escribir sus líneas él.',
        'El papel está en `src/warehouse/packing-slip.ts` y la función en `src/documents/render-document.ts`. Una lista de textos propia se arma así: ``return [`Mesa ${table.id}`, ...table.dishes.map((dish) => dish.name)];``. Una opción se suma en `DocumentOptions` y se pregunta donde se escribe el precio. Un regalo tiene `order.gift` en `true`.',
        'Una posible: que `packingSlipLines` devuelva sus propias líneas (encabezado, cliente, productos sin precio, entrega con la dirección y el gracias) y deje de llamar a `renderDocument`. Son ocho líneas que se leen de corrido, y el mail y la factura no se tocan: si cambiaste `renderDocument`, dejala como estaba. Una sexta opción también sirve.',
      ],
      closing: ({ world }) => [
        slipIsShared(world.files)
          ? nico(
              touchedFiles(world).includes(SHARED)
                ? 'Quedó, con una cosa más adentro de esa función. Vamos a ver cómo le va con lo próximo.'
                : 'Quedó. El papel sigue saliendo de la función de los tres.',
            )
          : nico(
              'Ese papel ya no depende de las cinco opciones. Repetiste un par de líneas, y no me molesta.',
            ),
      ],
      manual: ['options-that-pile-up'],
    },
    {
      id: 'M5.2',
      title: 'El pie de la factura',
      type: 'intervene',
      effects: ['step:act5/footer', 'orders:company-paid,pickup,gift,normal'],
      trigger: [
        vera(
          'En la factura, el «Gracias por comprar en Lumen» final cambia en tres casos. Empresas: «Se suma a la cuenta de tu empresa.»',
        ),
        vera(
          'Retiro en el local: «Traé esta factura para retirar en el local.» Regalos: «Cambios: 30 días con el ticket de regalo.» En las demás, igual.',
        ),
        vera(
          'Si una compra entra en dos casos, vale el primero, en ese orden: empresa, retiro, regalo.',
        ),
      ],
      goal: 'Que la última línea de la factura cambie para empresas, retiros en el local y regalos. El mail y el papel quedan igual.',
      complete: stepPasses('act5/footer'),
      reactions: afterSave([
        {
          id: 'email-too',
          applies: ({ world }) => invoiceLineInTheEmail(world) !== undefined,
          say: ({ world }) =>
            caro(
              `A una clienta el mail le dice «${withoutPeriod(invoiceLineInTheEmail(world) ?? '')}». Eso, ¿no era para la factura?`,
            ),
        },
        {
          id: 'thanks-too',
          applies: all(
            answersWrong('footer-replaces-the-thanks'),
            checkPasses('footer-of-each-case'),
          ),
          say: vera(
            'Quedaron las dos líneas, la nueva y el gracias. La nueva va en lugar del gracias.',
          ),
        },
        {
          id: 'other-lines',
          applies: answersWrong('rest-of-the-invoice'),
          say: vera('Cambió algo más en la factura. Solo tenía que cambiar la última línea.'),
        },
        {
          id: 'other-words',
          applies: all(
            answersWrong('footer-of-each-case'),
            ({ world }) => otherWords(world) !== undefined,
          ),
          say: ({ world }) =>
            vera(
              `Una factura termina con «${otherWords(world)}». Tiene que ir con las palabras que te pasé.`,
            ),
        },
        {
          id: 'missing-case',
          applies: all(answersWrong('footer-of-each-case'), ({ world }) => casesDone(world) > 0),
          say: vera('Falta alguno de los tres casos: empresa, retiro o regalo.'),
        },
        {
          id: 'two-at-once',
          applies: all(answersWrong('footer-when-two-meet'), checkPasses('footer-of-each-case')),
          say: vera(
            'Una empresa que retira en el local tiene que decir lo de la empresa. Vale el primero de la lista.',
          ),
        },
        {
          id: 'slip-too',
          applies: answersWrong('slip-has-no-invoice-line'),
          say: ({ world }) =>
            caro(
              `Del depósito me mandan un papel que dice «${withoutPeriod(/^it says "(.*)"$/s.exec(reasonOf(world, 'slip-has-no-invoice-line') ?? '')?.[1] ?? '')}». Eso, ¿no era para la factura?`,
            ),
        },
        {
          id: 'slip-moved',
          applies: all(
            footerIsRight,
            any(answersWrong('gift-hides-the-price'), answersWrong('slip-says-what-to-pack')),
          ),
          say: caro('La factura salió bien, y se rompió el papel del paquete.'),
        },
      ]),
      hints: [
        'Hoy esa última línea la escribe `renderDocument` para todos. ¿Quién tendría que saber de empresas, retiros y regalos?',
        "Mirá `src/invoices/invoice.ts` y el final de `render-document.ts`. Elegir una línea según el caso puede ir en una función aparte: `function sign(shop: Shop): string { if (shop.closed) return 'Cerrado'; return 'Abierto'; }`. Los datos están en `src/orders/types.ts`: `customer.kind`, `shipping` y `gift`.",
        "Una posible: `src/invoices/invoice-closing.ts`, con una función que elige la última línea: `if (order.customer.kind === 'company') return 'Se suma a la cuenta de tu empresa.';`, otra igual con `order.shipping === 'storePickup'`, otra con `order.gift`, y al final `return 'Gracias por comprar en Lumen.';`. La factura escribe sus propias líneas, sin `renderDocument`, y termina con esa.",
      ],
      closing: ({ world }) => {
        if (invoiceCutsTheLastLine(world.files))
          return [
            nico(
              'Anda. Ahora la factura pisa la última línea, sea cual sea. Si alguien suma otra abajo, se pierde esa.',
            ),
          ];
        if (invoiceIsShared(world.files)) {
          const options = documentOptions(world.files);
          return [
            options > 5
              ? nico(
                  `Anda. \`renderDocument\` ya va por ${LINES[options] ?? options} opciones, y el que la abra tiene que saber para qué documento es cada una.`,
                )
              : nico(
                  'Anda. La última línea la sigue escribiendo la función de los tres documentos.',
                ),
          ];
        }
        return touchedFiles(world).every((path) => path.startsWith('src/invoices/'))
          ? [nico('Quedó todo en facturas. Al mail ni lo rozaste.')]
          : [];
      },
      manual: ['undo-abstraction'],
    },
    {
      id: 'M5.3',
      title: 'La PR de Lucía',
      type: 'answer',
      effects: ['step:none', 'orders:normal'],
      trigger: ({ world }) => {
        const apart = !slipIsShared(world.files) || !invoiceIsShared(world.files);
        return [
          lucia(
            '¡Hola! Soy Lucía, de Plataforma. Estoy cerrando el mes y en el checkout no se ve de qué cuenta sale cada cobro.',
          ),
          lucia(
            `Te dejé una pull request que saca el tipo común de pagos: cada lugar que cobra dice su cuenta y lee la respuesta. Es más directo${apart ? ', como lo que hiciste con los documentos' : ''}.`,
          ),
        ];
      },
      goal: 'En el Proyecto, abrí la pestaña «Pull request de Lucía», leela y decidí si se mergea. Después mirá qué pasa con las tarjetas en revisión.',
      questions: [
        {
          id: 'm53-predict',
          ask: [
            nico(
              'Antes de decidir: cuando una tarjeta quede en revisión, ¿qué versión te avisa si falta un cambio?',
            ),
          ],
          gate: happened((event) => event.type === 'story.prOpened', 'mission'),
          askWhenOpen: true,
          options: [
            prediction('with', 'La que tiene la PR', 'Anotado. Decidí y lo vemos.'),
            prediction('without', 'La que no la tiene', 'Anotado. Decidí y lo vemos.'),
            prediction('none', 'Ninguna de las dos', 'Anotado. Decidí y lo vemos.'),
          ],
        },
      ],
      complete: happened((event) => event.type === 'pr.compared', 'mission'),
      reactions: [
        {
          id: 'review-cards',
          when: (event) => event.type === 'story.prOpened',
          effects: ['orders:card-in-review,normal'],
          say: [
            vera(
              'Otra cosa. El banco ahora deja algunas tarjetas en revisión. Ese pedido también tiene que esperar.',
            ),
          ],
        },
        ...afterSave(),
      ],
      hints: [
        'En los documentos, cada uno usaba cosas distintas de la función. Acá, ¿los dos lugares que cobran necesitan cosas distintas?',
        'En los cambios de la PR, compará `src/checkout/pay-order.ts` con `src/checkout/retry-payment.ts` después de la PR. Y mirá la lista de archivos borrados.',
        'Conviene cerrarla. Lo que quiere Lucía, ver la cuenta, ya está en cada proveedor. La palabra nueva compila aunque te la olvides, con la PR y sin ella: nadie avisa. La diferencia es de cuántos lugares te tenés que acordar: con la PR son dos, y sin ella, uno. Además se borran los tests que comparaban a los dos proveedores.',
      ],
      closing: ({ world }) => [
        world.pullRequests['act5/pr'] === 'merged'
          ? lucia(
              'Uh, el reintento le dice «rechazada» a alguien que está en revisión, y esa persona vuelve a pagar. La saco. La cuenta la miro en `src/payments/`.',
            )
          : lucia(
              'Listo, cerrada. Vi en la comparación lo del reintento. La cuenta la miro en `src/payments/`, que cada proveedor tiene la suya.',
            ),
      ],
      manual: ['abstraction-that-pays'],
    },
  ],
  challenge: {
    id: 'M5.challenge',
    title: 'Mayoristas',
    type: 'challenge',
    effects: ['step:act5/challenge', 'orders:wholesale,wholesale-december,retail'],
    trigger: [
      caro(
        'Los mayoristas pasan a tener 15 % menos en todos los productos, sin tope, y desde hoy lo calcula la tienda. Si tienen un cupón, no se suma.',
      ),
      vera(
        'En sus facturas, que la línea diga «Descuento mayorista». Hasta diciembre era del 10 %, cargado a mano, y esas facturas todavía me las piden.',
      ),
    ],
    goal: 'Que los mayoristas (`customer.wholesale`) vean y paguen 15 % menos, y que sus facturas digan «Descuento mayorista» con lo que se les descontó. Dónde va cada parte lo decidís vos.',
    complete: stepPasses('act5/challenge'),
    reactions: afterSave([
      {
        id: 'capped',
        applies: all(
          answersWrong('wholesale-total'),
          ({ world }) => factOf(world, 'charge', 'discount') === 5000,
        ),
        say: caro(
          'A un mayorista con $ 50.000 en lámparas le descontó $ 5.000. Tendrían que ser $ 7.500: ellos no tienen tope.',
        ),
      },
      {
        id: 'not-everywhere',
        applies: all(
          answersWrong('wholesale-total'),
          (ctx) => cartIsNotTheCharge(ctx) || reminderIsNotTheCart(ctx),
        ),
        say: (ctx) =>
          cartIsNotTheCharge(ctx)
            ? caro(
                'A un mayorista el carrito le dice un precio, y le cobramos otro. Esto ya lo viví.',
              )
            : caro(
                'A un mayorista el carrito le dice un precio, y el mail del carrito que dejó a medias, otro. Esto ya lo viví.',
              ),
      },
      {
        id: 'panel-left-out',
        applies: all(answersWrong('sales-panel-agrees'), checkPasses('wholesale-total')),
        say: ({ world }) =>
          caro(
            `En Ventas abrieron el panel con un mayorista y dice ${pesos(Number(answerOf(world, 'sales-panel-agrees')?.got))}. En la tienda paga $ 42.500, sin el envío.`,
          ),
      },
      {
        id: 'both-discounts',
        applies: all(answersWrong('wholesale-has-no-coupon'), checkPasses('wholesale-total')),
        say: caro('Un mayorista puso BIENVENIDA10 y el precio cambió. El cupón no se suma.'),
      },
      {
        id: 'everybody',
        applies: answersWrong('others-pay-the-same'),
        say: caro('Una clienta común pagó distinto. El 15 % es solo para mayoristas.'),
      },
      {
        id: 'not-that-day',
        applies: answersWrong(
          'wholesale-invoice-says-what-was-charged',
          ({ got }) => typeof got === 'number',
        ),
        say: ({ world }) =>
          vera(
            `Una factura de diciembre dice ${pesos(Number(answerOf(world, 'wholesale-invoice-says-what-was-charged')?.got))} de descuento, y a ese cliente le descontamos $ 5.000.`,
          ),
      },
      {
        id: 'not-named',
        applies: all(
          answersWrong('wholesale-invoice'),
          checkPasses('wholesale-total'),
          ({ world }) => invoiceOf(world, 'wholesale').includes('Descuento: -$ 7.500'),
        ),
        say: vera(
          'El monto está bien. La línea dice «Descuento» a secas, y necesito distinguirlos.',
        ),
      },
      {
        id: 'all-wholesale',
        applies: answersWrong('other-invoices-do-not'),
        say: vera('Ahora todas las facturas dicen «Descuento mayorista», hasta las de cupón.'),
      },
    ]),
    hints: [
      'Hay dos cosas distintas: cuánto se descuenta hoy, que lo decide Ventas, y qué dice la factura de algo ya cobrado. ¿Quién sabe cada una?',
      "El carrito, el cobro, el mail y el panel de Ventas le preguntan a `couponDiscount`, en `src/coupons/discount.ts`. Una regla nueva puede tener su archivo y usarse antes que la otra: `if (guest.member) return memberPrice(room);`. En la factura, el nombre de la línea se elige así: `const title = guest.member ? 'Socio' : 'Visita';`.",
      'Una posible: `src/customers/wholesale-discount.ts` con el 15 %, y al empezar `couponDiscount`, `if (cart.customer.wholesale) return wholesaleDiscount(cart);`. En la factura cambiás solo el nombre de la línea: el monto sigue siendo `order.discount`, que guarda lo de ese día. Lo discutible es que `couponDiscount` ahora responde por algo que no es un cupón. Una función arriba de las dos lo evita, y toca siete archivos.',
    ],
    closing: ({ world }) => {
      const cost = costNow(world);
      const copies = wholesalePlaces(world.files).length;
      if (copies > 1)
        return [
          nico(
            `Anda. El 15 % quedó escrito en ${files(copies)}: cuando Ventas lo cambie, hay que acordarse de los ${copies}.`,
          ),
        ];
      switch (wholesaleWent(world.files)) {
        case 'above':
          return [
            nico(
              `Tocaste ${files(cost.files)} y cada función volvió a llamarse como lo que hace. Es una buena razón.`,
            ),
          ];
        case 'apart':
          return [nico('El 15 vive en su archivo y la factura no hace cuentas. Bien.')];
        case 'inside':
          return [
            nico(
              `Anda, y son ${LINES[cost.added] ?? cost.added} líneas. Eso sí: \`couponDiscount\` ahora descuenta sin cupón. El que la lea en marzo va a dudar.`,
            ),
          ];
        case null:
          return [];
      }
    },
    manual: ['after-solid'],
  },
  closing: [
    nico(
      'Con esto cerramos el mes. Los mayoristas ya pagan su precio, y las facturas viejas dicen lo que se cobró.',
    ),
    caro('Probé carrito, cobro, mail y panel, y los cuatro dicen lo mismo. Gracias.'),
  ],
  estimatedMinutes: 24,
};

export const act5Desks: Readonly<Record<string, MissionDesk>> = {
  'M5.1': {
    checks: [
      'gift-hides-the-price',
      'slip-says-what-to-pack',
      'email-is-unchanged',
      'invoice-is-unchanged',
    ],
    places: [
      { hint: 2, file: SLIP, find: 'function packingSlipLines' },
      { hint: 2, file: SHARED, find: 'const price' },
    ],
    solution: { id: 'act5/gift/slip-taken-out' },
  },
  'M5.2': {
    checks: [
      'footer-of-each-case',
      'footer-when-two-meet',
      'slip-has-no-invoice-line',
      'footer-replaces-the-thanks',
      'rest-of-the-invoice',
      'gift-hides-the-price',
      'slip-says-what-to-pack',
      'email-is-unchanged',
    ],
    places: [
      { hint: 2, file: INVOICE, find: 'function invoiceLines' },
      { hint: 2, file: SHARED, find: 'Gracias por comprar' },
      { hint: 2, file: TYPES, find: 'interface Order' },
    ],
    solution: { id: 'act5/footer/invoice-taken-out' },
  },
  'M5.3': {
    pullRequest: {
      id: 'act5/pr',
      number: 21,
      title: 'Ver la cuenta donde se cobra',
      author: 'lucia',
      description: [
        'El proveedor de tarjetas suma la respuesta `in_review`.',
        'Mergear es sumar el cambio; cerrar, descartarlo. Se prueba en dos copias de la versión del equipo. Tu proyecto no se toca.',
      ].join('\n\n'),
      question: 'm53-predict',
      request: 'Una tarjeta en revisión también espera',
      outcome: 'Ninguna te avisa. Sin la PR hay un solo lugar para acordarse; con la PR, dos.',
      conclusion: [
        '|               | Sin la PR             | Con la PR, un lugar olvidado | Con la PR, completa                   |',
        '| ------------- | --------------------- | ---------------------------- | ------------------------------------- |',
        '| Cambios       | 1: `card-provider.ts` | 1: `pay-order.ts`            | 2: `pay-order.ts`, `retry-payment.ts` |',
        '| Compilador    | Sin errores           | Sin errores                  | Sin errores                           |',
        '| Tests         | 9 de 9                | 4 de 4                       | 4 de 4                                |',
        '| Al pagar      | Espera                | Espera                       | Espera                                |',
        '| Al reintentar | Espera                | **Rechazada**                | Espera                                |',
        '',
        'Sin la PR hay un solo lugar para cambiar. Con la PR hay dos, y el olvidado compila y pasa los tests.',
      ].join('\n'),
    },
  },
  'M5.challenge': {
    checks: [
      'wholesale-total',
      'sales-panel-agrees',
      'wholesale-has-no-coupon',
      'others-pay-the-same',
      'wholesale-invoice',
      'wholesale-invoice-says-what-was-charged',
      'other-invoices-do-not',
      'gift-hides-the-price',
      'slip-says-what-to-pack',
      'other-emails-are-unchanged',
    ],
    places: [
      { hint: 2, file: COUPON, find: 'function couponDiscount' },
      { hint: 3, file: INVOICE, find: 'Descuento' },
    ],
    solution: { id: 'act5/challenge/rule-apart' },
  },
};
