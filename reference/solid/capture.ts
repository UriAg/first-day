/** Type-checks and runs every base and every solution, and writes `outputs/`. See README.md. */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { CASES } from './cases/index.ts';
import { BEFORE } from './checks/before.ts';
import { APPROVALS, CHANGES, commentFor, NOT_YET } from './checks/comments.ts';
import { MONDAY } from './checks/lumen.ts';
import { STEPS } from './checks/index.ts';
import type { Attempt, CaseInfo, Files, Remark, Step } from './checks/types.ts';
import { costOf } from './harness/cost.ts';
import { createProject } from './harness/project.ts';
import { runTests, type Job } from './harness/run-tests.ts';

const root = import.meta.dirname;
const ACTS = ['act1', 'act2', 'act3', 'act4', 'act5'];
const ZONES = ['UTC', 'America/Argentina/Buenos_Aires', 'Asia/Tokyo'];

function readFolder(folder: string): Files {
  const files: Files = {};
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[relative(folder, path)] = readFileSync(path, 'utf8');
  }
  return files;
}

const states = new Map<string, Files>(
  ACTS.map((act) => [act, readFolder(join(root, 'base', act))]),
);
const stateOf = (key: string): Files => {
  const files = states.get(key);
  if (!files) throw new Error(`Unknown state ${key}`);
  return files;
};

const keyOf = ({ step, name }: CaseInfo) => `${step}/${name}`;
const stepOf = ({ step }: CaseInfo) => {
  const found = STEPS.find(({ id }) => id === step);
  if (!found) throw new Error(`Unknown step ${step}`);
  return found;
};

const solutions = CASES.map((info) => {
  const { adds = {}, runs } = stepOf(info);
  const before: Files = { ...stateOf(info.from), ...adds };
  const own: Files = {};
  const red: Files = {};
  {
    let stored: Files = {};
    try {
      stored = readFolder(join(root, 'cases', keyOf(info)));
    } catch {
      // A solution that changes nothing has no folder.
    }
    for (const [path, text] of Object.entries(stored)) {
      if (path.startsWith('red/')) red[path.slice(4)] = text;
      else own[path] = text;
    }
  }
  const after: Files = { ...before, ...own };
  for (const path of info.deletes ?? []) delete after[path];
  states.set(keyOf(info), after);
  const redProject = runs.some((run) => run.of === 'red')
    ? createProject({ ...before, ...red })
    : null;
  return { info, before, after, project: createProject(after), redProject };
});

const problems: string[] = [];
const outputs: Files = {};
const save = (name: string, lines: string[]) => (outputs[name] = `${lines.join('\n')}\n`);

// --- 1. The bases and the solutions: tests with the real Vitest ---
function testAll(zone: string) {
  const jobs: Job[] = ACTS.map((act) => ({ id: act, now: MONDAY, files: stateOf(act) }));
  for (const { info, after, redProject } of solutions) {
    for (const run of stepOf(info).runs) {
      const files = run.of === 'red' ? (redProject?.files ?? {}) : after;
      jobs.push({
        id: `${keyOf(info)}#${run.id}`,
        now: run.now,
        files: { ...files, ...run.plant },
      });
    }
  }
  return runTests(jobs, zone);
}
const [tests, ...otherZones] = ZONES.map(testAll);
if (!tests) throw new Error('no time zones');
for (const other of otherZones) {
  if (JSON.stringify([...other]) !== JSON.stringify([...tests])) {
    problems.push('the tests give other results in another time zone');
  }
}

// --- 2. The bases ---
const bases: string[] = [`TypeScript ${ts.version}`, ''];
for (const act of ACTS) {
  const files = stateOf(act);
  const { errors } = createProject(files);
  const lines = Object.values(files).map((text) => text.trimEnd().split('\n').length);
  const results = tests.get(act) ?? [];
  const failed = results.filter((test) => !test.passed);
  bases.push(
    `${act}: ${lines.length} files, the longest has ${Math.max(...lines)} lines, ${errors.length} compiler errors, ${results.length - failed.length} of ${results.length} tests pass`,
    ...failed.map(({ name, error }) => `  fails: ${name}: ${error}`),
  );
  if (errors.length > 0) problems.push(`${act} does not compile: ${errors[0]?.message}`);
}
save('bases.txt', bases);

// --- 3. Every incident happens ---
save(
  'before.txt',
  BEFORE.map(({ act, what, is, from, ask }) => {
    const actual = ask(createProject(stateOf(from ?? act)));
    if (actual !== is) problems.push(`before: ${what}: ${String(actual)}, not ${String(is)}`);
    return `${act}: ${what} ${String(actual)}`;
  }),
);

/** What the reviewer writes: the first remark that asks for changes, or the ones of the approval. */
function remarksOf(step: Step, attempt: Attempt, passes: boolean): Remark[] {
  if (passes) return step.approval?.(attempt) ?? [];
  for (const { remark } of step.checks) {
    const found = remark?.(attempt);
    if (found) return [found];
  }
  return [];
}

// --- 4. Every solution against the checks of its step ---
const count: Record<string, Record<string, number>> = {};
const costs: string[] = [];
const table = (cells: (string | number)[]) =>
  String(cells[0]).padEnd(46) +
  cells
    .slice(1)
    .map((cell) => String(cell).padStart(9))
    .join('');
for (const step of STEPS) {
  const report: string[] = [];
  costs.push('', table([step.id, 'files', 'places', 'added', 'touched', 'tests']));
  for (const { info, before, after, project, redProject } of solutions) {
    if (info.step !== step.id) continue;
    const attempt = {
      project,
      red: redProject,
      tests: Object.fromEntries(
        step.runs.map(({ id }) => [id, tests.get(`${keyOf(info)}#${id}`) ?? []]),
      ),
    };
    const [first, ...others] = ZONES.map((zone) => {
      process.env.TZ = zone;
      return step.checks.map((check) => ({ check, why: check.run(attempt) }));
    });
    const results = first ?? [];
    if (others.some((other) => JSON.stringify(other) !== JSON.stringify(results))) {
      problems.push(`${keyOf(info)} changes with the time zone`);
    }
    const failed = results.filter(({ why }) => why !== null);
    const blocking = failed
      .filter(({ check }) => check.level === 'required')
      .map(({ check }) => check.id);
    const expected = info.failsOn ?? [];
    if ([...blocking].sort().join() !== [...expected].sort().join()) {
      problems.push(
        `${keyOf(info)} fails on [${blocking.join(', ')}], not on [${expected.join(', ')}]`,
      );
    }
    if ((info.kind === 'wrong') !== blocking.length > 0)
      problems.push(`${keyOf(info)} is ${info.kind}`);
    const remarks = remarksOf(step, attempt, blocking.length === 0);
    const reasons = remarks.map(({ reason }) => reason).join(', ');
    if (reasons !== (info.remarks ?? []).join(', ')) {
      problems.push(`${keyOf(info)}: the reviewer says [${reasons}]`);
    }
    report.push(
      `${info.name} (${info.kind}, on ${info.from}): ${blocking.length > 0 ? 'rejected' : 'accepted'}`,
      `  ${info.note}`,
      ...failed.map(
        ({ check, why }) => `  ${check.level === 'shown' ? 'shown' : 'fails'}: ${check.id}: ${why}`,
      ),
      ...remarks.flatMap((remark) => [
        `  Marina, ${remark.file}:${remark.line + 1}: ${after[remark.file]?.split('\n')[remark.line]?.trim()}`,
        ...commentFor(remark).map((text) => `    ${text}`),
      ]),
      '',
    );
    const act = step.id.slice(0, 4);
    const kinds = (count[act] ??= { valid: 0, weak: 0, wrong: 0 });
    kinds[info.kind] = (kinds[info.kind] ?? 0) + 1;
    const cost = costOf(before, after);
    costs.push(
      table([`  ${info.name}`, cost.files, cost.places, cost.added, cost.touched, cost.tests]),
    );
  }
  // Doing nothing must not pass, except in a pull request, which nobody has to merge.
  const start = solutions.find(({ info }) => info.step === step.id);
  if (start && !step.id.endsWith('/pr')) {
    const idle = { project: createProject(start.before), red: null, tests: {} };
    const missing = step.checks.filter(({ level, run }) => level === 'required' && run(idle));
    // The checks that only read the results of the tests have `nothing-added` for this.
    if (missing.length === 0) problems.push(`${step.id} passes with nothing done`);
  }
  save(`${step.id.replace('/', '-')}.txt`, report.slice(0, -1));
}
save('costs.txt', costs.slice(1));

// --- 5. What the story adds between our version of an act and the next base ---
const story: string[] = [];
ACTS.slice(1).forEach((act, index) => {
  const last = solutions
    .filter(({ info }) => info.team && info.step.startsWith(ACTS[index] ?? ''))
    .at(-1);
  if (!last) throw new Error(`No team version before ${act}`);
  const [from, to] = [last.after, stateOf(act)];
  story.push(`${act}, against ${keyOf(last.info)}:`);
  for (const path of [...new Set([...Object.keys(from), ...Object.keys(to)])].sort()) {
    if (from[path] === to[path]) continue;
    story.push(`  ${path in from ? (path in to ? 'changes' : 'removes') : 'adds'} ${path}`);
  }
  story.push('');
});
save('story.txt', story.slice(0, -1));

// --- 6. What the reviewer says is in the script, word by word, and is short ---
const script = readFileSync(join(root, '../../chapters/solid/script.md'), 'utf8');
for (const [reason, paragraphs] of Object.entries({
  ...Object.fromEntries(
    Object.entries(CHANGES).flatMap(([reason, times]) =>
      times.map((texts, index) => [`${reason} ${index + 1}`, texts]),
    ),
  ),
  ...APPROVALS,
  ...Object.fromEntries(Object.entries(NOT_YET).map(([id, text]) => [id, [text]])),
})) {
  if (paragraphs.length > 3) problems.push(`${reason} has more than three paragraphs`);
  for (const text of paragraphs) {
    if (!script.includes(text)) problems.push(`the script does not say (${reason}): ${text}`);
    if (text.split(/\s+/).length > 45) problems.push(`${reason} is longer than 45 words`);
  }
}
for (const { id, checks } of STEPS.filter(({ id }) => id.startsWith('act1/'))) {
  for (const check of checks) {
    if (!check.remark && !NOT_YET[check.id]) problems.push(`${id}: nobody says ${check.id}`);
  }
}

const totals = Object.entries(count).map(
  ([act, { valid, weak, wrong }]) => `${act}: ${valid} valid, ${weak} weak, ${wrong} wrong`,
);
save('summary.txt', [...totals, '', ...(problems.length ? problems : ['Everything as expected.'])]);

rmSync(join(root, 'outputs'), { recursive: true, force: true });
mkdirSync(join(root, 'outputs'));
for (const [name, text] of Object.entries(outputs))
  writeFileSync(join(root, 'outputs', name), text);
console.log(outputs['summary.txt']);
process.exitCode = problems.length > 0 ? 1 : 0;
