/**
 * The code of the course, straight from `reference/solid`: the base of each act, and the solutions
 * that the story needs (our version of each step, and both sides of each pull request). There is no
 * other copy, and `reference/solid/capture.ts` is what proves that each one is right.
 */
import { CASES } from '../../../../reference/solid/cases/index.ts';
import { ADDS } from '../../../../reference/solid/checks/adds.ts';
import type { Project } from '../../../simulators/typescript/project';
import { filesUnder, resolveStates, type State } from './states';

export type ActId = 'act1' | 'act2' | 'act3' | 'act4' | 'act5';
/** `act1/incident`: a step of `reference/solid/checks`. */
export type StepId = string;
/** `act1/incident/shared-rule`: a step and the name of the solution. */
export type SolutionId = string;

const BASE_FILES = import.meta.glob<string>('/reference/solid/base/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const SOLUTION_FILES = import.meta.glob<string>(
  [
    '/reference/solid/cases/act1/cart/{shared-rule,exported-from-the-checkout}/**/*.ts',
    '/reference/solid/cases/act1/invoice/{discount-apart,on-exported-from-the-checkout}/**/*.ts',
    '/reference/solid/cases/act1/challenge/{stored-discount,on-exported-from-the-checkout}/**/*.ts',
    // The other side of «¿Y si mañana Ventas sube el tope?».
    '/reference/solid/cases/act1/{cart/copied-cap,challenge/date-condition}/**/*.ts',
    '/reference/solid/cases/act2/{incident,challenge}/default-parameter/**/*.ts',
    '/reference/solid/cases/act2/incident/faked-clock/**/*.ts',
    '/reference/solid/cases/act2/request/{on-default-parameter,on-faked-clock}/**/*.ts',
    '/reference/solid/cases/act3/pickup/every-place/**/*.ts',
    // The shapes that the player can bring to M3.3: the team goes on from the same one.
    '/reference/solid/cases/act3/guard/{table-per-operation,complete-switch,assert-never,one-table,type-from-the-table}/**/*.ts',
    '/reference/solid/cases/act3/express/on-*/**/*.ts',
    '/reference/solid/cases/act3/challenge/new-table/**/*.ts',
    '/reference/solid/cases/act4/pending/third-answer/**/*.ts',
    '/reference/solid/cases/act4/shared-tests/conditional-test/**/*.ts',
    '/reference/solid/cases/act4/challenge/refund-apart/**/*.ts',
    '/reference/solid/cases/act5/gift/{slip-taken-out,sixth-option}/**/*.ts',
    '/reference/solid/cases/act5/footer/{invoice-taken-out,on-sixth-option,on-slip-taken-out}/**/*.ts',
    '/reference/solid/cases/act5/challenge/{rule-apart,on-sixth-option}/**/*.ts',
    '/reference/solid/cases/act{2,3,5}/{pr,pr-next}/**/*.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
);

const BASES = filesUnder(BASE_FILES, '/reference/solid/base/', 1);
const OWN = filesUnder(SOLUTION_FILES, '/reference/solid/cases/', 3);

/** The ones that change nothing (a closed pull request) have no files of their own. */
export const PREPARED = CASES.filter(
  ({ step, name, team }) => team || OWN[`${step}/${name}`] || step.endsWith('/pr'),
);

const STATES = resolveStates(BASES, OWN, PREPARED);

export function baseOf(act: ActId): Project {
  return stateOf(act);
}

/** The whole project with a solution in place. */
export function solution(id: SolutionId): Project {
  return stateOf(id);
}

/** The project of a solution when its test was seen failing, if it needs one. */
export const solutionRed = (id: SolutionId): Project | null => find(id).red;

/** What the story adds when a step begins. */
export const addedBy = (step: StepId): Project =>
  (ADDS as Record<string, Project | undefined>)[step] ?? {};

/** Our version of a step: where the next step, or the next act, can go on from. */
export function teamSolution(step: StepId): SolutionId {
  const found = PREPARED.find((info) => info.step === step && info.team);
  if (!found) throw new Error(`There is no version of the team for ${step}`);
  return `${step}/${found.name}`;
}

export interface PullRequest {
  id: StepId;
  /** The solution it was written on. */
  from: SolutionId;
  merged: SolutionId;
  closed: SolutionId;
  /** The next request, made on each side: to compare what it costs. */
  next: { merged: SolutionId; closed: SolutionId };
}

const pullRequest = (act: ActId): PullRequest => {
  const merged = CASES.find(({ step, name }) => step === `${act}/pr` && name === 'merged');
  if (!merged) throw new Error(`${act} has no pull request`);
  return {
    id: `${act}/pr`,
    from: merged.from,
    merged: `${act}/pr/merged`,
    closed: `${act}/pr/closed`,
    next: { merged: `${act}/pr-next/on-merged`, closed: `${act}/pr-next/on-closed` },
  };
};

export const PULL_REQUESTS: Readonly<Record<StepId, PullRequest>> = Object.fromEntries(
  (['act2', 'act3', 'act5'] as const).map((act) => [`${act}/pr`, pullRequest(act)]),
);

const stateOf = (id: string): Project => find(id).files;

function find(id: string): State {
  const state = STATES[id];
  if (!state) throw new Error(`There is no project called ${id}`);
  return state;
}
