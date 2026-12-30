/** Act 2, "Terminaba a las 21" (script, section 4). */
import { all, happened, not } from '../../../engine';
import { ACT_CARDS } from '../actCards';
import {
  answerOf,
  answersWrong,
  checkPasses,
  onlyFails,
  opened,
  stepPasses,
  verdictOf,
  type SolidCondition,
} from '../conditions';
import type { MissionDesk, SolidAct } from '../content';
import { rulePlaces } from '../map';
import { afterSave, editedEarly, type SaveReaction } from '../reactions';
import {
  codeSwapsTheClock,
  failedTests,
  hourWithNoZone,
  newTests,
  newTestsThatFail,
  payTakesTheProvider,
  ruleHasItsOwnZone,
  ruleTakesTheMoment,
  testsAreTooEarly,
  testsFakeTheClock,
  testsFakeTheNetwork,
  testsSwapTheNetwork,
} from '../readings';
import { manualBefore } from '../texts';
import { createWorld, testsNameADate, touchedFiles } from '../world';
import { at, caro, nico, prediction, vera } from './people';

const RULE = 'src/coupons/discount.ts';
const RULE_TEST = 'src/coupons/discount.test.ts';
const PRICE_AT = 'src/sales/price-at.ts';
const PAY = 'src/checkout/pay-order.ts';

const wasSeenFailing: SolidCondition = ({ world }) => world.red !== null;
const hasNewTest: SolidCondition = ({ world }) => newTests(world).length > 0;
const newTestFails: SolidCondition = ({ world }) => newTestsThatFail(world).length > 0;

/** Everything that Caro asked for, tests apart. */
const ruleIsRight = all(
  checkPasses('coupon-works-on-sunday-night'),
  checkPasses('coupon-ends-at-midnight'),
  checkPasses('other-coupons-are-unchanged'),
);
const emailIsRight = all(
  checkPasses('rejected-card-gets-no-email'),
  checkPasses('approved-card-gets-the-email'),
  checkPasses('charges-once'),
);

const testChanged = (isRight: SolidCondition): SaveReaction => ({
  id: 'test-changed',
  applies: all(
    isRight,
    wasSeenFailing,
    ({ world }) =>
      verdictOf(world, 'test-seen-failing-then-passing')?.reason ===
      'the test that failed is not the one that passes now',
  ),
  say: nico(
    'Cambiaste el test después de verlo fallar. Con el arreglo afuera, ¿este también falla?',
  ),
});

const testFailsWith =
  (message: string): SolidCondition =>
  ({ world }) =>
    failedTests(world).some((test) => test.message.includes(message));

/** The hints of M2.2 go by stage: first the test that fails, and then the fix. */
const byStage =
  (first: string, second: string): ((ctx: Parameters<SolidCondition>[0]) => string) =>
  (ctx) =>
    wasSeenFailing(ctx) ? second : first;

export const act2: SolidAct = {
  id: 'act2',
  ...ACT_CARDS.act2,
  intro: 'El lunes siguiente',
  premise:
    'Lunes. El fin de semana hubo un cupón que valía hasta el domingo a las doce de la noche. Eso decía, al menos.',
  recap: [
    nico(
      '¡Hola! Soy Nico, del equipo API de Lumen, una tienda online. Este proyecto calcula precios, cobra y escribe los mails.',
    ),
    nico(
      'La cuenta del cupón está en un solo archivo, `src/coupons/discount.ts`. Caro, de Soporte, trae lo que ven los clientes. Vera es de Administración.',
    ),
  ],
  initialState: () => createWorld('act2', { now: at('2027-01-18', '10:00') }),
  transition: [],
  manual: manualBefore(2),
  mapStart: ['names', 'rule', 'owners'],
  missions: [
    {
      id: 'M2.1',
      title: 'A las nueve',
      type: 'answer',
      effects: ['step:none', 'orders:sunday-20-59,sunday-21-00,sunday-22-00,monday-10-00'],
      trigger: [
        caro(
          'Buen día. VERANO20 valía hasta el domingo a la medianoche y dejó de descontar a las 21. Tengo once clientes que pagaron de más.',
        ),
        nico(
          'Hoy es lunes y el cupón ya venció, así que en la tienda no se ve. En Pedidos te dejé el domingo, hora por hora. Mirá el código.',
        ),
      ],
      goal: 'Encontrá por qué el cupón dejó de andar a las 21 del domingo.',
      questions: [
        {
          id: 'm21-why',
          ask: [nico('¿Por qué justo a las 21?')],
          gate: opened(RULE),
          disabledText: 'Para responder, abrí la regla del cupón.',
          options: [
            {
              id: 'last-day',
              text: 'El último día del cupón está mal cargado',
              reply: [nico('Dice 17, y el domingo fue 17. ¿Contra qué lo compara?')],
            },
            {
              id: 'clock',
              text: 'El reloj del servidor está atrasado',
              reply: [
                nico(
                  'El reloj anda bien. Es la misma hora, escrita de otra manera. ¿Qué devuelve `toISOString()`?',
                ),
              ],
            },
            {
              id: 'utc',
              text: 'A las 21 de acá, en UTC ya es lunes',
              correct: true,
              reply: [
                nico('Eso. `toISOString()` escribe la fecha en UTC, y ahí son tres horas más.'),
              ],
            },
            {
              id: 'afternoon',
              text: 'El carrito guardó el precio de la tarde',
              reply: [
                nico(
                  '¿Ves alguna línea que guarde un precio? Yo la que miraría es la que averigua qué día es.',
                ),
              ],
            },
          ],
        },
      ],
      reactions: afterSave([
        editedEarly('m21-why', 'Primero entendamos por qué a las 21. Después lo arreglás.'),
      ]),
      hints: [
        'La regla necesita saber qué día es, y nadie se lo pasa. ¿De dónde lo saca?',
        'Mirá en `src/coupons/discount.ts` la línea de `today`. En la Wiki, en «Fechas y horas», está la diferencia entre los servidores y los clientes.',
        '`new Date().toISOString().slice(0, 10)` da la fecha en UTC, que está tres horas adelante de nuestros clientes. El domingo a las 21 de acá, en UTC son las 0 del lunes 18, y 18 es mayor que 17. Respuesta: «A las 21 de acá, en UTC ya es lunes».',
      ],
      closing: [],
      manual: ['hidden-inputs'],
      mapReveal: ['outside:clock'],
    },
    {
      id: 'M2.2',
      title: 'El domingo, un lunes',
      type: 'repair',
      effects: [
        'step:act2/incident',
        'orders:sunday-20-59,sunday-21-00,sunday-22-00,sunday-23-59,monday-00-00',
      ],
      trigger: [
        nico(
          'Antes de arreglarlo, quiero un test que falle como falló el domingo. Si no, no sabemos si quedó.',
        ),
        nico(
          'En `src/coupons/discount.test.ts` ya hay dos: sumá el tuyo. La regla mira la hora sola, así que primero vas a tener que poder decirle que es domingo.',
        ),
      ],
      goal: 'Que la regla acepte qué hora es, un test con VERANO20 el domingo 17 a las 22 que falle, y después el arreglo.',
      manualOnOpen: ['reading-a-test', 'pass-it-in'],
      steps: [
        {
          id: 'red',
          label: 'Tu test falla porque el domingo a las 22 no descuenta',
          done: wasSeenFailing,
        },
        {
          id: 'done',
          label: 'El cupón anda hasta la medianoche y tu test pasa',
          done: stepPasses('act2/incident'),
        },
      ],
      complete: stepPasses('act2/incident'),
      reactions: afterSave([
        {
          id: 'one-more-day',
          applies: answersWrong('coupon-ends-at-midnight'),
          say: caro(
            'Es lunes y el cupón de ayer sigue descontando. Ventas me pregunta quién lo extendió.',
          ),
        },
        {
          id: 'no-date',
          applies: all(
            newTestFails,
            answersWrong('coupon-works-on-sunday-night'),
            ({ world }) => !testsNameADate(world.files),
          ),
          say: nico(
            'Ese test corre con la hora de ahora, y un lunes el cupón está bien vencido. ¿Cómo le decís que es domingo?',
          ),
        },
        {
          id: 'no-zone',
          applies: all(not(wasSeenFailing), ({ world }) => hourWithNoZone(world.files) !== null),
          say: ({ world }) =>
            nico(
              `A esa hora le falta decir de dónde es. Sin \`-03:00\`, el test la toma en UTC, y son las ${hourWithNoZone(world.files)} de acá.`,
            ),
        },
        {
          id: 'still-today',
          applies: all(ruleIsRight, newTestFails),
          say: nico(
            'La regla ya anda el domingo, y tu test sigue fallando. ¿Qué día es adentro de ese test?',
          ),
        },
        {
          id: 'too-early',
          applies: all(ruleIsRight, hasNewTest, not(wasSeenFailing), ({ world }) =>
            testsAreTooEarly(world.files),
          ),
          say: nico('Ese test pasaba también con el error. ¿A qué hora empezó el problema?'),
        },
        {
          id: 'no-test',
          applies: all(ruleIsRight, not(hasNewTest)),
          say: nico(
            'Anda. ¿Cómo se entera el que lo rompa en marzo? Deshacé el arreglo un momento, escribí el test y miralo fallar.',
          ),
        },
        {
          id: 'never-red',
          applies: all(ruleIsRight, checkPasses('tests-pass'), hasNewTest, not(wasSeenFailing)),
          say: nico(
            'Nunca lo vi fallar, así que no sé si mira lo que tiene que mirar. Deshacé el arreglo, probá, y volvé a ponerlo.',
          ),
        },
        testChanged(ruleIsRight),
        {
          id: 'other-coupon',
          applies: answersWrong(
            'other-coupons-are-unchanged',
            ({ got }) => String(got) === '40000,40000,40000',
          ),
          say: caro('BIENVENIDA10 no vence nunca, y a una clienta nueva no le descontó.'),
        },
        {
          id: 'other-day',
          applies: onlyFails('tests-pass-any-day'),
          say: ({ world }) => {
            const reason = verdictOf(world, 'tests-pass-any-day')?.reason ?? '';
            const [, name = ''] = /^[\w-]+: "(.*)" fails with/s.exec(reason) ?? [];
            return nico(
              `Hoy tus tests pasan. Los corrí con la fecha de otro día y uno falló: «${name}».`,
            );
          },
        },
      ]),
      hintStage: byStage('test', 'fix'),
      hints: [
        byStage(
          'Un test necesita elegir qué hora es. Hoy la regla la averigua sola. ¿Cómo haría alguien de afuera para decírsela?',
          'El test ya dice lo que queremos. Falta que la regla pregunte qué día es para el cliente, y no en UTC.',
        ),
        byStage(
          "Primero la regla, en `src/coupons/discount.ts`: un parámetro con un valor por defecto se escribe `function isOpen(shop: Shop, now = new Date())`, y adentro se usa `now`. Después el test: `const evening = new Date('2027-03-02T19:00:00-03:00')` y `expect(isOpen(shop, evening)).toBe(false)`. El `-03:00` dice que es la hora de acá: sin eso, se toma en UTC.",
          "En `src/dates/store-day.ts` ya hay una función que hace eso, y la factura la usa. Usar una función de otro archivo se ve así: `import { lateFee } from '../rates/rates'` arriba, y `lateFee(days)` en la línea de la cuenta.",
        ),
        byStage(
          "La regla: `couponDiscount(cart: Cart, now = new Date())`, y `now` en lugar de `new Date()`. El test: un carrito `{ ...sampleCart, couponCode: 'VERANO20' }`, el momento `new Date('2027-01-17T22:00:00-03:00')`, y se esperan `4000`, el 20 % de $ 20.000. Guardá sin arreglar nada más: tiene que fallar porque dio 0, que sale escrito `+0`.",
          "En `src/coupons/discount.ts`: `const today = storeDay(now)`, y nada más: si cambiaste el `lastDay` de VERANO20, tiene que volver a decir 17. Va con `import { storeDay } from '../dates/store-day'`. `storeDay` resta las tres horas antes de quedarse con la fecha, y por eso el domingo dura hasta las doce de la noche de acá.",
        ),
      ],
      closing: ({ world: { files } }) => [
        testsFakeTheClock(files) && !ruleTakesTheMoment(files)
          ? nico(
              'Anda. La regla sigue mirando el reloj sola, y el test se lo cambia por afuera. El que quiera el precio de otro día no se lo puede pedir.',
            )
          : nico('Quedó, y ese domingo lo podemos volver a correr cualquier día.'),
        ...(ruleHasItsOwnZone(files)
          ? [
              nico(
                'Una cosa: restar las tres horas ya estaba escrito, en `src/dates/store-day.ts`. Ahora está dos veces.',
              ),
            ]
          : []),
      ],
      manual: ['test-you-saw-fail'],
    },
    {
      id: 'M2.3',
      title: '¿Y el viernes?',
      type: 'intervene',
      effects: ['step:act2/request', 'orders:panel-today,panel-thursday,panel-friday'],
      trigger: [
        caro(
          'Ventas quiere saber hoy cuánto va a salir un carrito el viernes, cuando ya no ande VUELTA10. Es para un panel.',
        ),
        nico(
          'Te dejé `priceAt` en `src/sales/price-at.ts`, sin escribir. Recibe el carrito y el momento.',
        ),
      ],
      goal: 'Que `priceAt` diga cuánto cuestan los productos de un carrito en el momento que le pasan.',
      complete: stepPasses('act2/request'),
      reactions: afterSave([
        {
          id: 'today-again',
          applies: answersWrong(
            'price-on-friday',
            ({ what, got }) => what === 'Friday' && got === 36000,
          ),
          say: caro('Le pregunto por el viernes y me da el precio de hoy.'),
        },
        {
          id: 'no-discount',
          applies: answersWrong(
            'price-on-friday',
            ({ what, got }) => what === 'today' && got === 40000,
          ),
          say: caro('Hoy VUELTA10 todavía descuenta, y el panel dice $ 40.000.'),
        },
        {
          id: 'utc-again',
          applies: all(
            answersWrong('price-on-the-last-night', ({ got }) => got === 40000),
            checkPasses('price-on-friday'),
          ),
          say: caro(
            'El jueves a las 22 VUELTA10 todavía vale, y el panel dice que no. ¿No era esto lo que arreglaste?',
          ),
        },
        {
          id: 'reads-clock',
          applies: onlyFails('price-does-not-read-the-clock'),
          say: nico('Hoy da bien. Le cambié la fecha a la máquina y el panel cambió de respuesta.'),
        },
        {
          id: 'cart-moved',
          applies: answersWrong('cart-is-unchanged'),
          say: caro('El panel anda, pero ahora el carrito de la tienda muestra otro precio.'),
        },
      ]),
      hints: [
        'La cuenta ya existe. ¿Qué le falta para que la puedan hacer con otra fecha?',
        'Es en `src/sales/price-at.ts`. El precio es el total de los productos menos el descuento. Usar dos funciones de otros archivos en una cuenta se ve así: `return hoursTotal(shift) - breaks(shift, day)`.',
        '`return linesTotal(cart.lines) - couponDiscount(cart, moment)`, con sus dos `import`. Si tu regla todavía lee el reloj sola, primero dale el parámetro: `couponDiscount(cart: Cart, now = new Date())`. Si recibe una función en vez de una hora, pasale `() => moment`. No la copies acá: quedaría escrita en dos lugares.',
      ],
      closing: ({ world }) => {
        const rules = rulePlaces(world.files);
        if (codeSwapsTheClock(world.files)) {
          return [
            nico(
              'Da bien, pero para eso le cambiás la hora a todo el programa. Si algo más pregunta la hora en ese momento, le contesta el viernes.',
            ),
          ];
        }
        if (rules.length > 1)
          return [nico('Da bien. Pero la cuenta del cupón quedó escrita dos veces.')];
        if (!ruleTakesTheMoment(world.files)) return [nico('Da bien. Le paso el panel a Ventas.')];
        return [
          touchedFiles(world).some((path) => rules.includes(path))
            ? nico(
                'Tuviste que abrir la regla para que acepte la fecha. Desde ahora cualquiera se la puede pasar.',
              )
            : nico('Una llamada con otra fecha, y ya está.'),
        ];
      },
      manual: ['dip'],
    },
    {
      id: 'M2.4',
      title: 'La PR de Nico',
      type: 'answer',
      effects: ['step:none', 'orders:unshipped-approved'],
      trigger: ({ world }) => [
        nico(
          ruleTakesTheMoment(world.files)
            ? 'Me gustó lo de pasar la hora por parámetro, así que hice lo mismo con `formatPesos`. Te dejé la pull request en el Proyecto.'
            : 'La hora conviene pasarla por parámetro, así la elige el que llama. Hice lo mismo con `formatPesos`: te dejé la pull request en el Proyecto.',
        ),
        vera(
          'Desde mañana necesito que, al pagar, salga un mail con el recibo de lo que se cobró.',
        ),
      ],
      goal: 'En el Proyecto, abrí la pestaña «Pull request de Nico», leela y decidí si se mergea. Después mirá qué pasa con el recibo que pide Vera.',
      manualOnOpen: ['pass-a-function'],
      questions: [
        {
          id: 'm24-predict',
          ask: [nico('Antes de decidir: el recibo de Vera, ¿en qué versión toca menos archivos?')],
          gate: happened((event) => event.type === 'story.prOpened', 'mission'),
          // Its card has the question too: here it comes once there is something to answer about.
          askWhenOpen: true,
          options: [
            prediction('with', 'En la que tiene la PR', 'Anotado. Ahora decidí.'),
            prediction('without', 'En la que no la tiene', 'Anotado. Ahora decidí.'),
            prediction('same', 'En las dos es lo mismo', 'Anotado. Ahora decidí.'),
          ],
        },
      ],
      complete: happened((event) => event.type === 'pr.compared', 'mission'),
      reactions: afterSave(),
      hints: [
        'La hora cambia según quién pregunta. ¿Cuántas formas de escribir un precio en pesos tiene Lumen?',
        'En los cambios de la PR, seguí a `formatPrice`: quién lo pasa y quién lo recibe. ¿Alguien le pasa otra cosa que `formatPesos`? Fijate en `src/orders-api.ts`: ahora tiene que saber cómo se escribe un precio.',
        'Conviene cerrarla. `formatPesos` siempre da lo mismo para el mismo número y nadie necesita otro, así que pasarlo no resuelve nada, y cada función del camino tiene que recibirlo. Con la PR, el recibo toca un archivo más: 3 en vez de 2.',
      ],
      closing: ({ world }) => [
        world.pullRequests['act2/pr'] === 'merged'
          ? nico(
              'Uh, mirá: el pago ahora anda llevando un formato que no usa. La saco. La hora la necesitábamos cambiar, y el formato no lo cambia nadie.',
            )
          : nico(
              'Listo, cerrada. La hora la necesitábamos cambiar; el formato no lo cambia nadie.',
            ),
      ],
      manual: ['stable-things'],
      mapReveal: ['outside'],
    },
  ],
  challenge: {
    id: 'M2.challenge',
    title: 'Confirmamos tu rechazo',
    type: 'challenge',
    effects: ['step:act2/challenge', 'orders:unshipped-approved,unshipped-declined'],
    trigger: [
      caro(
        'A un cliente le rechazaron la tarjeta y le llegó «Confirmamos tu pedido». Está esperando algo que no va a salir.',
      ),
      nico(
        'Este va para vos. Con un test, y que el test no llame al proveedor: ahí adentro no hay red.',
      ),
    ],
    goal: 'Que una tarjeta rechazada no reciba la confirmación, y un test que lo muestre sin llamar al proveedor.',
    steps: [
      { id: 'red', label: 'Tu test falla porque el mail sale igual', done: wasSeenFailing },
      {
        id: 'done',
        label: 'Con la tarjeta rechazada no sale, con la aprobada sí',
        done: stepPasses('act2/challenge'),
      },
    ],
    complete: stepPasses('act2/challenge'),
    reactions: afterSave([
      {
        id: 'real-network',
        applies: testFailsWith('There is no network in the tests'),
        say: nico(
          'Tu test quiso cobrar de verdad. ¿Cómo hace `payOrder` para saber a quién llamar?',
        ),
      },
      {
        id: 'hidden-network',
        applies: testFailsWith('This test tried to use the network'),
        say: nico(
          'El error lo atajaste, pero el test llamó igual al proveedor. Si un día contesta, cobra.',
        ),
      },
      {
        id: 'nobody',
        applies: all(
          answersWrong('approved-card-gets-the-email'),
          ({ world }) => answerOf(world, 'approved-card-gets-the-email') === null,
          checkPasses('rejected-card-gets-no-email'),
        ),
        say: caro('Ahora no le llega la confirmación a nadie, tampoco a los que pagaron bien.'),
      },
      {
        id: 'charge-count',
        applies: answersWrong('charges-once'),
        say: vera(
          'Lo cobrado por el pedido 1042 no coincide. Tendría que ser un solo cobro, por el total.',
        ),
      },
      {
        id: 'after-the-fix',
        applies: all(emailIsRight, checkPasses('tests-pass'), hasNewTest, not(wasSeenFailing)),
        say: nico(
          'El arreglo está. ¿Y el test, lo viste fallar? Deshacé el arreglo un momento y fijate.',
        ),
      },
      {
        id: 'no-test-yet',
        applies: all(emailIsRight, not(hasNewTest)),
        say: nico('El arreglo está. Falta el test.'),
      },
      testChanged(emailIsRight),
    ]),
    hints: [
      'El test necesita un pago rechazado sin llamar a nadie. ¿Qué usa `payOrder` que no le llega de afuera?',
      "Es en `src/checkout/pay-order.ts`, y el test va al lado, en `pay-order.test.ts`. Las primeras líneas copialas de `discount.test.ts` y cambiá lo que importan: `sampleOrder` y `payOrder`. Una función también se pasa por parámetro: `function buy(item: Item, ask = askBank)`, y adentro `ask(item)`. En el test: `buy(sampleItem, () => 'no')`.",
      "Primero `payOrder(order: Order, charge = chargeCard)` y adentro `charge(order)`. El test: `expect(payOrder(sampleOrder, () => 'rejected').emails).toEqual([])`. Miralo fallar. Después, el arreglo: el mail sale solo si `payment === 'paid'`. El test decide qué contesta el proveedor, y por eso no hace falta la red.",
    ],
    closing: ({ world }) => [
      testsFakeTheNetwork(world.files)
        ? nico(
            'Anda. Una cosa: tu test sabe que el proveedor dice `declined`. Si cambian esa palabra, se cae un test de mails.',
          )
        : caro('Probé con una tarjeta sin fondos y no llegó nada. Le aviso al cliente.'),
      ...(testsSwapTheNetwork(world.files) &&
      !testsFakeTheNetwork(world.files) &&
      !payTakesTheProvider(world.files)
        ? [
            nico(
              '`payOrder` sigue decidiendo sola a quién llamar, y tu test le cambia la red por afuera. Cuando haya otro proveedor, hay que abrirla.',
            ),
          ]
        : []),
    ],
  },
  closing: [
    nico(
      'Dos veces lo mismo: una función que averiguaba sola algo que el test necesitaba elegir. La hora, y a quién llamar.',
    ),
    nico('Y el formato quedó como estaba. Mañana hay envíos nuevos.'),
  ],
  estimatedMinutes: 24,
};

export const act2Desks: Readonly<Record<string, MissionDesk>> = {
  'M2.1': {
    places: [
      { hint: 2, file: RULE, find: 'today' },
      { hint: 3, file: RULE, find: 'toISOString' },
    ],
  },
  'M2.2': {
    checks: [
      'coupon-works-on-sunday-night',
      'coupon-ends-at-midnight',
      'other-coupons-are-unchanged',
      'test-seen-failing-then-passing',
      'tests-pass-any-day',
    ],
    places: ({ red }) =>
      red
        ? [
            { hint: 2, file: 'src/dates/store-day.ts', find: 'function storeDay' },
            { hint: 3, file: RULE, find: 'const today' },
          ]
        : [
            { hint: 2, file: RULE, find: 'function couponDiscount' },
            { hint: 2, file: RULE_TEST },
          ],
    solution: { id: 'act2/incident/default-parameter', redFirst: true },
  },
  'M2.3': {
    checks: [
      'price-on-friday',
      'price-on-the-last-night',
      'price-does-not-read-the-clock',
      'cart-is-unchanged',
      'tests-pass-any-day',
    ],
    places: [
      { hint: 2, file: PRICE_AT, find: 'function priceAt' },
      { hint: 3, file: RULE, find: 'function couponDiscount' },
    ],
    solution: { id: 'act2/request/on-default-parameter' },
  },
  'M2.4': {
    pullRequest: {
      id: 'act2/pr',
      number: 12,
      title: 'Pasar el formato de precios como parámetro',
      author: 'nico',
      description:
        'Una pull request, o PR, es un cambio que alguien propone: vos decidís si entra (mergear) o no (cerrar). Se prueba en dos copias de la versión del equipo. Tu proyecto no se toca.',
      question: 'm24-predict',
      request: 'El recibo de Vera',
      outcome: 'Menos archivos en la que no la tiene: 2 contra 3.',
      conclusion: [
        '- **Con la pull request:** El pago recibe el formato, no lo usa y se lo pasa al mail.',
        '- **Sin la pull request:** El mail importa el formato y listo.',
      ].join('\n'),
    },
  },
  'M2.challenge': {
    checks: [
      'rejected-card-gets-no-email',
      'approved-card-gets-the-email',
      'charges-once',
      'test-seen-failing-then-passing',
    ],
    places: [
      { hint: 2, file: PAY, find: 'function payOrder' },
      { hint: 2, file: RULE_TEST },
    ],
    solution: { id: 'act2/challenge/default-parameter', redFirst: true },
  },
};
