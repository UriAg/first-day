/**
 * A chapter only for the desktop's tests: one act with a repair, a pull request and a challenge, and
 * another one after it. The texts are not the script's.
 */
import type { ExtraLine, SolidContent } from '../content';
import { all } from '../../../engine';
import { deployed, lineHolds, stepPasses } from '../conditions';
import type { Reviewer } from '../publishing';
import { createWorld } from '../world';

const nico = (text: string) => ({ from: 'nico', text });
const caro = (text: string) => ({ from: 'caro', text });
const now = '2027-01-14T09:05:00Z';

/** What a mission asks besides its step. A real one looks at what the code answers. */
const NO_NEW_ESCAPES: ExtraLine = {
  id: 'no-escapes',
  label: 'El compilador mira `todo`',
  holds: ({ escapes }) => escapes.length === 0,
};

export const fixture: SolidContent = {
  chapter: {
    slug: 'solid',
    title: 'SOLID',
    clock: (world) => world.now,
    acts: [
      {
        id: 'act1',
        title: 'Acto 1: De prueba',
        initialState: () => createWorld('act1', { now }),
        transition: [],
        manual: ['what-is-solid'],
        mapStart: ['names', 'rule', 'owners'],
        estimatedMinutes: 1,
        missions: [
          {
            id: 'M1.1',
            title: 'Que digan lo mismo',
            type: 'repair',
            effects: ['step:act1/cart'],
            trigger: [nico('Hacé que digan lo mismo.')],
            goal: 'Que el carrito diga el mismo total que se cobra.',
            complete: all(stepPasses('act1/cart'), lineHolds(NO_NEW_ESCAPES)),
            hints: ['Una idea.', 'Un lugar.', 'La solución.'],
            reactions: [
              {
                id: 'loop',
                once: 'mission',
                when: (event) => event.type === 'project.saved' && event.status === 'timeout',
                say: [nico('Tu código no terminaba nunca y lo corté.')],
              },
            ],
            closing: [caro('Ahora dicen lo mismo.')],
            manual: ['one-rule-many-copies'],
          },
          {
            id: 'M1.2',
            title: 'La PR de Nico',
            type: 'answer',
            effects: ['step:none'],
            trigger: [nico('Te dejé una pull request en el Proyecto.')],
            goal: 'Leé la pull request y decidí.',
            questions: [
              {
                id: 'predict',
                ask: [nico('El recibo, ¿en qué versión toca menos archivos?')],
                options: [
                  { id: 'with', text: 'En la que tiene la PR', correct: true, reply: [] },
                  { id: 'without', text: 'En la que no la tiene', correct: true, reply: [] },
                ],
              },
            ],
            complete: ({ missionEvents }) => missionEvents.some((e) => e.type === 'pr.compared'),
            hints: ['Una idea.'],
            closing: [nico('La cierro.')],
          },
        ],
        challenge: {
          id: 'M1.challenge',
          title: 'La factura',
          type: 'challenge',
          effects: ['step:act1/challenge'],
          trigger: [{ from: 'vera', text: 'Falta el descuento en la factura.' }],
          goal: 'Que la factura diga el descuento.',
          complete: stepPasses('act1/challenge'),
          hints: ['Una idea.', 'Un lugar.', 'La solución.'],
          closing: [{ from: 'vera', text: 'Gracias.' }],
        },
        closing: [nico('Por hoy está.')],
      },
      {
        id: 'act2',
        title: 'Acto 2: Otro día',
        intro: 'El lunes siguiente',
        initialState: () => createWorld('act2', { now: '2027-01-18T10:00:00Z' }),
        transition: [],
        mapStart: ['names'],
        estimatedMinutes: 1,
        missions: [
          {
            id: 'M2.1',
            title: 'A las nueve',
            type: 'repair',
            effects: ['step:act2/incident', 'orders:sunday-22-00'],
            trigger: [caro('Dejó de andar a las 21.')],
            goal: 'Un test que falle, y el arreglo.',
            complete: stepPasses('act2/incident'),
            hints: ['La solución.'],
            closing: [caro('Listo.')],
          },
        ],
        closing: [],
      },
    ],
  },
  lead: 'marina',
  pages: {
    act1: [
      { path: '/carrito/ana', kind: 'cart', sample: 'ana-cart', label: 'Carrito de Ana' },
      {
        path: '/carrito/ana/compra',
        kind: 'order',
        sample: 'ana-cart',
        label: 'Comprarlo',
        only: 'local',
        isUnlisted: true,
      },
      { path: '/admin/facturas', kind: 'invoices', label: 'Facturas' },
    ],
  },
  attachments: {
    cart: {
      name: 'carrito.png',
      alt: 'El carrito dice $ 40.000.',
      address: 'lumen.example',
      view: {
        kind: 'cart',
        customer: 'Ana Ríos',
        lines: [{ name: 'Lámpara', quantity: 2, price: 25000 }],
        coupon: 'VERANO20',
        subtotal: 50000,
        discount: 10000,
        total: 40000,
      },
    },
  },
  desks: {
    'M1.1': {
      checks: ['cart-equals-charge', 'charge-keeps-the-cap', 'cart-adds-up'],
      extra: [NO_NEW_ESCAPES],
      places: [{ hint: 2, file: 'src/checkout/create-order.ts', find: 'Math.min' }],
      solution: { id: 'act1/cart/shared-rule' },
      cost: (touched) => `Tocaste ${touched} de 9.`,
    },
    'M1.2': {
      pullRequest: {
        id: 'act2/pr',
        number: 12,
        title: 'Pasar el formato de precios como parámetro',
        author: 'nico',
        description: 'Se prueba en **dos copias** de la versión del equipo.',
        question: 'predict',
        request: 'El recibo de Vera',
        outcome: 'Menos archivos en la que no la tiene: 2 contra 3.',
        conclusion: 'El mail importa el formato y listo.',
      },
    },
    'M2.1': { solution: { id: 'act2/incident/default-parameter', redFirst: true } },
  },
  layouts: {},
  stepApps: {},
  end: 'Terminaste.',
};

/**
 * The first mission again, closed by a review: changes while the cart is wrong, then a question in
 * the pull request, another one in the chat, and the approval.
 */
const review: Reviewer = ({ judged, said, answers }) => {
  if (!judged.passes) {
    const text = said.includes('wrong') ? 'Sigue igual.' : 'Falta el tope.\n\nMiralo de nuevo.';
    const notes = [{ id: 'wrong', file: 'src/cart/cart-summary.ts', line: 2, text }];
    return { kind: 'changes', summary: 'Todavía no.', notes };
  }
  const approved = { kind: 'approved', summary: 'Aprobada.' } as const;
  if (answers['why'] !== undefined) return approved;
  return {
    kind: 'question',
    id: 'why',
    summary: '¿Por qué no copiarla?',
    options: [
      { id: 'long', text: 'Es más largo', reply: '¿Y si cambia?' },
      { id: 'two', text: 'Son dos lugares', correct: true, reply: 'Eso.' },
    ],
    then: { kind: 'question', id: 'chat', summary: 'Una más, por la Charla.', then: approved },
  };
};

const [first, ...others] = fixture.chapter.acts;
const [repair, ...rest] = first?.missions ?? [];
if (!first || !repair) throw new Error('The fixture has no first mission');

export const published: SolidContent = {
  ...fixture,
  chapter: {
    ...fixture.chapter,
    acts: [
      {
        ...first,
        missions: [
          {
            ...repair,
            trigger: [{ ...caro('Mirá la captura.'), to: 'tickets', attachment: 'cart' }],
            complete: deployed(),
            questions: [
              {
                id: 'chat',
                ask: [{ from: 'marina', text: '¿Quién pide ese cambio?' }],
                askWhen: ({ missionEvents }) =>
                  missionEvents.some((e) => e.type === 'review.asked' && e.where === 'chat'),
                options: [
                  { id: 'sales', text: 'Ventas', correct: true, reply: [] },
                  { id: 'nobody', text: 'Nadie', reply: [] },
                ],
              },
            ],
          },
          ...rest,
        ],
      },
      ...others,
    ],
  },
  desks: {
    ...fixture.desks,
    'M1.1': { review, commitExample: 'api: el carrito', solution: { id: 'act1/cart/shared-rule' } },
  },
};
