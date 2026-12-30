/**
 * Act 1, "Decía 40.000" (SRP), from chapters/solid/script.md (section 3). Its three missions close
 * with a change of the player's in production, and the reviewer looks at the principle.
 */
import { ORDERS } from '../../../../reference/solid/checks/act1-store.ts';
import { all, any, not } from '../../../engine';
import { LUMEN } from '../../../companies/lumen';
import { ACT_CARDS } from '../actCards';
import {
  deployed,
  inMission,
  lastSaveIsRight,
  merged,
  seenRight,
  visited,
  type SolidCondition,
} from '../conditions';
import type { MissionDesk, SolidAct } from '../content';
import type { LumenProjectEvent } from '../events';
import { afterSave } from '../reactions';
import { emailPath, invoicePath, INVOICES_PATH } from '../shop';
import { createWorld, isAlreadyDone, type SolidWorld } from '../world';
import { ANA_CART_PATH } from './pages';
import { caro, inTickets, marina, nico, THURSDAY, vera } from './people';
import { marinaReviews } from './reviewer';

type Mission = SolidAct['missions'][number];
type Reactions = NonNullable<Mission['reactions']>;

const CHECKOUT = 'src/checkout/create-order.ts';
const SUMMARY = 'src/orders/order-summary.ts';
const STORE = LUMEN.sites.store;
const LOCAL = 'http://localhost:3000';
const STUDIO_INVOICE = invoicePath(ORDERS.studio.id);
const NUDGE_MS = 90_000;

// --- What is the same in every mission ---

const wasUp: SolidCondition = ({ world }) => world.hasRunLocal;

/** Each one once in the act, with the page of the ticket. */
const nudges = (path: string): Reactions => [
  {
    id: 'only-prod',
    when: (event, ctx) =>
      event.type === 'page.opened' &&
      event.env === 'production' &&
      event.path === path &&
      lastSaveIsRight(ctx) &&
      !merged(ctx),
    say: [
      marina(
        `En producción sigue lo de antes: tu cambio todavía está en tu máquina. Miralo en local: ${LOCAL}${path}`,
      ),
    ],
  },
  {
    id: 'no-local',
    for: NUDGE_MS,
    holds: (ctx) => inMission('project.saved')(ctx) && !inMission('pr.opened')(ctx) && !wasUp(ctx),
    say: [
      marina(
        '¿Lo viste andando? Levantá la tienda en local y abrí el link del ticket con `localhost:3000` en lugar de `lumen.example`.',
      ),
    ],
  },
  {
    id: 'not-sent',
    for: NUDGE_MS,
    // After the one before, and never with it.
    holds: (ctx) =>
      lastSaveIsRight(ctx) &&
      !inMission('pr.opened')(ctx) &&
      (wasUp(ctx) || ctx.fired.includes('no-local')),
    say: [
      marina(
        'Si ya te cierra en local, commiteá, pusheá y abrí la PR. Está todo en Cambios, en el Editor.',
      ),
    ],
  },
];

/** The way of a change, ticked by what happens. None of them holds the mission. */
const steps = (first: NonNullable<Mission['steps']>): NonNullable<Mission['steps']> =>
  [
    ...first,
    { id: 'pull', label: 'Abrí la PR', done: inMission('pr.opened') },
    { id: 'review', label: 'Marina la aprueba', done: inMission('review.approved') },
    { id: 'merge', label: 'Mergeala', done: merged },
  ].map((step) => ({ ...step, optional: true }));

const isReview = ({ type }: LumenProjectEvent) =>
  type === 'review.changesRequested' || type === 'review.asked' || type === 'review.approved';

// --- The challenge, when the invoice was right before anybody asked ---

const CHALLENGE = 'act1/challenge';
const isRightAlready = ({ world }: { world: SolidWorld }) => isAlreadyDone(world, CHALLENGE);
const opened = (order: { id: number }) => visited(invoicePath(order.id));
const sawNovember: SolidCondition = all(
  ...[ORDERS.november, ORDERS.novemberBar, ORDERS.novemberPlain].map(opened),
);
const sawJanuary: SolidCondition = any(opened(ORDERS.studio), opened(ORDERS.ana));
const choose =
  <T>(already: T, usual: T) =>
  (ctx: { world: SolidWorld }): T =>
    isRightAlready(ctx) ? already : usual;

const OLD_SUM = nico(
  'La cuenta de la factura la escribí cuando el pedido todavía no guardaba el descuento. Después empezó a guardarlo y nadie volvió a mirar la factura.',
);

export const act1: SolidAct = {
  id: 'act1',
  ...ACT_CARDS.act1,
  initialState: () => createWorld('act1', { now: THURSDAY }),
  transition: [],
  recap: [
    marina(
      '¡Hola! Soy Marina, la tech lead del equipo API de Lumen, una tienda online. Calculamos cuánto sale una compra, la cobramos y armamos los mails y las facturas.',
    ),
    marina(
      'Los pedidos llegan por «Tickets». Cambiás el código en tu máquina, lo probás en local y abrís una PR. Yo la reviso, y el CI la lleva a producción.',
    ),
  ],
  mapStart: ['names:orders-api'],
  missions: [
    {
      id: 'M1.1',
      title: 'Me cobraron de más',
      type: 'repair',
      effects: ['step:act1/cart'],
      trigger: [
        inTickets({
          ...caro(
            `Ticket #1187: Ana Ríos compró con el cupón VERANO20. El carrito le decía $ 40.000 y le cobramos $ 45.000. Está enojada 😬 Dejo la captura y el link: ${STORE}${ANA_CART_PATH}`,
          ),
          attachment: 'ana-cart',
        }),
        inTickets(marina('Gracias, Caro. Ya lo estamos mirando.')),
        marina(
          'Este es para vos 🙂 El cobro está bien: en diciembre Ventas pidió un tope de $ 5.000 por cupón. Nico lo puso en el checkout, pero el carrito hace su propia cuenta y quedó sin tope.',
        ),
        marina(
          'Arreglá el carrito. Para probar, levantá la tienda en tu máquina: `npm run dev` en la terminal del Editor. Tocá tranqui, usa una copia de la base de producción.',
        ),
        marina(
          'Mirá ahí el carrito de Ana y, cuando esté bien, abrí la PR. Yo la reviso. Si nunca abriste una, en el Manual está «Cómo llega un cambio a producción».',
        ),
      ],
      goal: 'Que el carrito de Ana diga lo que se le cobra, y que Marina apruebe tu cambio.',
      steps: steps([
        { id: 'local', label: 'Levantá la tienda en tu máquina', done: wasUp },
        {
          id: 'fix',
          label: 'Arreglá el carrito y miralo en local',
          done: seenRight(ANA_CART_PATH),
        },
      ]),
      complete: deployed(),
      reactions: [
        { id: 'first-review', when: isReview, say: [], unlocks: ['one-rule-many-copies'] },
        ...nudges(ANA_CART_PATH),
        ...afterSave([], marina),
      ],
      hints: [
        'El checkout ya hace bien la cuenta. ¿Hace falta escribirla otra vez, o el carrito se la puede pedir?',
        'La regla completa es `couponDiscount`, en `api/src/checkout/create-order.ts`. `api/src/orders/order-summary.ts` ya la usa: con un `import` arriba y una llamada. Para ver el carrito de Ana en local, abrí el link del ticket con `localhost:3000` en lugar de `lumen.example`.',
        "Si copiaste el tope o la cuenta, sacalos primero. En `api/src/cart/cart-summary.ts` importá `couponDiscount` de `'../checkout/create-order'` y dejá `const discount = couponDiscount(cart)`. Así el carrito no sabe cuánto es el tope: se entera solo cuando cambie.",
      ],
      closing: [
        inTickets(
          caro(
            '¡Ya lo veo bien! El carrito de Ana dice $ 45.000. Le expliqué lo del tope y le pedí disculpas. Cierro el #1187 ✅',
          ),
        ),
        nico(
          'El tope lo puse yo en diciembre 🤦 No sabía que el carrito hacía la cuenta por su lado. ¡Gracias!',
        ),
      ],
      manual: ['one-rule-many-copies'],
      mapReveal: ['names:cart', 'names:checkout', 'names:coupons', 'names:order-summary', 'rule'],
    },
    {
      id: 'M1.2',
      title: 'La factura dice ¡Ahorraste!',
      type: 'repair',
      effects: ['step:act1/invoice'],
      trigger: [
        inTickets(
          vera(
            `Hola, soy Vera, de Administración. Ticket #1192: Estudio Norte nos devolvió una factura que dice «¡Ahorraste $ 5.000!». Su contador necesita que diga «Descuento: $ 5.000». Es esta: ${STORE}${STUDIO_INVOICE}`,
          ),
        ),
        inTickets(marina('Lo vemos, Vera.')),
        marina(
          'La semana pasada Ventas pidió ese texto para el mail de compra. Salió también en las facturas, porque Nico usa una sola función para los dos: se veían iguales.',
        ),
        marina(
          'El mail queda como está, que a Ventas le funciona. En la factura va lo que pide Vera. Mirá los dos en local antes de abrir la PR.',
        ),
      ],
      goal: 'Que la factura diga «Descuento», que el mail siga diciendo «¡Ahorraste!», y que Marina apruebe tu cambio.',
      steps: steps([
        {
          id: 'fix',
          label: 'Arreglá la factura y mirala en local',
          done: seenRight(STUDIO_INVOICE),
        },
        {
          id: 'email',
          label: 'Mirá en local que el mail siga igual',
          done: seenRight(emailPath(ORDERS.studio.id)),
        },
      ]),
      complete: deployed(),
      reactions: [
        {
          id: 'email-too',
          when: (event, { missionEvents }) => {
            if (event.type !== 'project.saved') return false;
            const last = missionEvents.filter((one) => one.type === 'project.saved').slice(-3);
            return (
              last.length === 3 &&
              last.every(({ errors, failed }) => {
                const fails = (check: string) => failed.some(({ id }) => id === check);
                return (
                  errors.length === 0 &&
                  fails('email-keeps-its-text') &&
                  !fails('invoice-says-discount')
                );
              })
            );
          },
          say: [
            marina(
              'La factura ya está, pero mirá el mail en local: también cambió. ¿Desde dónde se escriben los dos?',
            ),
          ],
        },
        ...nudges(STUDIO_INVOICE),
        ...afterSave([], marina),
      ],
      hints: [
        '¿Quién pide los cambios del texto del mail, y quién los de la factura? Buscá qué función están usando los dos.',
        'Es `orderSummary`, en `api/src/orders/order-summary.ts`: escribe los productos, el descuento y el total. Los productos pueden seguir compartidos. La línea del descuento, que la escriba cada documento en su archivo.',
        'Si probaste con un `if` o una opción, deshacelo. En `order-summary.ts` dejá solo los productos. En `order-confirmed.ts` agregá después «¡Ahorraste…!» y el total, y en `invoice.ts`, «Descuento: …» y el total. Así, lo que pide uno no le cambia nada al otro.',
      ],
      closing: [
        inTickets(vera('Ahora sí: el contador la aceptó. Cierro el #1192 ✅')),
        marina(
          'Fijate que hiciste dos cosas opuestas. La cuenta del cupón quedó en un solo lugar, porque cuando Ventas la cambia tiene que cambiar para todos.',
        ),
        marina(
          'Los textos los separaste, porque uno lo pide Ventas y el otro, Administración. Mirar quién pide cada cambio tiene nombre: SRP. Está en el Manual 🙂',
        ),
      ],
      manual: ['srp'],
      mapReveal: ['names', 'owners'],
    },
  ],
  challenge: {
    id: 'M1.challenge',
    title: 'No suma',
    type: 'challenge',
    effects: [`step:${CHALLENGE}`],
    trigger: choose(
      [
        inTickets(
          vera(
            'Estoy cerrando noviembre y tengo una duda. Hasta hoy la factura 1893 decía $ 5.000 de descuento y no sumaba. Recién la abrí, dice $ 10.000 y cierra. ¿Qué tocaron? ¿Y las otras de noviembre?',
          ),
        ),
        marina(
          `Que ahora cierre es por tu cambio en la factura, y ese ticket pedía otra cosa 👀 Antes de contestarle, fijate si cierran todas: abrí las tres de noviembre y una de enero. ${STORE}${INVOICES_PATH}`,
        ),
      ],
      [
        inTickets(
          vera(
            'Ticket #1195: estoy cerrando noviembre y hay facturas que no suman. La 1893 tiene $ 50.000 en productos, $ 5.000 de descuento y un total de $ 40.000.',
          ),
        ),
        inTickets(vera(`Las de este mes cierran bien. Te dejo la lista: ${STORE}${INVOICES_PATH}`)),
        marina('Este miralo vos de punta a punta. Cuando lo tengas, mandame la PR.'),
      ],
    ),
    goal: choose(
      'Comprobá si cierran todas las facturas, y contale a Marina por qué.',
      'Que todas las facturas cierren, las de noviembre y las de ahora, con un cambio que Marina apruebe.',
    ),
    questions: [
      {
        id: 'm1c-why',
        askWhen: all(isRightAlready, sawNovember, sawJanuary),
        skip: not(isRightAlready),
        ask: [marina('¿Viste? Cierran todas. ¿Por qué ahora sí? Contame, así le contesto a Vera.')],
        options: [
          {
            id: 'rule-forgets',
            text: 'El tope de $ 5.000 dejó de aplicarse a las compras de noviembre',
            reply: [
              marina(
                'La regla no sabe de fechas: es una sola, con su tope. ¿De dónde saca ahora la factura el descuento?',
              ),
            ],
          },
          {
            id: 'stored',
            text: 'La factura ahora usa lo que se cobró ese día, no la regla de hoy',
            correct: true,
            reply: [
              marina(
                'Exacto: la factura lee lo que se cobró ese día. En noviembre no había tope, y con la regla de hoy la cuenta daba otra cosa.',
              ),
            ],
          },
          {
            id: 'database',
            text: 'La copia de la base trajo de nuevo los datos de noviembre',
            reply: [
              marina(
                'La copia vive en tu máquina, y Vera miró producción. Los datos son los mismos. ¿Qué cambió en la factura?',
              ),
            ],
          },
        ],
      },
    ],
    steps: [
      {
        id: 'november',
        label: 'Abrí las tres facturas de noviembre',
        done: sawNovember,
        when: isRightAlready,
      },
      { id: 'january', label: 'Abrí una de enero', done: sawJanuary, when: isRightAlready },
    ],
    complete: any(isRightAlready, deployed()),
    reactions: afterSave([], marina),
    hints: [
      choose(
        'Los datos del pedido no cambiaron. Cambió de dónde saca la factura el descuento.',
        'Por la compra 1893 se cobraron $ 40.000 y los productos valían $ 50.000. ¿Cuánto se descontó ese día? ¿De dónde saca la factura el número que muestra?',
      ),
      choose(
        'Abrí tu factura y buscá la línea «Descuento». ¿El número se calcula con el cupón, o sale del pedido?',
        'La factura vuelve a calcular el descuento con la regla de hoy, y en noviembre no había tope. Mirá en `api/src/orders/types.ts` qué guarda un `Order` del día en que se hizo.',
      ),
      choose(
        'Tu factura lee lo que el pedido guardó el día de la compra. Antes hacía la cuenta de nuevo, con el tope de hoy. Respuesta: «La factura ahora usa lo que se cobró ese día, no la regla de hoy».',
        'Si agregaste una fecha o una cuenta con la regla vieja, sacala. En la línea «Descuento» de la factura usá `order.discount`, en lugar de calcularlo. Es lo que se descontó ese día, y sigue igual aunque Ventas cambie el cupón.',
      ),
    ],
    closing: choose(
      [
        inTickets(
          vera(
            'Ahora entiendo. Noviembre cierra entero, y enero también. Cierro el #1195 ✅ ¡Gracias!',
          ),
        ),
        OLD_SUM,
      ],
      [
        inTickets(vera('Noviembre cierra entero, y enero también. Cierro el #1195 ✅ ¡Gracias!')),
        OLD_SUM,
      ],
    ),
    manual: ['stored-or-worked-out'],
  },
  closing: [
    marina(
      'El carrito pregunta cuánto se descuenta hoy. La factura, cuánto se descontó ese día. El día de la compra dan lo mismo, y por eso es fácil mezclarlos.',
    ),
    marina('Tres tickets en tu primer día, y los tres en producción. Mañana seguimos 👏'),
  ],
  estimatedMinutes: 25,
};

// --- What the desktop has for each one ---

const common = (ticket: string) => ({
  pullTemplate: `**Ticket:** ${ticket}\n\n**Qué cambia:** \n\n**Cómo lo probé:** `,
});

/** Whoever left the rule in the checkout goes on from there: nothing else of theirs moves. */
const isInTheCheckout = ({ files }: SolidWorld) => !('src/coupons/discount.ts' in files);

export const act1Desks: Readonly<Record<string, MissionDesk>> = {
  'M1.1': {
    ...common('#1187'),
    commitExample: 'api: el carrito dice lo que se cobra',
    branch: 'api/1187-carrito',
    review: marinaReviews({
      id: 'm11-why',
      ask: 'Una pregunta antes de aprobar. Copiar el tope en el carrito también cerraba el ticket. ¿Por qué no conviene?',
      options: [
        {
          id: 'twice',
          text: 'Con dos topes, el descuento se aplicaría dos veces',
          reply:
            'No: cada uno hace su cuenta, y Ana vería los mismos $ 45.000. Hoy las dos formas dan lo mismo. ¿Y el día que Ventas pida otro tope?',
        },
        {
          id: 'two-files',
          text: 'El próximo cambio de Ventas habría que hacerlo en dos archivos',
          correct: true,
          reply: 'Eso. Y el que lo haga puede no saber que son dos. Así nació este ticket.',
        },
        {
          id: 'always-join',
          text: 'Dos partes del código que se parecen siempre hay que juntarlas',
          reply:
            'Siempre no, ya te va a tocar un caso al revés. En este, ¿qué pasa el día que Ventas pida otro tope?',
        },
      ],
    }),
    places: [
      { hint: 2, file: CHECKOUT, find: 'function couponDiscount' },
      { hint: 2, file: SUMMARY, find: 'couponDiscount(' },
      { hint: 3, file: 'src/cart/cart-summary.ts', find: 'const discount' },
    ],
    solution: { id: 'act1/cart/exported-from-the-checkout' },
  },
  'M1.2': {
    ...common('#1192'),
    commitExample: 'api: la factura dice «Descuento»',
    branch: 'api/1192-factura',
    arrivesAt: '12:20',
    review: marinaReviews({
      id: 'm12-why',
      ask: 'Antes de aprobar: con un `if` adentro de la función que compartían también quedaba. ¿Qué problema seguía?',
      options: [
        {
          id: 'some-cases',
          text: 'La factura seguiría diciendo «¡Ahorraste!» en algunos casos',
          reply:
            'Con el `if` bien puesto, no: cada uno dice lo suyo. Pensá en el próximo pedido. ¿Quién va a tocar esa función?',
        },
        {
          id: 'slow',
          text: 'Un `if` hace que el código sea más lento y difícil de leer',
          reply:
            'Uno solo casi no se nota. Lo que me preocupa es quién pide lo que hay de cada lado. ¿Quién va a tocar esa función?',
        },
        {
          id: 'two-owners',
          text: 'Ventas y Administración seguirían cambiando la misma función',
          correct: true,
          reply:
            'Eso. Hoy es un texto. Mañana uno de los dos pide otra cosa, y al otro le cambia algo que no pidió.',
        },
      ],
    }),
    places: [{ hint: 2, file: SUMMARY, find: 'Ahorraste' }],
    solution: (world) => ({
      id: isInTheCheckout(world)
        ? 'act1/invoice/on-exported-from-the-checkout'
        : 'act1/invoice/discount-apart',
    }),
  },
  'M1.challenge': {
    ...common('#1195'),
    commitExample: 'api: corregir el descuento de las facturas',
    branch: 'api/1195-facturas-viejas',
    arrivesAt: '15:40',
    review: marinaReviews(),
    places: (world) =>
      isAlreadyDone(world, CHALLENGE)
        ? [{ hint: 2, file: 'src/invoices/invoice.ts', find: 'discount' }]
        : [{ hint: 2, file: 'src/orders/types.ts', find: 'interface Order ' }],
    solution: (world) =>
      isAlreadyDone(world, CHALLENGE)
        ? undefined
        : {
            id: isInTheCheckout(world)
              ? 'act1/challenge/on-exported-from-the-checkout'
              : 'act1/challenge/stored-discount',
          },
  },
};
