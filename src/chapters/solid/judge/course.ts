import { STEPS } from '../../../../reference/solid/checks/index.ts';
import { today } from '../../../../reference/solid/checks/common.ts';
import type {
  Remark as Written,
  Step,
  TestResult,
} from '../../../../reference/solid/checks/types.ts';
import { costOf } from '../../../../reference/solid/harness/cost.ts';
import type { Bench, Project, RunResult } from '../../../simulators/typescript';
import { viewOrders } from '../views';
import { checkedProject, runTests, testResults } from './project';
import { watchShipping } from './shipping';
import type { CheckVerdict, JudgeRequest, Judgement, Shape } from './types';

/** Everything one save tells. It runs inside the sandbox (see `inside.ts`). */
export async function judge(bench: Bench, request: JudgeRequest): Promise<Judgement> {
  const { files, act, step: stepId, before, red, orders } = request;
  const { diagnostics: errors, escapes, graph } = bench.check(files, before);
  const tests = await runTests(bench, files, today);
  const step = stepId === null ? undefined : STEPS.find(({ id }) => id === stepId);
  if (stepId !== null && !step) throw new Error(`Unknown step ${stepId}`);
  const { checks, remarks } = step
    ? await runChecks(bench, step, files, red, tests)
    : { checks: [], remarks: [] };
  return {
    step: stepId,
    works: errors.length === 0 && testResults(tests).every(({ passed }) => passed),
    passes: checks.length > 0 && passesAll(checks),
    errors,
    escapes,
    tests,
    checks,
    remarks,
    orders: viewOrders(bench, act, files, orders),
    cost: costOf(before, files),
    shape: { graph, outside: outsideOf(bench, files) },
    shapeBefore: shapeOf(bench, before),
    shipping: watchShipping(bench, files),
  };
}

const passesAll = (checks: readonly CheckVerdict[]) =>
  checks.every(({ level, passed }) => passed || level !== 'required');

const outsideOf = (bench: Bench, files: Project) => bench.outsideUses(files, ['httpPost', 'fetch']);
const shapeOf = (bench: Bench, files: Project): Shape => ({
  graph: bench.graph(files),
  outside: outsideOf(bench, files),
});

async function runChecks(
  bench: Bench,
  step: Step,
  files: Project,
  red: Project | null,
  ranToday: RunResult,
): Promise<Pick<Judgement, 'checks' | 'remarks'>> {
  const tests: Record<string, TestResult[]> = {};
  for (const run of step.runs) {
    const tested = run.of === 'red' ? red : files;
    if (!tested) continue;
    const known = tested === files && run.now === today.now && !run.plant;
    tests[run.id] = testResults(known ? ranToday : await runTests(bench, tested, run));
  }
  const attempt = {
    project: checkedProject(bench, files),
    red: red && checkedProject(bench, red),
    tests,
  };
  const remarks: Written[] = [];
  const checks = step.checks.map(({ id, level, run, remark }): CheckVerdict => {
    bench.at(id);
    const reason = run(attempt);
    const written = reason === null ? null : remark?.(attempt);
    if (written) remarks.push(written);
    return { id, level, passed: reason === null, reason };
  });
  if (passesAll(checks)) remarks.push(...(step.approval?.(attempt) ?? []));
  return { checks, remarks: remarks.map((one) => ({ ...one, line: one.line + 1 })) };
}
