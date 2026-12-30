/**
 * How Marina reviews, for every mission whose step has its words in
 * `reference/solid/checks/comments.ts`: first what does not work yet, and then the design, with one
 * remark at a time. What she says when she approves names only what is in the player's code.
 */
import { CHANGES, commentFor, NOT_YET } from '../../../../reference/solid/checks/comments.ts';
import type { QuestionOption, ReviewNote } from '../../../simulators/workflow';
import type { Remark } from '../judge/types';
import type { Reviewer } from '../publishing';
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

export const marinaReviews =
  (question?: ReviewQuestion): Reviewer =>
  ({ judged, said, answers }) => {
    // A check on the design has its remark; the others are about what the code does.
    const broken = judged.checks.find(
      ({ id, level, passed }) => level === 'required' && !passed && NOT_YET[id] !== undefined,
    );
    if (broken) {
      const what = explainReason(broken.reason ?? '');
      return {
        kind: 'changes',
        summary: [NOT_YET[broken.id], ...(what ? [what] : [])].join('\n\n'),
      };
    }
    if (!judged.passes) {
      const [remark] = judged.remarks;
      const times = said.filter((id) => id === remark?.reason).length;
      return {
        kind: 'changes',
        summary: SUMMARIES[Math.min(times, SUMMARIES.length - 1)] ?? '',
        notes: remark ? [noteOf(remark, times)] : [],
      };
    }
    const approved = {
      kind: 'approved',
      summary: 'Aprobada 👏 Mergeala cuando quieras.',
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
