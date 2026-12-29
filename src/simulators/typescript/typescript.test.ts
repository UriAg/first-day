import { describe, expect, it } from 'vitest';
import { createNodeProjectClient } from './node';
import type { Project } from './project';
import type { CallSpec } from './runtime/protocol';

const client = createNodeProjectClient();

const check = async (project: Project, baseline?: Project) => {
  const result = await client.check(project, baseline ? { baseline } : {});
  if (!result) throw new Error('replaced');
  return result;
};
const run = async (project: Project, files = ['src/a.test.ts'], timeLimit?: number) => {
  const options = timeLimit === undefined ? {} : { timeLimit };
  const result = await client.run(project, { kind: 'tests', files }, options);
  if (!result) throw new Error('replaced');
  return result;
};
const call = async (project: Project, ...calls: CallSpec[]) => {
  const result = await client.run(project, { kind: 'calls', calls });
  if (!result) throw new Error('replaced');
  return result;
};
/** Runs the body of one exported function `f` and returns what came out. */
const evaluate = async (body: string, args: unknown[] = []) => {
  const { calls } = await call(
    { 'src/a.ts': `export function f(...args: any[]): unknown { ${body} }` },
    { module: 'src/a.ts', export: 'f', args },
  );
  const [outcome] = calls;
  if (!outcome?.ok) throw new Error(outcome?.error.message ?? 'never ran');
  return outcome.value;
};
const codes = async (project: Project) => (await check(project)).diagnostics.map((d) => d.code);

const PAY = `export type Pay = { kind: 'card'; n: number } | { kind: 'cash' };
export function fee(pay: Pay): number {
  switch (pay.kind) {
    case 'card':
      return pay.n * 0.03;
    case 'cash':
      return 0;
    default: {
      const never: never = pay;
      return never;
    }
  }
}
`;
const PAY_TEST = `import { describe, expect, it } from 'vitest';
import { fee } from './pay';

describe('fee', () => {
  it('charges cards', () => {
    expect(fee({ kind: 'card', n: 100 })).toBe(3);
  });
  it('fails', () => {
    expect(fee({ kind: 'cash' })).toBe(1);
  });
});
`;

describe('check', () => {
  it('accepts a correct project, with its tests', async () => {
    const result = await check({ 'src/pay.ts': PAY, 'src/pay.test.ts': PAY_TEST });
    expect(result.diagnostics).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('a new case in a union breaks the switch that forgot it, with file, line and column', async () => {
    const { ok, diagnostics } = await check({
      'src/pay.ts': PAY.replace("{ kind: 'cash' }", "{ kind: 'cash' } | { kind: 'qr' }"),
    });
    expect(ok).toBe(false);
    expect(diagnostics).toEqual([
      {
        file: 'src/pay.ts',
        line: 9,
        column: 13,
        endLine: 9,
        endColumn: 18,
        code: 2322,
        message: `Type '{ kind: "qr"; }' is not assignable to type 'never'.`,
      },
    ]);
  });

  it('reports a missing method, a missing file, a syntax error and a strict error', async () => {
    const iface = 'export interface S { pay(): void; refund(): void }\n';
    expect(await codes({ 'a.ts': `${iface}export class A implements S { pay() {} }` })).toEqual([
      2420,
    ]);
    expect(await codes({ 'a.ts': "import { x } from './nope';\nx();" })).toEqual([2307]);
    expect(await codes({ 'a.ts': 'const = 3;' })).toContain(1134);
    expect(await codes({ 'a.ts': 'export function f(x) { return x; }' })).toEqual([7006]);
  });

  it('knows the language and the console, not the browser nor Node', async () => {
    expect(await codes({ 'a.ts': "console.log([1].at(0), 'a'.replaceAll('a', 'b'));" })).toEqual(
      [],
    );
    for (const name of [
      "fetch('/x')",
      'setTimeout(() => {}, 1)',
      'document.title',
      'process.env',
    ]) {
      const [code] = await codes({ 'a.ts': `${name};` });
      expect([2304, 2584, 2591, 2580], name).toContain(code);
    }
  });

  it('gives the same answer when only one file changed since the last check', async () => {
    const project = {
      'a.ts': 'export const a: number = 1;',
      'b.ts': "import { a } from './a';\nexport const b: number = a;",
    };
    expect((await check(project)).ok).toBe(true);
    expect(await codes({ ...project, 'a.ts': "export const a: string = '1';" })).toEqual([2322]);
    expect((await check(project)).ok).toBe(true);
  });

  it('does not say where the compiler keeps the project', async () => {
    const { diagnostics } = await check({
      'a.ts': 'const a = 1;',
      'b.ts': "import { b } from './a';\nb;",
    });
    expect(diagnostics.map((d) => d.message).join()).not.toContain('/project/');
  });
});

describe('type escapes', () => {
  const at = (project: Project, baseline?: Project) =>
    check(project, baseline).then(({ escapes }) =>
      escapes.map((e) => `${e.kind}:${e.line}:${e.column}`),
    );

  it('finds `any`, assertions and ts comments, not `as const`', async () => {
    const text = `const a: any = 1;
const b = a as string;
const c = ['x'] as const;
// @ts-ignore
const d: string = 1;
const e = <number>a;
import { x as y } from './x';
`;
    expect(await at({ 'a.ts': text })).toEqual(['any:1:10', 'as:2:13', 'ts-ignore:4:1', 'as:6:11']);
  });

  it('does not count what was there, even if its line moved or changed', async () => {
    const before = { 'a.ts': 'export const a: any = 1;\n' };
    expect(await at({ 'b.ts': '\nexport const a: any = 1;\n' }, before)).toEqual([]);
    expect(await at({ 'a.ts': 'export const a: any = 2;\n' }, before)).toEqual([]);
    expect(await at({ 'a.ts': 'export const a: any = 1;\nlet z: any;\n' }, before)).toEqual([
      'any:2:8',
    ]);
  });

  it('does not make the check fail', async () => {
    expect((await check({ 'a.ts': 'export const a = 1 as any;' })).ok).toBe(true);
  });
});

describe('import graph', () => {
  it('has modules and edges, with types, re-exports, dynamic and unresolved imports', async () => {
    const { graph } = await check({
      'src/a.ts':
        "import type { T } from './t';\nimport { x } from './lib';\nexport * from './b';\nexport const y: T = x;\nexport const z = () => import('./b');\nimport 'left-pad';\n",
      'src/t.ts': 'export type T = number;',
      'src/b.ts': 'export {};',
      'src/lib/index.ts': 'export const x = 1;',
    });
    expect(graph.modules).toEqual(['src/a.ts', 'src/b.ts', 'src/lib/index.ts', 'src/t.ts']);
    expect(graph.edges.map(({ to, kind, line, typeOnly }) => [to, kind, line, typeOnly])).toEqual([
      ['src/t.ts', 'import', 1, true],
      ['src/lib/index.ts', 'import', 2, false],
      ['src/b.ts', 'export', 3, false],
      ['src/b.ts', 'dynamic', 5, false],
      [null, 'import', 6, false],
    ]);
  });
});

describe('running tests', () => {
  it('passes and fails test by test, with the line in the TypeScript', async () => {
    const result = await run({ 'src/pay.ts': PAY, 'src/pay.test.ts': PAY_TEST }, [
      'src/pay.test.ts',
    ]);
    expect(result).toMatchObject({ status: 'done', ok: false });
    expect(result.files).toEqual([
      {
        file: 'src/pay.test.ts',
        errors: [],
        tests: [
          { name: ['fee', 'charges cards'], status: 'passed' },
          {
            name: ['fee', 'fails'],
            status: 'failed',
            error: {
              name: 'AssertionError',
              type: 'AssertionError',
              message: 'expected +0 to be 1 // Object.is equality',
              diff: '- Expected\n+ Received\n\n- 1\n+ 0',
              at: { file: 'src/pay.test.ts', line: 9, column: 35 },
              stack: [{ file: 'src/pay.test.ts', line: 9, column: 35 }],
            },
          },
        ],
      },
    ]);
  });

  it('runs a project with type errors, as Vitest does', async () => {
    const project = {
      'src/a.test.ts':
        "import { expect, it } from 'vitest';\nconst n: number = 'x';\nit('a', () => { expect(n).toBe('x'); });",
    };
    expect((await check(project)).ok).toBe(false);
    expect((await run(project)).ok).toBe(true);
  });

  it('stops a loop at the time limit and says where it was', async () => {
    const result = await run(
      {
        'src/a.test.ts':
          "import { it } from 'vitest';\nit('ok', () => {});\nit('loop', () => { while (true) {} });",
      },
      undefined,
      300,
    );
    expect(result).toMatchObject({ status: 'timeout', ok: false });
    expect(result.stoppedAt).toEqual({ file: 'src/a.test.ts', test: ['loop'] });
    expect(result.files[0]?.tests).toEqual([{ name: ['ok'], status: 'passed' }]);
  });

  it('stops a loop of promises too, and one at the top of a module', async () => {
    const loops = [
      "import { it } from 'vitest';\nit('a', async () => { while (true) await null; });",
      "import './loop';",
    ];
    for (const text of loops) {
      const project = { 'src/a.test.ts': text, 'src/loop.ts': 'while (true) {}' };
      expect((await run(project, undefined, 300)).status).toBe('timeout');
    }
  });

  it('a missing import, a syntax error and a file with no tests fail the file, not the run', async () => {
    const errorOf = async (text: string) => {
      const { ok, files } = await run({ 'src/a.test.ts': text });
      expect(ok).toBe(false);
      return files[0]?.errors[0];
    };
    expect(await errorOf("import { x } from './nope';\nx();")).toMatchObject({
      message: "Cannot find module './nope' imported from src/a.test.ts",
      at: { line: 1, column: 1 },
    });
    expect(await errorOf('\nconst = 3;')).toMatchObject({
      message:
        'Transform failed with 1 error:\n\nsrc/a.test.ts:2:7: Variable declaration expected.',
      at: { line: 2, column: 7 },
    });
    expect((await errorOf('export {};'))?.message).toBe(
      'No test suite found in file src/a.test.ts',
    );
  });

  it('in a circular import, what is not ready yet is undefined, as in Vitest', async () => {
    const test = (body: string) =>
      `import { q } from './m1';\nimport { expect, it } from 'vitest';\nit('a', () => { ${body} });`;
    const late = await run({
      'src/m1.ts': "import { b } from './m2';\nexport const a = 1;\nexport const q = () => b();",
      'src/m2.ts': "import { a } from './m1';\nexport const b = () => a;",
      'src/a.test.ts': test('expect(q()).toBe(1);'),
    });
    expect(late.ok).toBe(true);
    const early = await run({
      'src/m1.ts': "import { B } from './m2';\nexport class A {}\nexport const q = () => B;",
      'src/m2.ts': "import { A } from './m1';\nexport class B extends A {}",
      'src/a.test.ts': test('q();'),
    });
    expect(early.files[0]?.errors[0]).toMatchObject({
      name: 'TypeError',
      message: 'Class extends value undefined is not a constructor or null',
      at: { file: 'src/m2.ts', line: 2, column: 24 },
    });
  });

  it('names things as the TypeScript does, not as the emitted code', async () => {
    const { files } = await run({
      'src/x.ts': 'export const x: any = undefined;',
      'src/a.test.ts':
        "import { x } from './x';\nimport { it } from 'vitest';\nit('a', () => { x(); });",
    });
    expect(files[0]?.tests[0]?.error?.message).toBe('x is not a function');
  });

  it('keeps each file apart: its modules load again and its clock starts again', async () => {
    const file = `import { state } from './state';
import { expect, it, vi } from 'vitest';
it('a', () => {
  expect(state.n++).toBe(0);
  expect(new Date().getUTCFullYear()).toBe(2026);
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2030-01-01'));
});`;
    const result = await run(
      {
        'src/state.ts': 'export const state = { n: 0 };',
        'src/a.test.ts': file,
        'src/b.test.ts': file,
      },
      ['src/a.test.ts', 'src/b.test.ts'],
    );
    expect(result.ok).toBe(true);
    expect(result.files).toHaveLength(2);
  });

  it('fake time: set, read and given back', async () => {
    const { ok, files } = await run({
      'src/a.test.ts': `import { expect, it, vi } from 'vitest';
it('a', () => {
  const real = Date.now();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-24T23:30:00Z'));
  expect(new Date().toISOString()).toBe('2026-12-24T23:30:00.000Z');
  expect(new Date().getHours()).toBe(23);
  vi.useRealTimers();
  expect(Date.now()).toBe(real);
});`,
    });
    expect(files[0]?.tests[0]?.error).toBeUndefined();
    expect(ok).toBe(true);
  });

  it('waits for timers in simulated time, and gives up at the limit of the test', async () => {
    const started = Date.now();
    const result = await run({
      'src/a.test.ts': `import { expect, it } from 'vitest';
declare function setTimeout(run: () => void, ms: number): number;
it('waits', async () => {
  const before = Date.now();
  await new Promise<void>((done) => setTimeout(done, 3000));
  expect(Date.now() - before).toBe(3000);
});
it('never', async () => { await new Promise(() => {}); });`,
    });
    expect(Date.now() - started).toBeLessThan(2500);
    const [waits, never] = result.files[0]?.tests ?? [];
    expect(waits).toEqual({ name: ['waits'], status: 'passed' });
    expect(never?.error?.message).toMatch(/^Test timed out in 5000ms\.\nIf this is a long-running/);
    expect(result.attempts).toEqual([
      {
        kind: 'timer',
        api: 'setTimeout',
        detail: '3000',
        at: { file: 'src/a.test.ts', line: 5, column: 37 },
      },
    ]);
  });

  it('there is no network, and each attempt is recorded', async () => {
    const result = await run({
      'src/a.test.ts': `import { expect, it } from 'vitest';
declare const fetch: any, WebSocket: any;
it('fetch', async () => { await fetch('https://api.lumen.example/pay'); });
it('socket', () => { new WebSocket('wss://lumen.example'); });`,
    });
    const [fetched, socket] = result.files[0]?.tests ?? [];
    expect(fetched?.error).toMatchObject({ name: 'TypeError', message: 'fetch failed' });
    expect(socket?.error?.message).toContain('el código corre sin red');
    expect(result.attempts.map(({ api, detail }) => [api, detail])).toEqual([
      ['fetch', 'https://api.lumen.example/pay'],
      ['WebSocket', 'wss://lumen.example'],
    ]);
  });

  it('a rejection nobody handles fails the run, as in Vitest', async () => {
    const result = await run({
      'src/a.test.ts':
        "import { it } from 'vitest';\nit('a', () => { void Promise.reject(new Error('lost')); });",
    });
    expect(result.files[0]?.tests[0]?.status).toBe('passed');
    expect(result.unhandled).toMatchObject([{ message: 'lost' }]);
    expect(result.ok).toBe(false);
  });

  it('says so when it does not have a part of Vitest', async () => {
    const uses = [
      "it.each([1])('a', () => {})",
      'beforeEach(() => {})',
      "it('a', () => { expect(1).toBeOdd(); })",
      "it('a', () => { vi.spyOn({}, 'x'); })",
      "it('a', () => { expect.any(Number); })",
      "it('a', () => { vi.fn().mockReturnValue(1); })",
    ];
    for (const use of uses) {
      const { files } = await run({
        'src/a.test.ts': `import { beforeEach, expect, it, vi } from 'vitest';\n${use};`,
      });
      const error = files[0]?.errors[0] ?? files[0]?.tests[0]?.error;
      expect(error?.message, use).toMatch(/^simulador: `.+` todavía no está disponible/);
    }
  });

  it('a describe declared later runs after, nested names are kept, and an empty one fails', async () => {
    const { files } = await run({
      'src/a.test.ts': `import { describe, it } from 'vitest';
describe('one', () => { describe('two', () => { it('x', () => {}); }); it('y', () => {}); });
it('z', () => {});
describe('empty', () => {});`,
    });
    expect(files[0]?.tests.map((t) => t.name)).toEqual([['one', 'two', 'x'], ['one', 'y'], ['z']]);
    expect(files[0]?.errors.map((e) => e.message)).toEqual(['No test found in suite empty']);
  });
});

describe('calling functions', () => {
  it('returns values, thrown errors with their class, and says when an export is missing', async () => {
    const { ok, calls } = await call(
      {
        'src/a.ts': `export class Sold extends Error { override name = 'Sold'; }
export const add = (a: number, b: number) => a + b;
export function sell(): void { throw new Sold('No hay stock'); }`,
      },
      { module: 'src/a.ts', export: 'add', args: [1, 2] },
      { module: 'src/a.ts', export: 'sell' },
      { module: 'src/a.ts', export: 'nope' },
      { module: 'src/b.ts', export: 'add' },
    );
    expect(ok).toBe(false);
    expect(calls[0]).toEqual({ ok: true, value: 3 });
    expect(calls[1]).toMatchObject({
      reason: 'threw',
      error: {
        name: 'Sold',
        type: 'Sold',
        message: 'No hay stock',
        at: { file: 'src/a.ts', line: 3 },
      },
    });
    expect(calls[2]).toMatchObject({ reason: 'missing-export' });
    expect(calls[3]).toMatchObject({ reason: 'import-failed' });
  });

  it('dates, maps and undefined travel both ways and are the ones the code knows', async () => {
    const args = [
      new Date(0),
      new Map([['a', [1, undefined]]]),
      { n: NaN, s: new Set([1n]) },
      [-0],
    ];
    expect(await evaluate('return args;', args)).toEqual(args);
    expect(
      await evaluate(
        'return [args[0] instanceof Date, args[1] instanceof Map, args[3] instanceof Array, args[2].constructor === Object];',
        args,
      ),
    ).toEqual([true, true, true, true]);
  });

  it('awaits promises, and a cycle or a function does not break the result', async () => {
    expect(await evaluate('return Promise.resolve(5);')).toBe(5);
    expect(await evaluate('const a: any = { f() {} }; a.a = a; return a;')).toEqual({
      f: { $opaque: '[Function f]' },
      a: { $opaque: '[Circular]' },
    });
  });

  it('what one call leaves in memory the next one sees, and the next run does not', async () => {
    const project = { 'src/a.ts': 'let n = 0;\nexport const next = () => ++n;' };
    const next = { module: 'src/a.ts', export: 'next' };
    const values = (await call(project, next, next)).calls.map((c) => c.ok && c.value);
    expect(values).toEqual([1, 2]);
    expect((await call(project, next)).calls).toEqual([{ ok: true, value: 1 }]);
  });

  it('collects the console', async () => {
    const result = await call(
      {
        'src/a.ts':
          "class P { x = 1 }\nexport const f = () => { console.log('a %s', 1, { b: ['c'] }); console.error(new P()); };",
      },
      { module: 'src/a.ts', export: 'f' },
    );
    expect(result.console).toEqual([
      { level: 'log', text: "a 1 { b: [ 'c' ] }" },
      { level: 'error', text: 'P { x: 1 }' },
    ]);
  });
});

describe('the clock and the zone', () => {
  it('starts at the simulated time, or at the one it is given, and does not move', async () => {
    expect(await evaluate('return [Date.now(), new Date().toISOString(), Date.now()];')).toEqual([
      1796299200000,
      '2026-12-03T12:00:00.000Z',
      1796299200000,
    ]);
    const result = await client.run(
      { 'a.ts': 'export const f = () => new Date();' },
      { kind: 'calls', now: '2026-11-27T03:00:00Z', calls: [{ module: 'a.ts', export: 'f' }] },
    );
    expect(result?.calls).toEqual([{ ok: true, value: new Date('2026-11-27T03:00:00Z') }]);
  });

  it('gives what a computer in UTC gives, whatever the zone of this one', async () => {
    const zone = process.env.TZ;
    const body = `
      const d = new Date(2026, 11, 3, 1, 30);
      const texts = ['2026-12-03', '2026-12-03T01:30', '2026-12-03T01:30:00Z', '2026-12-03T01:30:00-03:00',
        'Dec 3, 2026', '2026-12-03 01:30', '12/3/2026', '3 Dec 2026 01:30 GMT-0300', 'Thu, 03 Dec 2026 01:30:00 GMT', 'nope', '2026-3-8 2:30'];
      const moved = new Date(d); moved.setHours(23, 5); moved.setDate(31);
      return [d.getTime(), d.getHours(), d.getDate(), d.getDay(), d.getTimezoneOffset(), String(d), d.toDateString(),
        d.toTimeString(), d.toLocaleString(), d.toLocaleDateString('es-AR'), d.toLocaleTimeString('es-AR', { hour12: false }),
        d.toLocaleString('es-AR', { timeZone: 'America/Argentina/Cordoba' }), new Intl.DateTimeFormat().format(d),
        new Intl.DateTimeFormat('es-AR', { dateStyle: 'full' }).format(d), Intl.DateTimeFormat().resolvedOptions().timeZone,
        texts.map((t) => new Date(t).getTime()), texts.map((t) => Date.parse(t)), moved.toISOString(),
        new Date(NaN).toString(), new Date(NaN).getHours(), (1234.5).toLocaleString(), d instanceof Date, new Date(99, 0).getFullYear(),
        d.constructor === Date, Object.prototype.toString.call(d), typeof Date(), JSON.stringify(d), d.getYear(), new Date(null).getTime(), new Date(2026, 2, 8, 2, 30).getHours()];`;
    try {
      process.env.TZ = 'UTC';
      const real = new Function(body)() as unknown; // the engine's own Date, on a computer in UTC
      for (const other of ['America/Argentina/Cordoba', 'America/New_York', 'Pacific/Kiritimati']) {
        process.env.TZ = other;
        expect(new Date(2026, 0).getTimezoneOffset()).not.toBe(0);
        expect(await evaluate(body), other).toEqual(real);
      }
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('a class that extends Date works, and random numbers repeat', async () => {
    expect(
      await evaluate(
        'class Day extends Date { next() { return new Day(this.getTime() + 864e5); } } const d = new Day(2026, 0, 1).next(); return [d instanceof Day, d.getDate()];',
      ),
    ).toEqual([true, 2]);
    const random = 'return [Math.random(), Math.random()];';
    expect(await evaluate(random)).toEqual(await evaluate(random));
  });

  it('there is nothing of Node or the browser at hand', async () => {
    expect(
      await evaluate(
        "return ['process', 'require', 'performance', 'crypto', 'postMessage', 'navigator', 'indexedDB'].filter((n) => n in globalThis);",
      ),
    ).toEqual([]);
  });
});

describe('the latest request wins', () => {
  const project = { 'a.ts': 'export const a = 1;' };
  const request = { kind: 'calls' as const, calls: [] };

  it('the one before resolves to null', async () => {
    const first = client.check(project);
    const second = client.check({ 'a.ts': 'const = 1' });
    expect(await first).toBeNull();
    expect((await second)?.ok).toBe(false);
  });

  it('a check does not cancel a run', async () => {
    const [ran, checked] = await Promise.all([client.run(project, request), client.check(project)]);
    expect(ran?.status).toBe('done');
    expect(checked?.ok).toBe(true);
  });

  it('a run replaced in the middle is stopped', async () => {
    const loop = { 'a.ts': 'while (true) {}' };
    const first = client.run(loop, { kind: 'tests', files: ['a.ts'] }, { timeLimit: 60_000 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const second = client.run(project, request);
    expect(await first).toBeNull();
    expect((await second)?.status).toBe('done');
  });
});
