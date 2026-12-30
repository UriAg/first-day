/** For the tests: every solution of `reference/solid`, and what its capture says of each one. */
import { CASES } from '../../../../reference/solid/cases/index.ts';
import { commentFor } from '../../../../reference/solid/checks/comments.ts';
import type { CaseInfo } from '../../../../reference/solid/checks/types.ts';
import type { JudgeRequest, Judgement } from '../judge';
import type { ActId } from '../project';
import { ORDERS_OF } from '../samples';
import { filesUnder, resolveStates } from '../project/states';

const FILES = import.meta.glob<string>('/reference/solid/{base,cases/act*}/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const OUTPUTS = import.meta.glob<string>('/reference/solid/outputs/*.txt', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const under = (root: string, depth: number) =>
  filesUnder(
    Object.fromEntries(Object.entries(FILES).filter(([path]) => path.startsWith(root))),
    root,
    depth,
  );

export const STATES = resolveStates(
  under('/reference/solid/base/', 1),
  under('/reference/solid/cases/', 3),
  CASES,
);

export const ALL_CASES: readonly CaseInfo[] = CASES;
export const idOf = ({ step, name }: CaseInfo) => `${step}/${name}`;

export function requestFor(info: CaseInfo): JudgeRequest {
  const state = STATES[idOf(info)];
  if (!state) throw new Error(idOf(info));
  const { before, files, red } = state;
  const act = info.step.slice(0, 4) as ActId;
  // The capture runs the project before the change when nobody saw a test fail.
  return { files, before, red: red ?? before, step: info.step, act, orders: ORDERS_OF[act] };
}

/** The verdict as `outputs/<step>.txt` writes it. */
export function reportOf(info: CaseInfo, { checks, passes, remarks }: Judgement): string {
  const files = STATES[idOf(info)]?.files ?? {};
  return [
    `${info.name} (${info.kind}, on ${info.from}): ${passes ? 'accepted' : 'rejected'}`,
    `  ${info.note}`,
    ...checks
      .filter(({ passed }) => !passed)
      .map(
        ({ id, level, reason }) => `  ${level === 'shown' ? 'shown' : 'fails'}: ${id}: ${reason}`,
      ),
    // A change that is rejected gets one remark, the first.
    ...(passes ? remarks : remarks.slice(0, 1)).flatMap((remark) => [
      `  Marina, ${remark.file}:${remark.line}: ${files[remark.file]?.split('\n')[remark.line - 1]?.trim()}`,
      ...commentFor({ ...remark, names: { ...remark.names } }).map((text) => `    ${text}`),
    ]),
  ].join('\n');
}

export function capturedReport(info: CaseInfo): string {
  const text = OUTPUTS[`/reference/solid/outputs/${info.step.replace('/', '-')}.txt`] ?? '';
  const found = text
    .trimEnd()
    .split('\n\n')
    .find((report) => report.startsWith(`${info.name} (`));
  if (!found) throw new Error(`${idOf(info)} is not in the outputs`);
  return found;
}
