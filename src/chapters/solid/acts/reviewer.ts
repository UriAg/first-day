/**
 * How Marina reviews, for every mission whose step has its words in
 * `reference/solid/checks/comments.ts`: first what does not work yet, then the design, and what she
 * says when she approves names only what is in the player's code.
 */
import { commentFor, NOT_YET } from '../../../../reference/solid/checks/comments.ts';
import type { ReviewNote } from '../../../simulators/workflow';
import type { Remark } from '../judge/types';
import type { Reviewer } from '../publishing';

const noteOf =
  (said: readonly string[]) =>
  (remark: Remark): ReviewNote => ({
    id: remark.reason,
    file: remark.file,
    line: remark.line,
    text: commentFor(
      { ...remark, names: { ...remark.names } },
      said.filter((id) => id === remark.reason).length,
    ).join('\n\n'),
  });

export const marinaReviews: Reviewer = ({ judged, said }) => {
  const notes = judged.remarks.map(noteOf(said));
  if (judged.passes) return { kind: 'approved', summary: 'Aprobada. La mergeo.', notes };
  // A check on the design has its remark; the others are about what the code does.
  const broken = judged.checks.find(
    ({ id, level, passed }) => level === 'required' && !passed && NOT_YET[id] !== undefined,
  );
  if (broken) return { kind: 'changes', summary: NOT_YET[broken.id] ?? '' };
  return {
    kind: 'changes',
    summary: 'Funciona. Antes de mergear, te dejé un comentario en el código.',
    notes: notes.slice(0, 1),
  };
};
