import type { Attempt, Check, Project, TestRun } from './types.ts';
import { MONDAY } from './lumen.ts';

type Run = (project: Project, attempt: Attempt) => string | null;

/** A check on behavior: an exception in the player's code is an answer, not a crash of ours. */
export function check(id: string, what: string, run: Run, level: Check['level'] = 'required') {
  return {
    id,
    what,
    level,
    run(attempt: Attempt) {
      try {
        return run(attempt.project, attempt);
      } catch (error) {
        return `it breaks: ${String(error)}`;
      }
    },
  };
}

export const shown = (id: string, what: string, run: Run) => check(id, what, run, 'shown');

export function differs(what: string, actual: unknown, expected: unknown): string | null {
  const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)];
  return a === e ? null : `${what}: expected ${e}, got ${a}`;
}

export const firstProblem = (problems: (string | null)[]) => problems.find(Boolean) ?? null;

export const compiles = check('compiles', 'The compiler finds no errors', ({ errors }) => {
  const first = errors[0];
  return first ? `${first.file}:${first.line + 1} TS${first.code} ${first.message}` : null;
});

export const today: TestRun = { id: 'today', of: 'now', now: MONDAY };

const allPass = (attempt: Attempt, run: string) => {
  const failed = (attempt.tests[run] ?? []).find((test) => !test.passed);
  return failed ? `${run}: "${failed.name}" fails with ${failed.error}` : null;
};

export const testsPass = check('tests-pass', "The project's own tests pass", (_, attempt) =>
  allPass(attempt, 'today'),
);

export const redRun: TestRun = { id: 'red', of: 'red', now: MONDAY };

/** The text of one test, up to the next one, without its spacing. */
function textOf(project: Project | null, file: string, name: string): string {
  const source = project?.files[file] ?? '';
  const start = source.indexOf(name);
  if (start < 0) return '';
  const next = source.slice(start).search(/\n\s*(test|it|describe)\(/);
  return source.slice(start, next < 0 ? undefined : start + next).replace(/\s+/g, '');
}

/** The same test failed because of an expectation, and passes now. */
export const seenFailing = check(
  'test-seen-failing-then-passing',
  'A test failed for the right reason, and the same test passes now',
  (project, { red, tests }) => {
    if (red?.errors.length) return 'when it failed, the code did not compile';
    const failures = (tests.red ?? []).filter((test) => !test.passed);
    if (failures.length === 0) return 'no test was seen failing';
    const byExpectation = failures.filter((test) => test.error.startsWith('AssertionError'));
    if (byExpectation.length === 0) return `it failed for another reason: ${failures[0]?.error}`;
    const fixed = byExpectation.some(
      (was) =>
        tests.today?.some((is) => is.passed && is.name === was.name && is.file === was.file) &&
        textOf(project, was.file, was.name) === textOf(red, was.file, was.name),
    );
    return fixed ? null : 'the test that failed is not the one that passes now';
  },
);

/** The same result on a Monday, on the night of the bug and a year later. */
export const otherDays: TestRun[] = [
  { id: 'sunday-night', of: 'now', now: '2027-01-17T22:00:00-03:00' },
  { id: 'a-year-later', of: 'now', now: '2028-03-01T09:00:00-03:00' },
];

export const passAnyDay = check(
  'tests-pass-any-day',
  'The tests give the same on any day',
  (_, a) => firstProblem(otherDays.map((run) => allPass(a, run.id))),
);
