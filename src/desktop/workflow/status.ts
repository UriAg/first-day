/** Where a change is, in words: the same ones in the project, in the repo and in the notices. */
import type { PullRequest, Run } from '../../simulators/workflow';

export type Tone = 'wait' | 'good' | 'bad' | 'ask' | 'done' | 'off';

export interface Stage {
  text: string;
  tone: Tone;
}

const stepOf = ({ steps, current }: Run) => steps[current]?.label ?? '';

export function stageOf(pull: PullRequest): Stage {
  const { status, runs, reviews, next, reviewer, deploy } = pull;
  if (status === 'closed') return { text: 'Cerrada sin mergear', tone: 'off' };
  if (status === 'merged')
    return deploy?.result === 'passed'
      ? { text: 'En producción', tone: 'done' }
      : { text: 'Aprobada: deployando', tone: 'good' };
  const run = runs.at(-1);
  if (run?.result === 'running') return { text: `CI corriendo: ${stepOf(run)}`, tone: 'wait' };
  if (run?.result === 'failed') return { text: `CI en rojo: ${stepOf(run)}`, tone: 'bad' };
  if (pull.canMerge) return { text: `${reviewer} la aprobó: falta mergearla`, tone: 'good' };
  const review = reviews.at(-1);
  if (review?.question && !review.question.answered && review.sha === run?.sha)
    return {
      text: review.question.options
        ? `${reviewer} te preguntó algo`
        : `${reviewer} te preguntó algo en la Charla`,
      tone: 'ask',
    };
  if (next) return { text: `${reviewer} la está mirando`, tone: 'wait' };
  if (review?.kind === 'changes') return { text: `${reviewer} pidió cambios`, tone: 'bad' };
  return { text: 'Abierta', tone: 'wait' };
}

export interface Milestone {
  id: string;
  label: string;
  state: 'done' | 'now' | 'failed' | 'waiting';
}

/** The way to production, step by step. */
export function milestones(pull: PullRequest): Milestone[] {
  const { status, runs, reviews, reviewer, deploy } = pull;
  const run = runs.at(-1);
  const merged = status === 'merged';
  const review = reviews.at(-1);
  const isRejected = review?.kind === 'changes' && review.sha === run?.sha && !pull.next;
  const ci = run?.result === 'passed' ? 'done' : run?.result === 'failed' ? 'failed' : 'now';
  return [
    { id: 'push', label: 'Push', state: 'done' },
    { id: 'ci', label: 'CI', state: ci },
    {
      id: 'review',
      label: `Revisión de ${reviewer}`,
      state:
        merged || pull.canMerge
          ? 'done'
          : ci !== 'done'
            ? 'waiting'
            : isRejected
              ? 'failed'
              : 'now',
    },
    {
      id: 'merge',
      label: 'Merge a main',
      state: merged ? 'done' : pull.canMerge ? 'now' : 'waiting',
    },
    {
      id: 'deploy',
      label: 'Producción',
      state: deploy?.result === 'passed' ? 'done' : merged ? 'now' : 'waiting',
    },
  ];
}
