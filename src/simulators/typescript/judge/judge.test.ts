import { afterAll, describe, expect, it } from 'vitest';
import { createNodeJudge } from '../node';
import type { FixtureAnswer, FixtureRequest } from './fixture';

const source = () => import('./fixture.ts?sandboxed').then((module) => module.default);
const judge = createNodeJudge<FixtureRequest, FixtureAnswer>(source, { timeLimit: 500 });
afterAll(() => {
  judge.dispose();
});

const ask = async (request: FixtureRequest) => {
  const result = await judge.ask(request);
  if (result?.status !== 'done') throw new Error(JSON.stringify(result));
  return result.answer;
};
const call = async (code: string, ...names: string[]) =>
  (
    await ask({
      project: { 'src/a.ts': code },
      calls: names.map((name) => ({ name })),
      apart: true,
    })
  ).answers;

describe('the judge', () => {
  it('checks what is being typed with the same compiler', async () => {
    const result = await judge.check({ 'src/a.ts': 'export const a: number = "1";' });
    expect(result?.diagnostics.map(({ code }) => code)).toEqual([2322]);
    // The first check loads the compiler: slow with the other test files running.
  }, 20_000);

  it('tells only the escapes that were not in the baseline', async () => {
    const before = { 'src/a.ts': 'export const a = 1 as number;' };
    const after = { 'src/a.ts': 'export const a = 1 as number;\nexport const b: any = 2;' };
    const result = await judge.check(after, { baseline: before });
    expect(result?.escapes.map(({ kind, line }) => [kind, line])).toEqual([['any', 2]]);
  });

  it('runs the code with the surroundings of the course, and no others', async () => {
    const code = `export const now = () => new Date().toISOString();
export const given = () => (globalThis as any).ping();
export const none = () => typeof (globalThis as any).postMessage + typeof (globalThis as any).fetch;`;
    expect(await call(code, 'now', 'given', 'none')).toEqual([
      '2027-01-18T13:00:00.000Z',
      'pong',
      'undefinedfunction',
    ]);
  });

  it('says where the code broke, in the TypeScript file', async () => {
    const code = `export function f(): number {\n  const cart: any = undefined;\n  return cart.total;\n}`;
    expect(await call(code, 'f')).toEqual([
      {
        message: "Cannot read properties of undefined (reading 'total')",
        at: { file: 'src/a.ts', line: 3, column: 15 },
      },
    ]);
  });

  it('lets the code change what it receives, for as long as that load lives', async () => {
    const project = {
      'src/a.ts': 'export const f = (cart: { lines: number[] }) => cart.lines.push(3);',
    };
    const calls = [{ name: 'f' }, { name: 'f' }];
    expect((await ask({ project, calls })).answers).toEqual([3, 4]);
    expect((await ask({ project, calls, apart: true })).answers).toEqual([3, 3]);
  });

  it('runs the tests and tells each result', async () => {
    const project = {
      'src/a.test.ts': `import { expect, test } from 'vitest';
test('adds', () => expect(1 + 1).toBe(2));
test('fails', () => expect(1).toBe(2));`,
    };
    expect((await ask({ project, tests: true })).tests).toEqual([
      { name: 'adds', status: 'passed', message: undefined },
      { name: 'fails', status: 'failed', message: 'expected 1 to be 2 // Object.is equality' },
    ]);
  });

  it('forgets what the code did to the language, between one run and the next', async () => {
    const dirty = `export function f() {
  (Array.prototype as any).map = () => 'mine';
  (globalThis as any).leftover = 1;
  Date.now = () => 0;
  return 1;
}`;
    expect(await call(dirty, 'f')).toEqual([1]);
    const code = `export const map = () => [1].map((n) => n + 1);
export const leftover = () => typeof (globalThis as any).leftover;
export const now = () => Date.now();`;
    expect(await call(code, 'map', 'leftover', 'now')).toEqual([
      [2],
      'undefined',
      Date.parse('2027-01-18T13:00:00Z'),
    ]);
  });

  it('throws the sandbox away when the code froze the language', async () => {
    expect(await call('export const f = () => !!Object.freeze(Array.prototype);', 'f')).toEqual([
      true,
    ]);
    const code = 'export const f = () => Object.isFrozen(Array.prototype);';
    expect(await call(code, 'f')).toEqual([false]);
  });

  it('stops a loop, says where it was, and goes on with the next question', async () => {
    const project = {
      'src/a.ts': 'export function loop() { for (;;); }\nexport const f = () => 1;',
    };
    const result = await judge.ask({ project, calls: [{ name: 'loop' }] });
    expect(result).toEqual({ status: 'timeout', at: 'loop' });
    expect((await ask({ project, calls: [{ name: 'f' }] })).answers).toEqual([1]);
  });

  it('stops a loop in a test, and names the test', async () => {
    const project = {
      'src/a.test.ts': `import { test } from 'vitest';\ntest('never ends', () => { for (;;); });`,
    };
    const result = await judge.ask({ project, tests: true });
    expect(result).toEqual({ status: 'timeout', at: 'src/a.test.ts > never ends' });
  });

  it('drops a question that a later one replaces before it starts', async () => {
    const project = { 'src/a.ts': 'export const f = () => 1;' };
    const question = { project, calls: [{ name: 'f' }] };
    const results = await Promise.all([
      judge.ask(question, { replaces: 'save' }),
      judge.ask(question, { replaces: 'save' }),
      judge.ask(question, { replaces: 'save' }),
    ]);
    expect(results.map((result) => result?.status)).toEqual(['done', undefined, 'done']);
  });

  it('rejects when the course itself fails, and keeps working', async () => {
    await expect(
      judge.ask({ calls: [{ name: 'f' }] } as unknown as FixtureRequest),
    ).rejects.toThrow('TypeError');
    expect(await call('export const f = () => 1;', 'f')).toEqual([1]);
  });

  it('settles what was waiting when it is closed', async () => {
    const other = createNodeJudge<FixtureRequest, FixtureAnswer>(source);
    const waiting = other.ask({ project: {} });
    other.dispose();
    expect(await waiting).toBeNull();
    await expect(other.ask({ project: {} })).rejects.toThrow('closed');
  });
});
