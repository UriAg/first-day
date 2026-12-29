import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Files, TestResult } from '../checks/types.ts';

const here = dirname(fileURLToPath(import.meta.url));
const work = join(here, '..', '.work');
const vitest = join(here, '..', '..', '..', 'node_modules', 'vitest', 'vitest.mjs');

export interface Job {
  id: string;
  now: string;
  files: Files;
}

interface Report {
  testResults: {
    name: string;
    message: string;
    assertionResults: { fullName: string; status: string; failureMessages: string[] }[];
  }[];
}

/** Runs the tests of many projects with the real Vitest: one process per moment. */
export function runTests(jobs: Job[], timeZone: string): Map<string, TestResult[]> {
  const results = new Map<string, TestResult[]>(jobs.map(({ id }) => [id, []]));
  for (const now of new Set(jobs.map((job) => job.now))) {
    rmSync(work, { recursive: true, force: true });
    const batch = jobs.filter((job) => job.now === now);
    batch.forEach(({ files }, index) => {
      for (const [path, text] of Object.entries(files)) {
        const target = join(work, String(index), path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, text);
      }
    });
    const report = join(work, 'report.json');
    const setup = join(here, 'setup.ts');
    writeFileSync(
      join(work, 'vitest.config.mjs'),
      `export default { test: { include: ['**/*.test.ts'], isolate: false, setupFiles: [${JSON.stringify(setup)}] } };\n`,
    );
    try {
      execFileSync(
        process.execPath,
        [vitest, 'run', '--root', work, '--reporter=json', `--outputFile=${report}`],
        { env: { ...process.env, LUMEN_NOW: now, TZ: timeZone }, stdio: 'pipe' },
      );
    } catch {
      // Some tests must fail: the report has them. With no report, reading it fails.
    }
    const { testResults } = JSON.parse(readFileSync(report, 'utf8')) as Report;
    for (const { name, message, assertionResults } of testResults) {
      const [index = '', ...rest] = relative(work, name).split('/');
      const file = rest.join('/');
      const list = results.get(batch[Number(index)]?.id ?? '');
      if (!list) throw new Error(`Unknown test file ${name}`);
      if (assertionResults.length === 0) {
        list.push({ file, name: '(the file)', passed: false, error: message.split('\n')[0] ?? '' });
      }
      for (const { fullName, status, failureMessages } of assertionResults) {
        list.push({
          file,
          name: fullName,
          passed: status === 'passed',
          error: failureMessages[0]?.split('\n')[0] ?? '',
        });
      }
    }
  }
  const key = ({ file, name }: TestResult) => `${file} ${name}`;
  for (const list of results.values()) list.sort((a, b) => key(a).localeCompare(key(b)));
  rmSync(work, { recursive: true, force: true });
  return results;
}
