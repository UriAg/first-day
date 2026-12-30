/**
 * How Marina reviews, for every mission whose step has its words in
 * `reference/solid/checks/comments.ts`: first what does not work yet, and then the design, with one
 * remark at a time. What she says when she approves names only what is in the player's code.
 */
import { CHANGES, commentFor, NOT_YET } from '../../../../reference/solid/checks/comments.ts';
import type { QuestionOption, ReviewNote } from '../../../simulators/workflow';
import type { Remark } from '../judge/types';
import type { ReviewContext, Reviewer } from '../publishing';
import { explainReason } from '../texts';

/** For whoever got it right at once: whoever was sent back already lived the reason. */
export interface ReviewQuestion {
  id: string;
  ask: string;
  options: readonly QuestionOption[];
}

/** By how many times that remark was already made in the mission. */
const SUMMARIES = [
  'Te dejé un comentario en la línea.',
  'Cerca. Mirá el comentario.',
  'Vamos de nuevo, con más detalle.',
];

const noteOf = (remark: Remark, times: number): ReviewNote => ({
  id: remark.reason,
  file: remark.file,
  line: remark.line,
  text: commentFor({ ...remark, names: { ...remark.names } }, times).join('\n\n'),
});

/** Said once in the act, at the end of a review, and they stop nothing. */
export const ASIDES = {
  local: '¿La viste andando en local? Con `npm run dev` ves lo mismo que yo, sin esperarme.',
  tested: 'En «Cómo lo probé» no pusiste nada. Con una línea alcanza, y me ayuda a revisar.',
};

/** Nothing is written under the heading of the template, or there is nothing at all. */
const saysHowItWasTested = (description: string) => {
  const [before = '', after] = description.split(/\*\*Cómo lo probé:\*\*/);
  return (after ?? before).trim() !== '';
};

function asideOf({ world, description, summaries, fired }: ReviewContext): string | undefined {
  const isNew = (text: string) => !summaries.some((one) => one.includes(text));
  // She may have asked it in the chat already.
  if (!world.hasRunLocal && !fired.includes('no-local') && isNew(ASIDES.local)) return ASIDES.local;
  return !saysHowItWasTested(description) && isNew(ASIDES.tested) ? ASIDES.tested : undefined;
}

export const marinaReviews =
  (question?: ReviewQuestion): Reviewer =>
  (context) => {
    const { judged, said, answers } = context;
    const aside = asideOf(context);
    const withAside = (...text: string[]) => [...text, ...(aside ? [aside] : [])].join('\n\n');
    // A check on the design has its remark; the others are about what the code does.
    const broken = judged.checks.find(
      ({ id, level, passed }) => level === 'required' && !passed && NOT_YET[id] !== undefined,
    );
    if (broken) {
      const what = explainReason(broken.reason ?? '');
      return {
        kind: 'changes',
        summary: withAside(NOT_YET[broken.id] ?? '', ...(what ? [what] : [])),
      };
    }
    if (!judged.passes) {
      const [remark] = judged.remarks;
      const times = said.filter((id) => id === remark?.reason).length;
      return {
        kind: 'changes',
        summary: withAside(SUMMARIES[Math.min(times, SUMMARIES.length - 1)] ?? ''),
        notes: remark ? [noteOf(remark, times)] : [],
      };
    }
    const approved = {
      kind: 'approved',
      summary: withAside('Aprobada 👏 Mergeala cuando quieras.'),
      notes: judged.remarks.map((remark) => noteOf(remark, 0)),
      merges: 'author',
    } as const;
    const wasSentBack = said.some((id) => id in CHANGES);
    if (!question || wasSentBack || answers[question.id] !== undefined) return approved;
    const { id, ask, options } = question;
    return { kind: 'question', id, summary: ask, options, then: approved };
  };

/** What the page of a pull request says next to a red CI. She does not read what did not pass it. */
export const RED_CI: Readonly<Record<string, string>> = {
  types: NOT_YET['compiles'] ?? '',
  tests: NOT_YET['tests-pass'] ?? '',
};
