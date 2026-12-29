/** Act 4, "Pagado, pero no" (script, section 6). */
import { all, answered, any } from '../../../engine';
import { ACT_CARDS } from '../actCards';
import {
  answerOf,
  answersWrong,
  checkPasses,
  lineHolds,
  onlyFails,
  reasonOf,
  rowOf,
  stepPasses,
  verdictOf,
  type SolidCondition,
} from '../conditions';
import type { ExtraLine, MissionDesk, SolidAct } from '../content';
import type { LumenProjectEvent } from '../events';
import { afterSave } from '../reactions';
import { newTests, refundIsInTheButton, refundIsPromised } from '../readings';
import { manualBefore } from '../texts';
import { createWorld, touchedFiles, type SolidWorld } from '../world';
import { at, caro, nico, vera } from './people';

const CONTRACT = 'src/payments/payment.ts';
const CARDS = 'src/payments/card-provider.ts';
const QR = 'src/payments/qr-provider.ts';
const PAY = 'src/checkout/pay-order.ts';
const PAY_TEST = 'src/checkout/pay-order.test.ts';
const CANCEL = 'src/checkout/cancel-order.ts';
const SHARED_TESTS = 'src/payments/provider-tests.ts';
const PROVIDERS_TEST = 'src/payments/providers.test.ts';

/** M4.2's planted providers use this word, so the player's has to be the same. */
const OUR_WORD: ExtraLine = {
  id: 'other-word',
  label: 'La respuesta nueva se llama `pending`',
  holds: ({ orders }) =>
    orders
      .find(({ id }) => id === 'qr-pending')
      ?.rows.some(({ id, facts }) => id === 'payment' && facts['payment'] === 'pending') === true,
};
/** A third answer, with a name of the player's. The provider's own word has its reaction. */
const isOtherWord = (payment: unknown): boolean =>
  typeof payment === 'string' &&
  /^[a-z][\w-]*$/.test(payment) &&
  !['paid', 'rejected', 'pending', 'undefined', 'null'].includes(payment);

const pendingIsDone = all(stepPasses('act4/pending'), lineHolds(OUR_WORD));

/** What the player's code did with a QR that nobody paid yet, or with one that expired. */
const left =
  (order: string, state: string): SolidCondition =>
  ({ world }) =>
    rowOf(world, order, 'payment')?.facts['state'] === state;

const firedHere =
  (id: string): SolidCondition =>
  ({ fired, mission }) =>
    fired.includes(`${mission ?? ''}:${id}`);

/** Every test passed with a QR provider that lies: nobody noticed. */
const fooled =
  (check: string): SolidCondition =>
  ({ world }) =>
    reasonOf(world, check)?.startsWith('every test passes') === true;
const byPaid = fooled('catches-pending-as-paid');
const byRejected = fooled('catches-pending-as-rejected');
const hasNewTest: SolidCondition = ({ world }) => newTests(world).length > 0;

/** The test that fails with the good providers, with its group: `"cards says pending…" fails with…`. */
const failsWithTheGood =
  (like: RegExp): SolidCondition =>
  ({ world }) =>
    like.test(reasonOf(world, 'accepts-the-good-providers') ?? '');

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const field = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, name) : undefined;

/** What the code said when it broke: `No refund for 1042`. */
function brokeWith(world: SolidWorld, check: string): string | null {
  const [, message = null] =
    /^it breaks: (?:Error: )?(.+)/.exec(verdictOf(world, check)?.reason ?? '') ?? [];
  return message;
}

export const act4: SolidAct = {
  id: 'act4',
  ...ACT_CARDS.act4,
  intro: 'La semana siguiente',
  premise: 'Lunes. Lumen suma el pago con QR, con otro proveedor. El módulo está a medio escribir.',
  recap: [
    nico(
      '¡Hola! Soy Nico, del equipo API de Lumen, una tienda online. Hasta ahora cobrábamos solo con tarjeta: `paid` o `rejected`.',
    ),
    nico(
      'Caro es de Soporte. Vera, de Administración, mira que la plata que decimos que entró haya entrado.',
    ),
  ],
  initialState: () => createWorld('act4', { now: at('2027-01-25', '10:00') }),
  transition: [],
  manual: manualBefore(4),
  mapStart: ['names', 'rule', 'owners', 'outside'],
  missions: [
    {
      id: 'M4.1',
      title: 'Otro que cobra',
      type: 'repair',
      effects: [
        'step:act4/pending',
        'orders:card-approved,card-declined,qr-credited,qr-pending,qr-expired',
      ],
      trigger: [
        nico(
          'Desde hoy se paga también con QR, con otro proveedor. En `src/payments/qr-provider.ts` ya está la llamada, y nadie lee la respuesta.',
        ),
        nico('Lo que contesta está en la Wiki, en «Proveedores de pago».'),
      ],
      goal: 'Que el pago con QR lea cada respuesta del proveedor, y que el pedido quede como corresponde en cada caso.',
      manualOnOpen: ['contract'],
      questions: [
        {
          id: 'm41-who',
          ask: [
            nico('Si con el QR sin pagar hubiéramos contestado `paid`, ¿quién se daba cuenta?'),
          ],
          gate: pendingIsDone,
          askWhenOpen: true,
          // Whoever lived it does not need to be asked.
          skip: any(firedHere('no-money'), firedHere('no-order')),
          options: [
            {
              id: 'vera',
              text: 'Vera, cuando falte la plata',
              correct: true,
              reply: [
                nico(
                  'Sí, y ya con el paquete en la calle. Para el compilador, `paid` era una respuesta posible.',
                ),
              ],
            },
            {
              id: 'compiler',
              text: 'El compilador, al guardar',
              reply: [
                nico(
                  '`paid` está en el tipo, así que lo acepta. ¿De dónde sacaría que todavía no pagaron?',
                ),
              ],
            },
            {
              id: 'tests',
              text: 'Los tests de los proveedores',
              reply: [
                nico(
                  'Abrí `provider-tests.ts`. Preguntan por el pago que entró y por el que no va a entrar. ¿Y el del medio?',
                ),
              ],
            },
          ],
        },
      ],
      complete: pendingIsDone,
      reactions: afterSave([
        {
          id: OUR_WORD.id,
          applies: ({ world }) =>
            isOtherWord(rowOf(world, 'qr-pending', 'payment')?.facts['payment']),
          say: nico(
            'Bien, una respuesta nueva. Una cosa: la web ya la espera con el nombre `pending`. ¿Se lo cambiás?',
          ),
        },
        {
          id: 'no-money',
          applies: all(answersWrong('pending-is-not-paid'), left('qr-pending', 'preparing')),
          say: vera(
            'Salió el paquete de un pedido con QR, y en la cuenta no entró nada. ¿Quién dijo que estaba pago?',
          ),
        },
        {
          id: 'no-order',
          applies: all(answersWrong('pending-order-waits'), left('qr-pending', 'cancelled')),
          say: caro(
            'Un cliente pagó el QR a los diez minutos y el pedido ya estaba cancelado. Tenemos su plata y no tenemos pedido.',
          ),
        },
        {
          id: 'their-word',
          applies: answersWrong('pending-is-our-word'),
          say: nico(
            '`PENDING` es como lo dice el proveedor del QR. ¿Y si el próximo dice `IN_PROCESS`? Nuestro tipo tiene palabras nuestras, en minúscula.',
          ),
        },
        {
          id: 'payment-deaf',
          applies: all(onlyFails('pending-order-waits'), left('qr-pending', 'preparing')),
          say: nico(
            'El proveedor ya avisa que falta el pago, y el pedido salió igual. ¿Quién decide eso en el checkout?',
          ),
        },
        {
          id: 'expired-waits',
          applies: all(answersWrong('expired-is-rejected'), left('qr-expired', 'waiting')),
          say: caro('Hay un pedido esperando un QR que venció. Ese ya no se puede pagar.'),
        },
        {
          id: 'known-changed',
          applies: answersWrong('known-answers-are-right', ({ what }) => what.endsWith('card')),
          say: vera(
            'Un pago que antes salía bien ahora queda distinto. Fijate en los aprobados y los rechazados.',
          ),
        },
      ]),
      hints: [
        'El proveedor contesta tres cosas, y nuestro tipo tiene dos palabras. ¿Qué tiene que pasar con el pedido mientras el cliente no pagó?',
        "Son tres archivos: la lista de respuestas en `src/payments/payment.ts`, la traducción en `qr-provider.ts` y la decisión en `src/checkout/pay-order.ts`. Traducir palabras ajenas se ve así: `if (reply.light === 'AMBER') return 'slow';`. Un pedido ya puede estar `waiting`.",
        "Agregá `'pending'` a `ChargeStatus`. En el QR: `CREDITED` es `paid`, `PENDING` es `pending` y lo demás, `rejected`. En `payOrder`: `if (payment === 'pending') return { payment, state: 'waiting', emails: [] };`. Así el pedido ni sale sin plata ni se cancela antes de tiempo.",
      ],
      closing: (ctx) =>
        answered<SolidWorld, LumenProjectEvent>('m41-who')(ctx)
          ? []
          : [nico('Ahora espera. Fijate que, con la respuesta equivocada, compilaba igual.')],
      manual: ['your-word-or-theirs'],
    },
    {
      id: 'M4.2',
      title: 'Las mismas preguntas',
      type: 'verify',
      effects: ['step:act4/shared-tests'],
      trigger: [
        nico(
          '`src/payments/provider-tests.ts` les hace las mismas preguntas a los dos proveedores. Falta la del que todavía no pagó.',
        ),
        nico(
          'Cuando la tengas, la voy a correr contra dos QR mentirosos: uno dice `paid` antes de tiempo y otro, `rejected`.',
        ),
      ],
      goal: 'Agregá la prueba que falta: tiene que pasar con los proveedores buenos y fallar con los dos que mienten.',
      manualOnOpen: ['same-tests-two-providers'],
      complete: stepPasses('act4/shared-tests'),
      reactions: afterSave([
        {
          id: 'cards-asked-too',
          applies: all(
            hasNewTest,
            failsWithTheGood(/^"cards (?!says paid when|says rejected when)/),
          ),
          say: nico(
            'Tu prueba también se la hace a las tarjetas, y ellas no tienen un «todavía no pagó». ¿Cómo la salteás cuando no hay dato?',
          ),
        },
        {
          id: 'good-one-fails',
          applies: all(
            hasNewTest,
            failsWithTheGood(/^"(?!cards |QR says paid when).* with AssertionError/s),
          ),
          say: nico(
            'Tu prueba falla con el QR bueno. ¿Qué tiene que contestar mientras nadie pagó?',
          ),
        },
        {
          id: 'not-asked',
          applies: all(byPaid, byRejected, hasNewTest, ({ world }) => {
            const touched = touchedFiles(world);
            return touched.includes(SHARED_TESTS) && !touched.includes(PROVIDERS_TEST);
          }),
          say: nico(
            'Tu prueba no llega a preguntarle nada al QR. Falta decir qué contesta él, en `providers.test.ts`.',
          ),
        },
        {
          id: 'both-pass',
          applies: all(byPaid, byRejected, hasNewTest),
          say: nico(
            'Los dos mentirosos pasaron tu prueba. Llama al proveedor, ¿y después qué mira?',
          ),
        },
        {
          id: 'one-passes',
          applies: all(byRejected, checkPasses('catches-pending-as-paid')),
          say: nico('El que dice `paid` cayó. El que dice `rejected` pasó: tampoco es `paid`.'),
        },
        {
          id: 'other-passes',
          applies: all(byPaid, checkPasses('catches-pending-as-rejected')),
          say: nico('El que dice `rejected` cayó. El que dice `paid` pasó tu prueba.'),
        },
        {
          id: 'nothing-yet',
          applies: all(byPaid, byRejected, checkPasses('tests-pass')),
          say: nico('Está todo verde, y los dos mentirosos también pasan. Falta tu pregunta.'),
        },
      ]),
      hints: [
        'Mirá las dos pruebas que ya están: cada una le da al proveedor una respuesta y espera una palabra. ¿Cuál es la tercera?',
        'En `src/payments/provider-tests.ts`, `Replies` tiene lo que contesta cada proveedor. La tarjeta no tiene una respuesta para este caso, así que el campo puede faltar: `interface Trip { city: string; hotel?: string }`. Y una prueba puede registrarse solo si hay dato: `const { hotel } = trip;` y abajo `if (hotel) { test(…) }`. Lo que contesta cada proveedor se pasa en `providers.test.ts`.',
        "Agregá `waiting?: Reply` a `Replies`. Después de las dos pruebas, `const { waiting } = replies;` y, adentro de `if (waiting) { … }`, una tercera igual a las otras: `create(() => waiting)`, y espera `'pending'`. En `providers.test.ts`, para el QR, `waiting: { state: 'PENDING' }`. Tiene que esperar la palabra exacta: «que no sea `paid`» deja pasar al que rechaza.",
      ],
      closing: ({ world }) => [
        newTests(world).some(({ file }) => file === SHARED_TESTS)
          ? nico('Cayeron los dos. El próximo proveedor que sumemos pasa por las mismas preguntas.')
          : nico(
              'Cayeron los dos. Tu prueba le pregunta solo al QR: el próximo proveedor que sumemos no pasa por ella.',
            ),
      ],
      manual: ['lsp'],
    },
  ],
  challenge: {
    id: 'M4.challenge',
    title: 'El botón de cancelar',
    type: 'challenge',
    effects: ['step:act4/challenge', 'orders:cancelled-card,cancelled-qr'],
    trigger: [
      vera(
        'Cada pedido que cancelan me llega a mí y devuelvo la plata a mano, uno por uno. Las de tarjeta tendrían que devolverse solas.',
      ),
      nico('El botón llama a `cancelOrder`. Cómo devuelve cada proveedor está en la Wiki.'),
    ],
    goal: 'Que cancelar devuelva sola la plata de las tarjetas, y que los pedidos con QR queden en la lista de Vera.',
    complete: stepPasses('act4/challenge'),
    reactions: [
      {
        // The only one of the course that speaks with a compiler error: that error is the lesson.
        id: 'test-must-refund',
        once: 'mission',
        when: (event, { world: { judged } }) =>
          event.type === 'project.saved' &&
          judged?.status === 'done' &&
          judged.errors.some(
            ({ file, message }) => file === PAY_TEST && /\brefund\b/.test(message),
          ),
        say: [
          nico(
            'Mirá quién se quejó: un test de cobrar, que nunca devuelve nada. ¿Por qué tiene que saber de devoluciones?',
          ),
        ],
      },
      ...afterSave([
        {
          id: 'button-fails',
          applies: ({ world }) => brokeWith(world, 'qr-goes-to-administration') !== null,
          say: caro('Toco cancelar en un pedido con QR y me sale un error. El pedido sigue ahí.'),
        },
        {
          id: 'card-breaks',
          applies: ({ world }) => brokeWith(world, 'card-is-refunded') !== null,
          say: ({ world }) =>
            caro(
              `Toco cancelar en un pedido con tarjeta y me sale un error: «${brokeWith(world, 'card-is-refunded')}».`,
            ),
        },
        {
          id: 'nobody-refunds',
          applies: answersWrong(
            'qr-goes-to-administration',
            ({ got }) => field(got, 'listed') === 0,
          ),
          say: vera(
            'Un cliente de QR dice que le prometimos la plata. No la devolvió nadie, y en mi lista no está.',
          ),
        },
        {
          id: 'only-said',
          applies: answersWrong(
            'card-is-refunded',
            ({ what, got }) =>
              what === 'calls' && !listOf(got).some((call) => field(call, 'amount') === 54500),
          ),
          say: vera(
            'La pantalla dice que se devolvió, y el proveedor de tarjetas no tiene ninguna devolución de $ 54.500.',
          ),
        },
        {
          id: 'still-by-hand',
          applies: all(
            ({ world }) => touchedFiles(world).length > 0,
            ({ world }) =>
              Number(field(answerOf(world, 'card-is-refunded')?.got, 'listed') ?? 0) > 0,
          ),
          say: vera('Las de tarjeta me siguen llegando para devolver a mano.'),
        },
      ]),
    ],
    hints: [
      'Uno de los dos proveedores no puede devolver plata. ¿Tiene sentido que el tipo que comparten diga que sí?',
      "Es en `src/checkout/cancel-order.ts`, y la llamada va en `src/payments/card-provider.ts`. Una función que solo tiene un proveedor puede vivir suelta en su archivo: `export function lockRoom(call: Call, room: Room): void { call('https://hotel.example/locks', { room: room.id }); }`. La dirección y los datos están en la Wiki.",
      "Una posible: `refundCard(post, order)` en `card-provider.ts`, que llama a `https://cards.example/refunds` con `order` y `amount`. En `cancelOrder`, si `method === 'card'`, la usás con `httpPost` y devolvés `refunded: order.total` y la lista vacía. El QR sigue como estaba. `PaymentProvider` tampoco cambia: si le sumaste `refund`, sacalo de ahí y de los dos proveedores. El que cobra no necesita saber devolver.",
    ],
    closing: ({ world }) => [
      vera('Me quedaron solo los de QR. Eso lo hago en cinco minutos.'),
      ...(refundIsPromised(world.files)
        ? [
            nico(
              'Ojo: tu tipo dice que el QR sabe devolver, y no sabe. El próximo que lo lea se lo va a creer.',
            ),
          ]
        : refundIsInTheButton(world.files)
          ? [
              nico(
                'La llamada para devolver quedó adentro de `cancelOrder`. Todo lo demás del proveedor de tarjetas está en `card-provider.ts`: el que lo cambie no la va a ver.',
              ),
            ]
          : []),
    ],
    manual: ['isp'],
  },
  closing: [
    nico(
      'El compilador revisó los tipos y estaban bien. Que `paid` quiera decir «la plata entró» lo revisan los tests, y nosotros.',
    ),
  ],
  estimatedMinutes: 22,
};

export const act4Desks: Readonly<Record<string, MissionDesk>> = {
  'M4.1': {
    // The rest would give the design away: they come with the first save.
    checks: ['known-answers-are-right', 'expired-is-rejected'],
    extra: [OUR_WORD],
    places: [
      { hint: 2, file: CONTRACT, find: 'type ChargeStatus' },
      { hint: 2, file: QR, find: 'const reply' },
      { hint: 2, file: PAY, find: 'function payOrder' },
    ],
    solution: { id: 'act4/pending/third-answer' },
  },
  'M4.2': {
    checks: [
      'accepts-the-good-providers',
      'catches-pending-as-paid',
      'catches-pending-as-rejected',
    ],
    places: [
      { hint: 2, file: SHARED_TESTS, find: 'interface Replies' },
      { hint: 2, file: PROVIDERS_TEST, find: "testProvider('QR'" },
      { hint: 3, file: SHARED_TESTS, find: 'says rejected when' },
    ],
    solution: { id: 'act4/shared-tests/conditional-test' },
  },
  'M4.challenge': {
    checks: [
      'known-answers-are-right',
      'card-is-refunded',
      'qr-goes-to-administration',
      'cancelled',
    ],
    places: [
      { hint: 2, file: CANCEL, find: 'function cancelOrder' },
      { hint: 2, file: CARDS },
    ],
    solution: { id: 'act4/challenge/refund-apart' },
  },
};
