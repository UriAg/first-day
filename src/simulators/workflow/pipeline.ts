/** The steps of the CI and of the deploy, with what each one prints. */
import type { Diagnostic } from '../typescript/compiler/types';
import type { TestFileResult } from '../typescript/runner';
import type { Release, Step, StepResult } from './types';

/** What the code of a commit gives. `inside`: the folder of the repo where its paths start. */
export type Checked =
  | {
      status: 'done';
      inside: string;
      errors: readonly Diagnostic[];
      tests: readonly TestFileResult[];
    }
  /** It never ended. */
  | { status: 'timeout' | 'crashed' };

const CI: readonly Omit<Step, 'ok' | 'log'>[] = [
  { id: 'types', label: 'Tipos', ms: 2_500 },
  { id: 'tests', label: 'Tests', ms: 3_500 },
  { id: 'build', label: 'Build', ms: 2_500 },
];

export const ciSteps = (): Step[] => CI.map((step) => ({ ...step, ok: null, log: '' }));

/** A step that failed stops the ones after it: they are never seen. */
export function ciResults(checked: Checked): StepResult[] {
  const errors = checked.status === 'done' && checked.errors.length > 0;
  return [
    { id: 'types', ok: !errors, log: `$ npm run typecheck\n${typesLog(checked)}` },
    { id: 'tests', ok: testsPass(checked), log: `$ npm test\n${testsLog(checked)}` },
    { id: 'build', ok: true, log: `$ npm run build\n${BUILD}` },
  ];
}

const BUILD = `
> lumen@1.0.0 build
> npm run build --workspaces

api  tsc -p tsconfig.json
api  dist/ listo
web  vite v6.0.5 building for production...
web  ✓ 48 modules transformed.
web  ✓ built in 1.31s
`;

export const buildLog = (): string => BUILD;

export function typesLog(checked: Checked): string {
  const head = '\n> lumen@1.0.0 typecheck\n> tsc --noEmit -p api\n\n';
  if (checked.status !== 'done' || checked.errors.length === 0) return `${head}Sin errores.\n`;
  const { errors, inside } = checked;
  const lines = errors.map(({ file, line, column, code, message }) =>
    file
      ? `${inside}${file}(${line},${column}): error TS${code}: ${message}`
      : `error TS${code}: ${message}`,
  );
  const found = `Found ${errors.length} error${errors.length === 1 ? '' : 's'}.`;
  return `${head}${lines.join('\n')}\n\n${found}\n`;
}

export const testsPass = (checked: Checked): boolean =>
  checked.status === 'done' &&
  checked.tests.every(
    ({ tests, errors }) => errors.length === 0 && tests.every(({ status }) => status === 'passed'),
  );

/** As Vitest prints it, with no colors. */
export function testsLog(checked: Checked): string {
  const head = '\n> lumen@1.0.0 test\n> vitest run --passWithNoTests\n\n';
  if (checked.status !== 'done')
    return `${head}El código no terminaba y lo cortamos a los 60 segundos.\nFijate si hay un bucle que nunca corta.\n`;
  const { tests: files, inside } = checked;
  if (files.length === 0) return `${head}No test files found, exiting with code 0\n`;
  const failedIn = ({ tests, errors }: TestFileResult) =>
    errors.length + tests.filter(({ status }) => status === 'failed').length;
  const list = files.map((file) => {
    const failed = failedIn(file);
    const count = `${file.tests.length} test${file.tests.length === 1 ? '' : 's'}`;
    return failed === 0
      ? ` ✓ ${inside}${file.file} (${count})`
      : ` ❯ ${inside}${file.file} (${count} | ${failed} failed)`;
  });
  const failures = files.flatMap(({ file, tests, errors }) => [
    ...errors.map((error) => [[file], error] as const),
    ...tests.flatMap(({ name, error }) => (error ? [[[file, ...name], error] as const] : [])),
  ]);
  const why = failures.map(([name, { name: kind, message, diff, at }]) =>
    [
      ` FAIL  ${inside}${name.join(' > ')}`,
      `${kind}: ${message}`,
      ...(diff ? ['', diff.trimEnd()] : []),
      ...(at ? [` ❯ ${inside}${at.file}:${at.line}:${at.column}`] : []),
      '',
    ].join('\n'),
  );
  const count = (failed: number, all: number) =>
    [failed > 0 && `${failed} failed`, all > failed && `${all - failed} passed`]
      .filter(Boolean)
      .join(' | ') + ` (${all})`;
  const every = files.flatMap(({ tests }) => tests);
  const broken = files.filter((file) => failedIn(file) > 0).length;
  const red = every.filter(({ status }) => status === 'failed').length;
  return [
    `${head}${list.join('\n')}`,
    '',
    ...why,
    ` Test Files  ${count(broken, files.length)}`,
    `      Tests  ${count(red, every.length)}`,
    '',
  ].join('\n');
}

/** The same way in which the platform team deploys by hand: one image by commit. */
export function deploySteps(tag: string, { service, site }: Release['repo']): Step[] {
  const image = `lumen-${service}:${tag}`;
  return [
    {
      id: 'image',
      label: 'Construir la imagen',
      ms: 3_000,
      log: `$ docker build -t ${image} ${service}\nnaming to docker.io/library/${image} done\n`,
    },
    {
      id: 'up',
      label: `Actualizar ${service} en producción`,
      ms: 3_500,
      log: `$ API_TAG=${tag} docker compose up -d --wait ${service}\n Container lumen-${service}  Recreated\n Container lumen-${service}  Healthy\n`,
    },
    {
      id: 'health',
      label: 'Chequear que responda',
      ms: 1_500,
      log: `$ curl -fsS ${site}/api/health\n{"status":"ok"}\n`,
    },
  ].map((step) => ({ ...step, ok: true }));
}
