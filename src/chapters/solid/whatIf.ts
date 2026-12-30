/**
 * «¿Y si mañana Ventas sube el tope a $ 8.000?»: the same change on the version that was approved
 * and on one that copies, both really run (`raiseTheCap` in reference/solid). It is seen in the pull
 * request, once it is approved. The words are the script's.
 */
import { ANA_CART, ORDERS } from '../../../reference/solid/checks/act1-store.ts';
import type { JudgeRequest, Judgement, RaisedCap } from './judge/types';
import { solution, type SolutionId, type StepId } from './project';
import { pesos } from './texts';

export interface WhatIfColumn {
  title: string;
  /** The line that somebody changes: `api/src/checkout/create-order.ts`, 5. */
  file: string;
  line: number;
  before: string;
  after: string;
  /** What the store says then. */
  says: readonly { label: string; value: string }[];
  note: string;
  isRight: boolean;
}

export interface WhatIf {
  question: string;
  /** On whose purchase it was tried. */
  about: string;
  columns: readonly WhatIfColumn[];
}

/** The version that is put beside the player's. */
const VERSUS: Readonly<Record<StepId, SolutionId>> = {
  'act1/cart': 'act1/cart/copied-cap',
  'act1/challenge': 'act1/challenge/date-condition',
};
/** A step that may be done before anybody asks for it. */
const AHEAD: Readonly<Record<StepId, StepId>> = { 'act1/invoice': 'act1/challenge' };

/** What the CI asks of a version, besides the checks of its step. */
export function alsoAsked(step: StepId | null): Pick<JudgeRequest, 'ahead' | 'whatIf'> {
  const versus = VERSUS[step ?? ''];
  const ahead = AHEAD[step ?? ''];
  return {
    ...(versus ? { whatIf: { versus: solution(versus) } } : {}),
    ...(ahead ? { ahead } : {}),
  };
}

const RAISED = 42_000;
/** The checkout is changed, and the cart does not hear of it. */
const isForgotten = ({ cart, charge }: RaisedCap) => charge === RAISED && cart !== RAISED;

/** What a version that was sent back would have done, if it is a copy that gives this. */
export const forgottenIn = ({ whatIf }: Judgement): RaisedCap | null =>
  whatIf?.own.find(isForgotten) ?? null;

export function whatIfOf(
  step: StepId | null,
  { whatIf }: Judgement,
  /** From the player's first version, if it was sent back. */
  sentBack: RaisedCap | null,
): WhatIf | null {
  if (!whatIf) return null;
  const { lines, couponCode, customer } = ANA_CART;
  const what = lines.map(({ quantity, name }) => `${quantity} ${name}`).join(' y ');
  const question = '¿Y si mañana Ventas sube el tope a $ 8.000?';
  const column = (
    { file, line, before, after }: RaisedCap,
    rest: Pick<WhatIfColumn, 'title' | 'says' | 'note' | 'isRight'>,
  ): WhatIfColumn => ({ file: `api/${file}`, line, before, after, ...rest });

  if (step === 'act1/cart') {
    const own = whatIf.own.find(({ cart, charge }) => cart === RAISED && charge === RAISED);
    const other = sentBack ?? whatIf.versus.find(isForgotten);
    if (!own || !other) return null;
    const says = ({ cart, charge }: RaisedCap) => [
      { label: 'El carrito dice', value: pesos(cart) },
      { label: 'Se cobran', value: pesos(charge) },
    ];
    return {
      question,
      about: `Con el carrito de ${customer.name}: ${what}, ${couponCode}. Cambiamos una sola línea en cada versión y las corrimos.`,
      columns: [
        column(own, {
          title: 'Tu versión',
          says: says(own),
          note: 'Un cambio, y todos dicen lo mismo.',
          isRight: true,
        }),
        column(other, {
          title: sentBack ? 'Tu primera versión' : 'Con el tope copiado',
          says: says(other),
          note: 'Se cambió el del checkout y nadie se acordó del carrito. Otro ticket.',
          isRight: false,
        }),
      ],
    };
  }

  const { discount, total } = ORDERS.ana;
  const own = whatIf.own.find((one) => one.charge === RAISED && one.invoice === discount);
  const other = whatIf.versus.find((one) => one.charge === RAISED && one.invoice !== discount);
  if (!own || !other) return null;
  const says = ({ invoice }: RaisedCap) => [
    { label: 'Descuento', value: pesos(invoice) },
    { label: 'Total', value: pesos(total) },
  ];
  return {
    question,
    about: `Con la factura de ${customer.name}, que ya pagó ${pesos(total)} por ${pesos(total + discount)} en productos. Cambiamos una sola línea en cada versión y las corrimos.`,
    columns: [
      column(own, {
        title: 'Tu versión',
        says: says(own),
        note: 'Lo que se cobró no cambia.',
        isRight: true,
      }),
      column(other, {
        title: 'Con una condición por fecha',
        says: says(other),
        note: 'Otra factura que no suma, y otra fecha para agregar.',
        isRight: false,
      }),
    ],
  };
}
