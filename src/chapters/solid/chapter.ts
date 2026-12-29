/**
 * The course, from chapters/solid/script.md, its source of truth: the Prologue and Act 1. The rest of the acts go on from here (`content.ts` says what each mission can bring).
 */
import { answered, happened, type Act, type ChatMessage } from '../../engine';
import { ACT_CARDS } from './actCards';
import { opened, stepPasses, type SolidCondition } from './conditions';
import type { SolidChapter, SolidContent } from './content';
import type { AppId, LumenProjectEvent } from './events';
import { rulePlaces } from './map';
import { solidPlayground } from './playground';
import { WIKI_WELCOME_URL } from './wiki';
import { createWorld, touchedFiles, type SolidWorld } from './world';

type SolidAct = Act<SolidWorld, LumenProjectEvent>;

const nico = (text: string): ChatMessage => ({ from: 'nico', text });
const caro = (text: string): ChatMessage => ({ from: 'caro', text });
const vera = (text: string): ChatMessage => ({ from: 'vera', text });

/**
 * The desktop's clock shows UTC, and this course lives in the customers' time (script, "Settled
 * points"): their time is written as if it were UTC. The code's own clock is the checks'.
 */
export const at = (day: string, time: string) => `${day}T${time}:00Z`;

const THURSDAY = at('2027-01-14', '09:05');

const CART = 'src/cart/cart-summary.ts';
const CHECKOUT = 'src/checkout/create-order.ts';

const appOpened = (app: AppId): SolidCondition =>
  happened((event) => event.type === 'app.opened' && event.app === app);

const prologue: SolidAct = {
  id: 'prologue',
  title: 'Prólogo',
  initialState: () => createWorld('act1', { now: THURSDAY }),
  transition: [],
  manual: ['what-is-solid', 'reading-this-code', 'how-code-is-checked', 'compiler-errors'],
  mapStart: ['names:orders-api'],
  flowsIntoNext: true,
  missions: [
    {
      id: 'P.1',
      title: 'Tu primer pedido',
      type: 'tour',
      effects: ['orders:ana-cart'],
      trigger: [
        nico(
          '¡Hola! Soy Nico, del equipo API. ¡Qué bueno que llegaste! Con vos ya somos dos para los pedidos.',
        ),
        nico('Abrí Pedidos y mirá el carrito de Ana Ríos. Hay algo que no cierra.'),
      ],
      goal: 'Mirá el carrito de Ana en Pedidos y después abrí el Proyecto. Lo demás, cuando quieras.',
      steps: [
        {
          id: 'order',
          label: 'Abrí Pedidos y compará lo que dice el carrito con el cobro',
          done: appOpened('pedidos'),
        },
        {
          id: 'project',
          label: 'Abrí el Proyecto: ese pedido sale de ese código',
          done: appOpened('proyecto'),
        },
        {
          id: 'wiki',
          optional: true,
          label: 'Leé la bienvenida del equipo en la Wiki',
          done: happened((e) => e.type === 'wiki.opened' && e.url === WIKI_WELCOME_URL),
        },
        {
          id: 'manual',
          optional: true,
          label: 'En el Manual, «¿Qué es SOLID?»',
          done: happened((e) => e.type === 'guide.tab' && e.tab === 'manual'),
        },
      ],
      hints: [
        'Lo que falta está en la lista de arriba. Si hacés clic en un paso, se ilumina la ventana que tenés que abrir.',
        'Pedidos y Proyecto están abajo, en el panel. En Pedidos, compará «El carrito dice» con «Se cobró».',
        'El carrito de Ana dice $ 40.000 y se cobraron $ 45.000. Los dos números salen del código que ves en el Proyecto. Con abrir las dos ventanas ya arrancás.',
      ],
      closing: [],
    },
  ],
  closing: [],
  estimatedMinutes: 3,
};

const act1: SolidAct = {
  id: 'act1',
  ...ACT_CARDS.act1,
  initialState: () => createWorld('act1', { now: THURSDAY }),
  transition: [],
  mapStart: ['names:orders-api'],
  reactions: [
    {
      id: 'endless-loop',
      once: 'mission',
      when: (event) => event.type === 'project.saved' && event.status !== 'done',
      say: [nico('Tu código no terminaba nunca y lo corté. ¿Hay algún bucle que no sale?')],
    },
  ],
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
          disabledText: 'Vas a poder responder cuando hayas abierto el archivo que hace el cobro.',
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
        {
          id: 'edited-early',
          when: (event, ctx) =>
            event.type === 'project.saved' &&
            event.touched.length > 0 &&
            !answered<SolidWorld, LumenProjectEvent>('m11-rule')(ctx),
          say: [nico('Pará, que todavía no sabemos cuál de los dos está bien.')],
        },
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
    // Pending, from here to the challenge: the reactions of each mission and of every act (script,
    // section 1), where only the first one that matches speaks.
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
      mapReveal: ['owners'],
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
    hints: [
      'Vera pregunta cuánto se descontó ese día. ¿Quién lo sabe: la regla de hoy o el pedido?',
      'Es en `src/invoices/invoice.ts`, entre los productos y el total. Fijate en `src/orders/types.ts` qué guarda un `Order`. Un monto ya guardado se escribe así: `` `Propina: ${formatPesos(ticket.tip)}` ``.',
      'El pedido guarda lo que se descontó: `` `Descuento: -${formatPesos(order.discount)}` ``. La regla cambió dos veces desde noviembre, así que volver a calcularla da otro número. Nuestra versión además saltea la línea cuando no hubo descuento.',
    ],
    closing: [vera('Ahora sí cierra. Se la mando al cliente. Gracias.')],
    manual: ['same-code-different-owner'],
  },
  closing: [
    nico(
      'El cupón lo cambia Ventas cuando quiere. La factura cuenta algo que ya pasó. El día de la compra dan lo mismo, y por eso es fácil mezclarlos.',
    ),
    nico('Por hoy está. El lunes seguimos.'),
  ],
  estimatedMinutes: 20,
};

export const solidChapter: SolidChapter = {
  slug: 'solid',
  title: 'SOLID',
  clock: (world) => world.now,
  acts: [prologue, act1],
  playground: solidPlayground,
};

export const solidContent: SolidContent = {
  chapter: solidChapter,
  desks: {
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
      solution: { id: 'act1/request/on-shared-rule-everywhere' },
      comparison: 'Con las tres copias: 3 archivos, 5 lugares.',
    },
    'M1.challenge': {
      checks: [
        'invoice-says-what-was-charged',
        'invoice-total-is-unchanged',
        'prices-are-unchanged',
      ],
      places: [
        { hint: 2, file: 'src/invoices/invoice.ts', find: 'Total' },
        { hint: 2, file: 'src/orders/types.ts', find: 'interface Order' },
      ],
      solution: { id: 'act1/challenge/only-when-there-is-one' },
    },
  },
  // It opens on a real order, with the problem in view.
  layouts: { prologue: ['pedidos'] },
  end: 'Hasta acá llega lo que está armado de este curso.',
  stepApps: { order: 'pedidos', project: 'proyecto', wiki: 'navegador', manual: 'primer-dia' },
};
