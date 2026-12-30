/** The last save, as the Project window tells it. */
import {
  CHECK_LABELS,
  checkGroup,
  explain,
  explainReason,
  isNotWritten,
  repoPath,
  type MissionDesk,
} from '../../chapters/solid';
import type { TestFileResult } from '../../simulators/typescript';
import type { RunError } from '../../simulators/typescript/runtime/protocol';
import type { ProjectAppProps, RequestedCheck, SaveStatus } from '../project';
import { count } from '../project/text';
import { hasChanges, type WorkspaceState } from './workspace';

type Results = Pick<ProjectAppProps, 'status' | 'problems' | 'tests'> &
  Required<
    Pick<ProjectAppProps, 'checks' | 'checked' | 'seenFailing' | 'expectedToFail' | 'escapes'>
  > & {
    summary?: string;
  };

/** Told by the compiler's panel and by the project's tests: they are not listed again. */
const TOLD_APART = ['compiles', 'tests-pass'];

/** They look at the tests, and not at what the code does. */
const ABOUT_TESTS = ['tests-pass-any-day', 'test-seen-failing-then-passing', ...TOLD_APART];

const EMPTY = { problems: [], tests: [], escapes: [], checked: false, expectedToFail: [] };

/** `desk`: what the open mission lists. `deskOf`: the one of the mission that the answer is about. */
export function resultsOf(
  state: WorkspaceState,
  desk: MissionDesk,
  deskOf: (mission: string | null) => MissionDesk,
  /** The open mission. */
  mission: string | null = state.answer?.mission ?? null,
): Results {
  const { running, answer, world } = state;
  const seenFailing = world.red?.tests ?? [];
  const changed = hasChanges(state);
  // The last answer was about another mission, and its result was already seen.
  // With every mission done, the last answer is still the last thing that happened.
  if (!answer || (!state.justClosed && mission !== null && answer.mission !== mission)) {
    const kind = running ? 'running' : changed ? 'unsaved' : 'idle';
    return { ...EMPTY, status: { kind }, checks: pending(desk), seenFailing };
  }

  const { judged } = answer;
  const now = (kind: SaveStatus): SaveStatus =>
    running ? { kind: 'running' } : changed ? { kind: 'unsaved' } : kind;
  /** What is asked is for the reviewer to say: here, only what a notebook knows. */
  const isReviewed = deskOf(answer.mission).review !== undefined;
  if (judged.status !== 'done') {
    return {
      ...EMPTY,
      status: now({ kind: 'endless' }),
      checks: pending(desk),
      seenFailing,
    };
  }

  const { errors, tests, step, passes, works, cost, escapes } = judged;
  const someTestFails = tests.files.some((file) =>
    file.tests.some((test) => test.status === 'failed'),
  );
  const checks = judged.checks.flatMap(({ id, level, passed, reason }): RequestedCheck[] => {
    const label = CHECK_LABELS[id];
    if (isReviewed || level !== 'required' || TOLD_APART.includes(id) || label === undefined)
      return [];
    const group = checkGroup(id);
    // It breaks because it does not compile: the panel says so already.
    const why = passed || errors.length > 0 ? undefined : explainReason(reason ?? '');
    const detail = group && passed ? 'No compila: te avisa.' : why;
    // It is not that something is missing: what is written stops halfway.
    const broken =
      errors.length === 0 &&
      !passed &&
      /it breaks: /.test(reason ?? '') &&
      !isNotWritten(reason ?? '');
    return [
      {
        id,
        label,
        // With a test that fails today, there is nothing to compare with another day.
        passed: id === 'tests-pass-any-day' && someTestFails ? null : passed,
        ...(broken ? { broken } : {}),
        ...(group ? { group } : {}),
        ...(detail ? { detail } : {}),
      },
    ];
  });
  const { extra = [], cost: costLine } = deskOf(answer.mission);
  // An extra line comes once the rest passes: before, it would give the answer away.
  for (const { id, label, holds } of passes ? extra : []) {
    checks.push({ id, label, passed: holds(judged) });
  }
  // With the bug still there, the test that shows it has to fail.
  const bugIsThere =
    !isReviewed &&
    judged.checks.some(
      ({ id, level, passed }) => level === 'required' && !passed && !ABOUT_TESTS.includes(id),
    );
  const expectedToFail = bugIsThere ? seenFailing : [];
  const failedTests = tests.files.flatMap(({ file, errors: broken, tests: ran }) => [
    ...broken.map(() => file),
    ...ran
      .filter(({ status }) => status === 'failed')
      .map(({ name }) => [file, ...name].join(' > ')),
  ]);
  const wrong =
    failedTests.filter((name) => !expectedToFail.includes(name)).length +
    checks.filter(({ broken }) => broken).length;
  const missing = checks.filter(({ passed, broken }) => passed === false && !broken).length;
  const right =
    (step === null || isReviewed ? works : passes) && extra.every(({ holds }) => holds(judged));
  const problems = errors.map((error) => ({
    ...error,
    ...(error.file ? { file: repoPath(error.file) } : {}),
    explanation: explain(error.code, error.message),
  }));
  const status: SaveStatus = right
    ? { kind: 'ok' }
    : errors.length + wrong > 0
      ? { kind: 'problems', count: errors.length || wrong }
      : { kind: 'missing', count: Math.max(1, missing) };

  const summary = [
    errors.length > 0
      ? `No compila: ${count(errors.length, 'problema', 'problemas')}.`
      : right
        ? isReviewed || step === null
          ? tests.files.length > 0
            ? 'Compila y pasan los tests, en tu máquina.'
            : 'Compila, en tu máquina. Si hace lo que te pidieron, lo ves en la tienda local.'
          : 'Anda: compila y pasa lo que se revisa acá.'
        : isReviewed
          ? `No ${failedTests.length === 1 ? 'pasa 1 test' : `pasan ${failedTests.length} tests`}.`
          : status.kind === 'missing' && failedTests.length > 0
            ? 'Tu test falla con el error todavía ahí: es lo que buscábamos. Ahora, el arreglo.'
            : 'Todavía no. Mirá qué falta en Tests.',
    ...(right && cost.files > 0 && costLine ? [costLine(cost.files)] : []),
  ];
  return {
    status: now(status),
    problems,
    tests: tests.files.map(inRepo),
    checked: true,
    checks,
    seenFailing: seenFailing.map(repoPath),
    expectedToFail: expectedToFail.map(repoPath),
    // `x as any` is two ways of not looking at one line.
    escapes: escapes
      .filter(
        ({ file, line }, i) =>
          escapes.findIndex((one) => one.file === file && one.line === line) === i,
      )
      .map((one) => ({ ...one, file: repoPath(one.file) })),
    ...(running || changed ? {} : { summary: summary.join(' ').trim() }),
  };
}

/** With the paths of the repo, also in what a test that fails points at. */
function inRepo({ file, tests, errors }: TestFileResult): TestFileResult {
  const move = (error: RunError): RunError =>
    error.at ? { ...error, at: { ...error.at, file: repoPath(error.at.file) } } : error;
  return {
    file: repoPath(file),
    errors: errors.map(move),
    tests: tests.map((test) => (test.error ? { ...test, error: move(test.error) } : test)),
  };
}

const pending = ({ checks = [] }: MissionDesk): RequestedCheck[] =>
  checks.map((id) => {
    const group = checkGroup(id);
    return { id, label: CHECK_LABELS[id] ?? id, passed: null, ...(group ? { group } : {}) };
  });
