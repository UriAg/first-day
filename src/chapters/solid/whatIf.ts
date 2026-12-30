/**
 * «¿Y si mañana Ventas…?»: the next request, on the version that was approved and on another one,
 * both really run (`raiseTheCap` and `addASalesLine` in reference/solid). It is seen in the pull
 * request, once it is approved. The words are the script's, and each one says what was run.
 */
import { ANA_CART, ORDERS } from '../../../reference/solid/checks/act1-store.ts';
import type { JudgeRequest, Judgement, LineEdit, Tried } from './judge/types';
import { solution, type StepId } from './project';
import type { Project } from '../../simulators/typescript/project';
import { pesos, plural } from './texts';

export interface WhatIfColumn {
  title: string;
  /** The lines that somebody changes, with the paths of the repo. */
  edits: readonly LineEdit[];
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

/** A version of the player's that was sent back, and that the next request would have hurt. */
export interface SentBack {
  tried: Tried;
  /** Why it was sent back: `date-chooses`. */
  reason: string;
  /** It was the first one that the reviewer read in the mission. */
  isFirst: boolean;
}

/** A step that may be done before anybody asks for it. */
const AHEAD: Readonly<Record<StepId, StepId>> = { 'act1/invoice': 'act1/challenge' };

/** What the CI asks of a version, besides the checks of its step. */
export function alsoAsked(
  step: StepId | null,
  /** The project when the mission began. */
  before: Project,
): Pick<JudgeRequest, 'ahead' | 'whatIf'> {
  const ahead = AHEAD[step ?? ''];
  const whatIf = {
    'act1/cart': { what: 'cap' as const, versus: solution('act1/cart/copied-cap') },
    'act1/invoice': { what: 'line' as const, versus: solution('act1/invoice/flag') },
    'act1/challenge': { what: 'cap' as const, versus: before },
  }[step ?? ''];
  return { ...(whatIf ? { whatIf } : {}), ...(ahead ? { ahead } : {}) };
}

const PAID = ORDERS.ana.discount;

/** Somebody reads one thing where they had to read another. */
const isHurt = (step: StepId | null, { cart, charge, invoice, inInvoice }: Tried): boolean =>
  step === 'act1/cart'
    ? cart !== charge
    : step === 'act1/invoice'
      ? inInvoice === true
      : invoice !== PAID;

const isWell = (step: StepId | null, tried: Tried): boolean =>
  !isHurt(step, tried) && (step !== 'act1/invoice' || tried.inEmail === true);

/** What a version that was sent back would have done. */
export function sentBackBy(
  step: StepId | null,
  { whatIf, remarks }: Judgement,
  isFirst: boolean,
): SentBack | null {
  const [remark] = remarks;
  const tried = whatIf?.own;
  return remark && tried && isHurt(step, tried) ? { tried, reason: remark.reason, isFirst } : null;
}

export function whatIfOf(
  step: StepId | null,
  { whatIf }: Judgement,
  sentBack: SentBack | null,
): WhatIf | null {
  const own = whatIf?.own;
  const other = sentBack?.tried ?? whatIf?.versus;
  if (!own || !other || !isWell(step, own) || !isHurt(step, other)) return null;
  const inRepo = ({ edits }: Tried) => edits.map((one) => ({ ...one, file: `api/${one.file}` }));
  const theirs =
    sentBack && (sentBack.isFirst ? 'Tu primera versión' : 'Una versión tuya de antes');
  const lines =
    other.edits.length + own.edits.length > 2 ? 'las líneas que hacían falta' : 'una línea';

  if (step === 'act1/invoice') {
    const says = ({ inEmail, inInvoice }: Tried) => [
      { label: 'El mail', value: inEmail ? 'La dice' : 'No la dice' },
      { label: 'La factura', value: inInvoice ? 'También la dice' : 'Sigue igual' },
    ];
    return {
      question: '¿Y si mañana Ventas suma una línea al mail?',
      about:
        'Piden «Invitá a alguien y ganan los dos.», abajo de «¡Ahorraste…!». La escribimos ahí en cada versión, sin tocar nada más, y las corrimos.',
      columns: [
        {
          title: 'Tu versión',
          edits: inRepo(own),
          says: says(own),
          note: 'La factura no se entera.',
          isRight: true,
        },
        {
          title: theirs ?? 'Con un `if` en la función compartida',
          edits: inRepo(other),
          says: says(other),
          note: 'Salió en las facturas. Hacía falta acordarse de otra condición.',
          isRight: false,
        },
      ],
    };
  }

  const question = '¿Y si mañana Ventas sube el tope a $ 8.000?';
  const { customer, couponCode } = ANA_CART;
  if (step === 'act1/cart') {
    const says = ({ cart = 0, charge = 0 }: Tried) => [
      { label: 'El carrito dice', value: pesos(cart) },
      { label: 'Se cobran', value: pesos(charge) },
    ];
    const what = ANA_CART.lines.map((line) => plural(line.quantity, line.name)).join(' y ');
    return {
      question,
      about: `En cada versión cambiamos ${lines} para que se cobre bien, y las corrimos con el carrito de ${customer.name}: ${what}, ${couponCode}.`,
      columns: [
        {
          title: 'Tu versión',
          edits: inRepo(own),
          says: says(own),
          note: 'El carrito y el cobro dicen lo mismo.',
          isRight: true,
        },
        {
          title: theirs ?? 'Con el tope copiado en el carrito',
          edits: inRepo(other),
          says: says(other),
          note: 'El cobro cambió y nadie se acordó del carrito. Otro ticket.',
          isRight: false,
        },
      ],
    };
  }

  const { discount, total } = ORDERS.ana;
  const says = ({ invoice = 0 }: Tried) => [
    { label: 'Descuento', value: pesos(invoice) },
    { label: 'Total', value: pesos(total) },
  ];
  return {
    question,
    about: `La factura de ${customer.name}, que ya pagó ${pesos(total)} por ${pesos(total + discount)} en productos. En cada versión cambiamos ${lines} para que se cobre bien, y las corrimos.`,
    columns: [
      {
        title: 'Tu versión',
        edits: inRepo(own),
        says: says(own),
        note: 'Lo que se cobró no cambia.',
        isRight: true,
      },
      {
        title: theirs ?? 'Como estaba antes de este ticket',
        edits: inRepo(other),
        says: says(other),
        note:
          sentBack?.reason === 'date-chooses'
            ? 'Otra factura que no suma. Faltó agregar una fecha.'
            : 'Otra factura que no suma.',
        isRight: false,
      },
    ],
  };
}
