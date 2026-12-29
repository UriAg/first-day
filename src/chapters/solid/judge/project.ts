import { MONDAY, normalNetwork } from '../../../../reference/solid/checks/lumen.ts';
import type {
  CompilerError,
  Env,
  Project as CheckedProject,
  TestResult,
  TestRun,
} from '../../../../reference/solid/checks/types.ts';
import type { Bench, Diagnostic, Project, RunResult } from '../../../simulators/typescript';

/** What Lumen's servers give the code: the clock is the bench's, and the network is ours. */
export const surroundings = ({ now = MONDAY, network = normalNetwork }: Partial<Env> = {}) => ({
  now,
  globals: { httpPost: network },
});

/** The project as the checks of `reference/solid` ask for it. */
export function checkedProject(bench: Bench, files: Project): CheckedProject {
  let errors: CompilerError[] | undefined;
  return {
    files,
    get errors() {
      errors ??= bench.check(files).diagnostics.map(toCompilerError);
      return errors;
    },
    load: (path, env) => bench.load(files, `${path}.ts`, surroundings(env)),
    with: (changes) => checkedProject(bench, { ...files, ...changes }),
  };
}

const toCompilerError = ({ file = '', line, code, message }: Diagnostic): CompilerError => ({
  file,
  line: line - 1,
  code,
  message,
});

/** The project's own tests. Lumen's rule: none of them may use the network. */
export function runTests(
  bench: Bench,
  files: Project,
  { now, plant }: Pick<TestRun, 'now' | 'plant'>,
): Promise<RunResult> {
  let attempts = 0;
  const network: Env['network'] = (url) => {
    attempts += 1;
    throw new Error(`There is no network in the tests: ${url}`);
  };
  return bench.runTests(plant ? { ...files, ...plant } : files, {
    ...surroundings({ now, network }),
    // A test that hides the error of the network still used it.
    afterEach() {
      const used = attempts;
      attempts = 0;
      if (used > 0) throw new Error(`This test tried to use the network ${used} time(s)`);
    },
  });
}

/** The results as the checks read them. */
export function testResults({ files }: RunResult): TestResult[] {
  const firstLine = (error?: { name: string; message: string }) =>
    error ? `${error.name}: ${error.message.split('\n')[0]}` : '';
  const results = files.flatMap(({ file, tests, errors }) => [
    ...errors.map((error) => ({
      file,
      name: '(the file)',
      passed: false,
      error: firstLine(error),
    })),
    ...tests.map(({ name, status, error }) => ({
      file,
      name: name.join(' '),
      passed: status === 'passed',
      error: firstLine(error),
    })),
  ]);
  const key = ({ file, name }: TestResult) => `${file} ${name}`;
  return results.sort((a, b) => key(a).localeCompare(key(b)));
}
