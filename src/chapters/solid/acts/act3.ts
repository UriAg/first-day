/** Act 3, "Lo esperé en casa" (script, section 5). */
import { all, happened } from '../../../engine';
import { SHIPPING } from '../../../../reference/solid/checks/act3.ts';
import { ACT_CARDS } from '../actCards';
import {
  answerOf,
  answersWrong,
  answerToUnknown,
  checkFails,
  checkPasses,
  costNow,
  reasonOf,
  rowOf,
  stepPasses,
  type SolidCondition,
} from '../conditions';
import type { MissionDesk, SolidAct } from '../content';
import { afterSave, type SaveReaction } from '../reactions';
import { hasEntry, knowsShipping, priceAnswersForAll, saysTheTimes, timesWent } from '../readings';
import { files, manualBefore, pesos, withoutPeriod } from '../texts';
import { createWorld, type SolidWorld } from '../world';
import { at, caro, nico, prediction, vera } from './people';

const KIND = 'src/shipping/shipping-kind.ts';
const PRICE = 'src/shipping/shipping-price.ts';
const LABEL = 'src/shipping/shipping-label.ts';
const EMAIL = 'src/emails/order-confirmed.ts';
const API = 'src/orders-api.ts';

const OLD = ['old-price', 'old-label', 'old-email'];
const WATCHED = ['price-is-watched', 'label-is-watched', 'email-is-watched'];

const oneIsWrong =
  (...ids: string[]): SolidCondition =>
  (ctx) =>
    ids.some((id) => answersWrong(id)(ctx));
const allPass = (...ids: string[]): SolidCondition => all(...ids.map((id) => checkPasses(id)));

/** The products of the checks cost this: the rest of what they charge is the shipping. */
const PRODUCTS = 50000;

/** What a store pickup was charged for the shipping, when it is not free. */
function chargedForPickup(world: SolidWorld): number | null {
  const { what = '', got } = answerOf(world, 'pickup-price') ?? {};
  return what === 'the charge of storePickup' && typeof got === 'number' && got > PRODUCTS
    ? got - PRODUCTS
    : null;
}

/** Whoever picks up at the store reads that it goes to their home. */
function saysHome(world: SolidWorld): boolean {
  const mail = rowOf(world, 'store-pickup', 'emails')?.emails.map(({ body }) => body) ?? [];
  const label = rowOf(world, 'store-pickup', 'packing-slip')?.facts['label'];
  return /domicilio/i.test([...mail, label].join('\n'));
}

/** What the cart says that express costs, when it is another price. */
function expressInTheCart(world: SolidWorld): number | null {
  const shown = rowOf(world, 'express', 'cart')?.facts['shipping'];
  return typeof shown === 'number' && shown !== 9000 ? shown : null;
}

const saysOfUnknown = (world: SolidWorld, id: string): string | null => {
  const answer = answerToUnknown(world, id);
  return answer && 'says' in answer && answer.says !== 'undefined' ? answer.says : null;
};

const silent = (id: string, check: string, say: (answer: string) => string): SaveReaction => ({
  id,
  applies: ({ world }) => saysOfUnknown(world, check) !== null,
  say: ({ world }) => nico(say(withoutPeriod(saysOfUnknown(world, check) ?? ''))),
});

/** While the price answers for any type, the hints of M3.2 are about it. */
const priceIsSilent: SolidCondition = (ctx) =>
  priceAnswersForAll(ctx.world.files) && !checkPasses('price-is-watched')(ctx);
const unlessPrice = (hint: string) => (ctx: Parameters<SolidCondition>[0]) =>
  priceIsSilent(ctx)
    ? "En `shipping-price.ts` hay un `default` que contesta por todos. Sacalo y escribí `case 'storePickup': return 0;`."
    : hint;

export const act3: SolidAct = {
  id: 'act3',
  ...ACT_CARDS.act3,
  intro: 'Al día siguiente',
  premise: 'Martes. Lumen abrió un local, y desde hoy se puede pasar a buscar la compra por ahí.',
  recap: [
    nico(
      '¡Hola! Soy Nico, del equipo API de Lumen, una tienda online. Este proyecto calcula precios, cobra y escribe mails, facturas y el papel del paquete.',
    ),
    nico(
      'Caro, de Soporte, trae lo que ven los clientes. Vera, de Administración, se ocupa de las facturas.',
    ),
  ],
  initialState: () => createWorld('act3', { now: at('2027-01-19', '10:00') }),
  transition: [],
  manual: manualBefore(3),
  mapStart: ['names', 'rule', 'owners', 'outside'],
  missions: [
    {
      id: 'M3.1',
      title: 'Retiro en el local',
      type: 'intervene',
      effects: ['step:act3/pickup', 'orders:store-pickup,home,post-office'],
      trigger: [
        caro('Abrimos el local. Desde hoy se puede elegir «Retiro en el local», y es gratis.'),
        nico(
          'La web lo manda como `storePickup`. Los tipos de envío están en `src/shipping/shipping-kind.ts`.',
        ),
      ],
      goal: 'Que se pueda elegir el retiro en el local, gratis, y que el cliente lea lo correcto.',
      manualOnOpen: ['unions'],
      complete: stepPasses('act3/pickup'),
      reactions: afterSave([
        {
          id: 'not-free',
          applies: ({ world }) => chargedForPickup(world) !== null,
          say: ({ world }) =>
            caro(
              `A un cliente que retira en el local le cobramos ${pesos(chargedForPickup(world) ?? 0)} de envío. Ahí es gratis.`,
            ),
        },
        {
          id: 'old-moved',
          applies: oneIsWrong(...OLD),
          say: caro(
            'Cambió algo en los envíos de siempre. Los de domicilio y correo tienen que quedar igual.',
          ),
        },
      ]),
      hints: [
        'Un tipo de envío nuevo tiene un precio, un nombre y algo que decirle al cliente. ¿Quién sabe cada cosa?',
        "Empezá por `src/shipping/shipping-kind.ts`: un valor más se agrega con `|`, como en `type Size = 'small' | 'large' | 'huge'`. Guardá y leé qué te marca. Después buscá `postOffice` en todo el proyecto.",
        "Son cuatro lugares: el tipo; `case 'storePickup': return 0;` en `shipping-price.ts`; «Retiro en el local» en `shipping-label.ts`; y su texto en `src/emails/order-confirmed.ts`. El compilador marca solo el precio, porque los otros dos tienen una respuesta para «cualquier otro».",
      ],
      closing: (ctx) => {
        if (!allPass('pickup-label', 'pickup-email')(ctx))
          return [nico('Compila y cobra bien. Lo subo.')];
        const found = priceAnswersForAll(ctx.world.files)
          ? ''
          : ' El compilador te marcó solo el del precio, ¿no? Los otros los encontraste vos.';
        return [nico(`Lo tenés en los cuatro lugares.${found}`)];
      },
      manual: ['silent-default'],
      mapReveal: ['watched'],
    },
    {
      id: 'M3.2',
      title: 'Que no se pueda olvidar',
      type: 'repair',
      effects: ['step:act3/guard', 'orders:store-pickup,home,post-office'],
      // The world still has the answer that closed M3.1.
      trigger: ({ world }) =>
        saysHome(world)
          ? [
              caro(
                'Un cliente eligió retirar en el local, y nosotros le dijimos que le llegaba al domicilio. Esperó toda la mañana en su casa.',
              ),
              nico(
                'Compilaba, y por eso lo subí. Voy a agregar un envío inventado, `drone`, y quiero que cada lugar que falte me marque un error.',
              ),
            ]
          : [
              nico(
                'Te lo digo porque a mí, con el correo, se me pasó el mail: salieron cuarenta diciendo «llega a tu domicilio». Compilaba.',
              ),
              nico(
                'Voy a agregar un envío inventado, `drone`, y quiero que cada lugar que falte me marque un error.',
              ),
            ],
      goal: 'Que el retiro en el local diga lo correcto en todos lados, y que un tipo de envío nuevo no compile hasta tener precio, nombre y texto en el mail.',
      manualOnOpen: ['compiler-remembers'],
      complete: stepPasses('act3/guard'),
      reactions: afterSave([
        {
          id: 'still-home',
          applies: all(oneIsWrong('pickup-email', 'pickup-label'), ({ world }) => saysHome(world)),
          say: caro('Probé el retiro en el local y todavía me dice que llega al domicilio.'),
        },
        {
          id: 'store-not-said',
          applies: answersWrong('pickup-email'),
          say: caro(
            'El mail del retiro tiene que decir que es en el local, y nada de domicilio ni de correo.',
          ),
        },
        {
          id: 'breaks-late',
          applies: ({ world }) =>
            WATCHED.some((id) => 'breaks' in (answerToUnknown(world, id) ?? {})),
          say: nico('Agregué `drone` y compiló. El error saltó recién cuando entró un pedido.'),
        },
        {
          id: 'says-undefined',
          applies: ({ world }) =>
            WATCHED.some((id) => {
              const answer = answerToUnknown(world, id);
              return answer !== null && 'says' in answer && answer.says === 'undefined';
            }),
          say: nico(
            'Agregué `drone` y compiló. Cuando el código busca lo suyo, encuentra `undefined`.',
          ),
        },
        silent(
          'label-silent',
          'label-is-watched',
          (says) => `Agregué \`drone\` y compiló. En el papel del paquete dice «${says}».`,
        ),
        silent(
          'email-silent',
          'email-is-watched',
          (says) => `Agregué \`drone\` y compiló. El mail le dice al cliente «${says}».`,
        ),
        silent(
          'price-silent',
          'price-is-watched',
          () =>
            'Agregué `drone` y compiló. Le inventó un precio. ¿Quién contesta por él en `shipping-price.ts`?',
        ),
      ]),
      hintStage: (ctx) => (priceIsSilent(ctx) ? 'price' : 'texts'),
      hints: [
        unlessPrice(
          'El precio ya avisa cuando falta un tipo. ¿Qué tienen el nombre y el mail que él no tiene?',
        ),
        unlessPrice(
          "Es en `src/shipping/shipping-label.ts` y en `arrivalText`, en `src/emails/order-confirmed.ts`. Con `type Day = 'saturday' | 'sunday'`, esta tabla no compila si falta un día: `const HOURS: Record<Day, string> = { saturday: '9 a 13', sunday: 'Cerrado' }`. También sirve un `switch` con todos los `case`, sin `default`, en una función que dice qué devuelve.",
        ),
        unlessPrice(
          'Una posible: en `shipping-label.ts`, `const LABELS: Record<ShippingKind, string>` con una fila por envío, y `return LABELS[kind]`. En el mail, otra igual con los textos. `Record` obliga a que estén todos, así que no hay un «cualquier otro» donde esconder el que falta.',
        ),
      ],
      closing: [
        nico('Agregué `drone` y ahora no compila: me marca cada lugar que falta. Eso quería.'),
      ],
    },
    {
      id: 'M3.3',
      title: 'Express',
      type: 'intervene',
      effects: ['step:act3/express', 'orders:express,home,post-office,store-pickup'],
      trigger: [
        caro(
          'Hoy mismo sale el «Envío express»: $ 9.000, y el mail tiene que decir que llega en 24 horas.',
        ),
        nico('En el código es `express`. Agregalo al tipo y guardá, a ver a dónde te manda.'),
      ],
      goal: 'Que se pueda elegir el envío express, con su precio, su nombre y su texto en el mail.',
      complete: stepPasses('act3/express'),
      reactions: afterSave([
        {
          id: 'no-24-hours',
          applies: ({ world }) =>
            knowsShipping(world.files, 'express') &&
            !/24/.test(reasonOf(world, 'express-email') ?? '24'),
          say: caro('El que pagó express recibió un mail que no dice nada de las 24 horas.'),
        },
        {
          id: 'default-back',
          applies: oneIsWrong(...WATCHED),
          say: nico('Compila, pero volví a probar con `drone` y ya no me avisa. ¿Qué cambió?'),
        },
        {
          id: 'express-price',
          applies: all(
            answersWrong('express-price'),
            ({ world }) => expressInTheCart(world) !== null,
          ),
          say: ({ world }) =>
            caro(
              `El express sale $ 9.000, y en el carrito aparece ${pesos(expressInTheCart(world) ?? 0)}.`,
            ),
        },
        {
          id: 'express-label',
          applies: all(
            ({ world }) => knowsShipping(world.files, 'express'),
            answersWrong(
              'express-label',
              ({ what, got }) => what === 'the packing slip' && typeof got === 'string',
            ),
          ),
          say: ({ world }) =>
            caro(
              `En el depósito el papel dice «${String(answerOf(world, 'express-label')?.got)}», y ese paquete era express.`,
            ),
        },
        {
          id: 'old-moved',
          applies: all(
            allPass('express-price', 'express-label', 'express-email'),
            oneIsWrong(...OLD),
          ),
          say: caro('El express anda, pero se cambió algo en los otros envíos.'),
        },
      ]),
      hints: [
        'Esta vez no hace falta que te acuerdes de los lugares. Agregá el tipo y leé los problemas.',
        "Empezá en donde está la lista de envíos. Cada problema dice un archivo y una línea. Si falta una fila, el mensaje nombra lo que falta: `Property 'monday' is missing`.",
        "Agregá `'express'` al tipo. Después, en cada lugar que marque: precio `9000`, nombre `'Envío express'` y un texto como `'Tu pedido llega en 24 horas con envío express.'`. El compilador nombra los lugares; el texto correcto lo tenés que poner vos.",
      ],
      closing: ({ world }) => {
        const cost = costNow(world);
        return [
          cost.files <= 2 && cost.places <= 2
            ? nico('Una fila nueva y ya está todo el envío.')
            : nico(`${files(cost.files)}, y no tuviste que acordarte de ninguno.`),
        ];
      },
      manual: ['ocp'],
    },
    {
      id: 'M3.4',
      title: 'Dos facturas',
      type: 'answer',
      effects: ['step:none', 'orders:person,company'],
      trigger: [
        nico(
          'Otra mía. Las facturas de persona y de empresa están cada una en su archivo, más una tabla que las junta. Lo cambié por una condición.',
        ),
        vera('Necesito el número de CUIL o CUIT en las dos facturas, debajo del nombre.'),
      ],
      goal: 'Leé la pull request de Nico, decidí si se mergea y mirá qué pasa con el pedido de Vera.',
      questions: [
        {
          id: 'm34-predict',
          ask: [nico('Antes de decidir: el número de Vera, ¿en qué versión es menos trabajo?')],
          gate: happened((event) => event.type === 'pr.opened', 'mission'),
          askWhenOpen: true,
          options: [
            prediction('with', 'En la que tiene la PR', 'Anotado. Decidí.'),
            prediction('without', 'En la que no la tiene', 'Anotado. Decidí.'),
            prediction('same', 'En las dos es lo mismo', 'Anotado. Decidí.'),
          ],
        },
      ],
      complete: happened((event) => event.type === 'pr.compared', 'mission'),
      reactions: afterSave(),
      hints: [
        '¿Cuándo aparece un tipo de cliente nuevo? ¿Y cuándo cambia algo que está en las dos facturas?',
        'Contá cuántos archivos tenés que abrir para leer una factura completa en cada versión. Son `invoice.ts`, `person.ts` y `company.ts`, o uno solo.',
        'Conviene mergearla. Son dos casos, no se espera un tercero, y lo que piden cambia en los dos a la vez. Con los tres archivos, el número de Vera son 4 líneas en 3 archivos. Con la condición, 1 línea en 1.',
      ],
      closing: ({ world }) => [
        world.pullRequests['act3/pr'] === 'merged'
          ? nico(
              'Bien. La subo cuando termines con lo tuyo, así no te muevo nada. Los envíos crecen; los clientes son personas o empresas.',
            )
          : nico(
              'Mirá los números: cuatro líneas contra una. Si no te molesta, la subo cuando termines. Los envíos crecen; los clientes son personas o empresas.',
            ),
      ],
      manual: ['two-cases'],
    },
  ],
  challenge: {
    id: 'M3.challenge',
    title: '¿Cuándo llega?',
    type: 'challenge',
    effects: ['step:act3/challenge', 'orders:home,post-office,store-pickup,express'],
    trigger: [
      caro(
        'Todos preguntan cuánto tarda. Domicilio, «3 a 5 días». Correo, «2 a 4 días». Local, «En el día». Express, «24 horas».',
      ),
      nico(
        'La web va a llamar a `deliveryTimeFor(kind)`, en `src/orders-api.ts`. Falta escribirla.',
      ),
    ],
    goal: 'Que `deliveryTimeFor` diga cuánto tarda cada envío, y que un tipo nuevo no compile sin su tiempo.',
    complete: stepPasses('act3/challenge'),
    reactions: afterSave([
      {
        id: 'no-function',
        applies: all(
          checkFails('time-of-each-type'),
          ({ world }) => saysTheTimes(world.files) && !hasEntry(world.files, 'deliveryTimeFor'),
        ),
        say: nico('La web llama a `deliveryTimeFor` y no la encuentra. ¿Está en `orders-api.ts`?'),
      },
      {
        id: 'pickup-days',
        applies: answersWrong('time-of-each-type', ({ got }) => typeof got === 'string'),
        say: ({ world }) => {
          const { what, got } = answerOf(world, 'time-of-each-type') ?? {};
          const label = SHIPPING.find(({ kind }) => kind === what)?.label;
          return caro(`En «${label}» dice «${String(got)}», y no es lo que te pasé.`);
        },
      },
      silent(
        'time-silent',
        'time-is-watched',
        (says) => `Probé \`drone\` otra vez. Compila, y promete «${says}».`,
      ),
    ]),
    hints: [
      'No es un envío nuevo: es una pregunta nueva sobre los que ya están. ¿Dónde la contestarías?',
      "Podés hacer un archivo nuevo en `src/shipping/` y llamarlo desde `src/orders-api.ts`. Una tabla por pregunta se ve así: `const PARKING: Record<Day, string> = { saturday: 'Gratis', sunday: 'No hay' }`, al lado de la de horarios. Los tiempos están en el mensaje de Caro.",
      'Una posible: `src/shipping/delivery-time.ts` con `const TIMES: Record<ShippingKind, string>` y las cuatro filas, y en `orders-api.ts`, `export function deliveryTimeFor(kind: ShippingKind): string`, que la usa. Como es una tabla aparte, nada de lo que ya estaba cambia.',
    ],
    closing: ({ world }) => {
      const went = timesWent(world);
      if (went === 'apart') return [nico('Agregaste algo nuevo y lo que ya estaba no se tocó.')];
      if (went === null) return [];
      const { added, touched, places } = costNow(world);
      return [
        nico(
          `Pasaste por cada fila de la tabla: ${added + touched} líneas en ${places} lugares. Aparte serían tres lugares, con más líneas. Las dos sirven.`,
        ),
      ];
    },
    manual: ['new-kind-or-new-question'],
  },
  closing: [
    nico(
      'Para sumar el express convenía tener todo un envío junto. Para los tiempos, tener cada pregunta aparte.',
    ),
    nico('Acá aparecen más envíos que preguntas, creo. Si me equivoco, lo cambiamos.'),
  ],
  estimatedMinutes: 23,
};

export const act3Desks: Readonly<Record<string, MissionDesk>> = {
  'M3.1': {
    checks: [...OLD, 'pickup-price'],
    places: [
      { hint: 2, file: KIND },
      { hint: 3, file: PRICE, find: 'switch' },
      { hint: 3, file: LABEL, find: 'return' },
      { hint: 3, file: EMAIL, find: 'function arrivalText' },
    ],
    solution: { id: 'act3/pickup/every-place' },
  },
  'M3.2': {
    checks: [...OLD, 'pickup-price', 'pickup-label', 'pickup-email', ...WATCHED],
    places: (world) =>
      priceAnswersForAll(world.files)
        ? [{ hint: 1, file: PRICE, find: 'default' }]
        : [
            { hint: 2, file: LABEL, find: 'function shippingLabel' },
            { hint: 2, file: EMAIL, find: 'arrivalText(kind' },
          ],
    solution: { id: 'act3/guard/table-per-operation' },
  },
  'M3.3': {
    checks: [...OLD, 'express-price', 'express-label', 'express-email', ...WATCHED],
    places: [{ hint: 2, file: KIND }],
    solution: { id: 'act3/express/on-table-per-operation' },
  },
  'M3.4': {
    pullRequest: {
      id: 'act3/pr',
      number: 15,
      title: 'Una condición en lugar de tres archivos',
      author: 'nico',
      description: [
        "`Customer['kind']` es el tipo del campo `kind` de un cliente: `'person'` o `'company'`.",
        'Mergear es sumar el cambio; cerrar, descartarlo. Se prueba en dos copias de la versión del equipo. Tu proyecto no se toca.',
      ].join('\n\n'),
      question: 'm34-predict',
      request: 'El CUIL o CUIT de Vera',
      outcome: 'Menos trabajo en la que tiene la PR: 1 línea en 1 archivo contra 4 en 3.',
      conclusion: [
        '- **Con la pull request:** Una línea, al lado de las otras.',
        '- **Sin la pull request:** Cada tipo de factura aprende la línea nueva.',
      ].join('\n'),
    },
  },
  'M3.challenge': {
    checks: [...OLD, 'time-of-each-type', ...WATCHED, 'time-is-watched'],
    places: [{ hint: 2, file: API }],
    solution: { id: 'act3/challenge/new-table' },
    comparison:
      'Tabla o función nueva: 2 archivos, 3 lugares, 18 a 20 líneas. Columna en una sola tabla: 2 archivos, 7 lugares, 11 líneas.',
  },
};
