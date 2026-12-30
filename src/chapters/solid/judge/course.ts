import { addASalesLine, raiseTheCap } from '../../../../reference/solid/checks/act1-design.ts';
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
import type { CheckVerdict, JudgeRequest, Judgement, Shape, Tried } from './types';

/** Everything one save tells. It runs inside the sandbox (see `inside.ts`). */
export async function judge(bench: Bench, request: JudgeRequest): Promise<Judgement> {
  const { files, act, step: stepId, before, red, orders, placed, ahead, whatIf } = request;
  const { diagnostics: errors, escapes, graph } = bench.check(files, before);
  const tests = await runTests(bench, files, today);
  const step = stepId === null ? undefined : stepOf(stepId);
  const next = ahead === undefined ? undefined : stepOf(ahead);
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
    orders: viewOrders(bench, act, files, orders, placed),
    cost: costOf(before, files),
    shape: { graph, outside: outsideOf(bench, files) },
    shapeBefore: shapeOf(bench, before),
    shipping: watchShipping(bench, files),
    ...(next
      ? {
          ahead: {
            step: next.id,
            passes: passesAll((await runChecks(bench, next, files, red, tests)).checks),
          },
        }
      : {}),
    ...(whatIf && errors.length === 0
      ? {
          whatIf: {
            own: tried(bench, whatIf.what, files),
            versus: tried(bench, whatIf.what, whatIf.versus),
          },
        }
      : {}),
  };
}

function stepOf(id: string): Step {
  const step = STEPS.find((one) => one.id === id);
  if (!step) throw new Error(`Unknown step ${id}`);
  return step;
}

function tried(bench: Bench, what: 'cap' | 'line', files: Project): Tried | null {
  bench.at('what if');
  const project = checkedProject(bench, files);
  const found = what === 'cap' ? raiseTheCap(project) : addASalesLine(project);
  return found && { ...found, edits: found.edits.map((one) => ({ ...one, line: one.line + 1 })) };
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
