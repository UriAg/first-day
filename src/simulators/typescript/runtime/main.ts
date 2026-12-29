import { DEFAULT_NOW, installClock, SimulatedClock } from './clock';
import { decodeValue, encodeValue } from './codec';
import { toRunError } from './errors';
import { expectModule } from './expect';
import { honest, notAvailable } from './honest';
import { createMock } from './mock';
import { Modules } from './modules';
import type { CompiledProject, Host, Place, RunEvent, RuntimeInput, TestResult } from './protocol';
import { installRealm } from './realm';
import { projectStack } from './source-map';
import { Collector, DEFAULT_TIMEOUT, emptySuites, type Suite, type TestCase } from './suite';
import { Timers } from './timers';

export type Runtime = ReturnType<typeof createRuntime>;

/**
 * Prepares the realm it is evaluated in, and runs projects there, one at a time. It reports each
 * step as it happens, so a loop that never ends still says where it was.
 */
export function createRuntime(host: Host, post: (event: RunEvent) => void) {
  let project: CompiledProject = {};
  const fail = (error: unknown, of = project) => toRunError(error, of);
  Error.stackTraceLimit = 50;

  const timers = new Timers();
  const clock = new SimulatedClock(DEFAULT_NOW, timers);
  const resetRealm = installRealm(globalThis, timers, {
    console: (line) => {
      post({ type: 'console', line });
    },
    attempt: (attempt, stack) => {
      const at: Place | undefined = projectStack(stack, project)[0];
      post({ type: 'attempt', attempt: at ? { ...attempt, at } : attempt });
    },
  });
  installClock(globalThis, clock);
  host.onUnhandled((error) => {
    post({ type: 'unhandled', error: fail(error) });
  });

  /** The project that runs from now on, and its moment. */
  const use = (next: CompiledProject, now: number): void => {
    project = next;
    timers.reset();
    clock.restart(now);
    resetRealm();
  };

  const turn = () =>
    new Promise<void>((resolve) => {
      host.turn(resolve);
    });

  /** Waits for a result; the timers it waits for fire at once. */
  const settle = async (value: unknown, limit: number): Promise<{ value: unknown } | undefined> => {
    if (typeof (value as PromiseLike<unknown> | null | undefined)?.then !== 'function') {
      return { value };
    }
    let outcome: (() => { value: unknown }) | undefined;
    Promise.resolve(value).then(
      (result: unknown) => (outcome = () => ({ value: result })),
      (error: unknown) =>
        (outcome = () => {
          throw error;
        }),
    );
    const end = timers.elapsed + limit;
    for (;;) {
      await turn();
      if (outcome) return outcome();
      try {
        if (!timers.fireNext(end)) return undefined;
      } catch (error) {
        post({ type: 'unhandled', error: fail(error) });
      }
    }
  };

  const runTest = async (
    test: TestCase,
    name: string[],
    afterEach?: () => void,
  ): Promise<TestResult> => {
    const result = await runBody(test, name);
    try {
      afterEach?.();
      return result;
    } catch (error) {
      return result.status === 'failed' ? result : { name, status: 'failed', error: fail(error) };
    }
  };

  const runBody = async (test: TestCase, name: string[]): Promise<TestResult> => {
    try {
      const settled = await settle(test.body({ expect: expectModule }), test.timeout);
      if (settled) return { name, status: 'passed' };
      throw new Error(
        `Test timed out in ${test.timeout}ms.\nIf this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".`,
      );
    } catch (error) {
      return { name, status: 'failed', error: fail(error) };
    }
  };

  const runSuite = async (
    file: string,
    suite: Suite,
    above: string[],
    afterEach?: () => void,
  ): Promise<void> => {
    for (const child of suite.children) {
      const name = [...above, child.name];
      if (child.kind === 'suite') {
        await runSuite(file, child, name, afterEach);
        continue;
      }
      post({ type: 'test-start', file, name });
      post({ type: 'test-end', file, result: await runTest(child, name, afterEach) });
    }
  };

  const runTestFile = async (file: string, afterEach?: () => void): Promise<void> => {
    post({ type: 'file-start', file });
    timers.reset();
    clock.useReal();
    const collector = new Collector();
    try {
      new Modules(project, { vitest: vitestModule(collector, timers, clock) }).load(file);
      await collector.collect();
    } catch (error) {
      post({ type: 'file-error', file, error: fail(error) });
      return;
    }
    for (const suite of emptySuites(collector.root)) {
      const message =
        suite === collector.root
          ? `No test suite found in file ${file}`
          : `No test found in suite ${suite.name}`;
      post({ type: 'file-error', file, error: { name: 'Error', message, stack: [] } });
    }
    await runSuite(file, collector.root, [], afterEach);
  };

  const runCalls = async (calls: NonNullable<RuntimeInput['calls']>): Promise<void> => {
    const modules = new Modules(project, {});
    for (const [index, call] of calls.entries()) {
      post({ type: 'call-start', index });
      let reason: 'import-failed' | 'missing-export' | 'threw' = 'import-failed';
      try {
        const loaded = modules.load(call.module);
        reason = 'missing-export';
        const target = Object.hasOwn(loaded, call.export) ? loaded[call.export] : undefined;
        if (typeof target !== 'function') {
          throw new Error(
            `simulador: \`${call.module}\` no exporta una función \`${call.export}\`.`,
          );
        }
        reason = 'threw';
        const args = decodeValue(call.args) as unknown[];
        const settled = await settle(
          (target as (...a: unknown[]) => unknown)(...args),
          DEFAULT_TIMEOUT,
        );
        if (settled) {
          post({ type: 'call-end', index, value: encodeValue(settled.value) });
        } else {
          const error = new Error(`simulador: la promesa de \`${call.export}\` nunca se resolvió.`);
          post({ type: 'call-failed', index, reason: 'never-settled', error: fail(error) });
        }
      } catch (error) {
        post({ type: 'call-failed', index, reason, error: fail(error) });
      }
    }
  };

  /** Rejections nobody handled are told one task later. */
  const settleRejections = async () => {
    await turn();
    await turn();
  };

  return { use, runTestFile, runCalls, settleRejections, fail };
}

/** The entry of a sandbox for one run: loads the project, runs what was asked, and ends. */
export async function start(host: Host, inputText: string): Promise<void> {
  const input = JSON.parse(inputText) as RuntimeInput; // parsed here, its arrays are this realm's
  const post = (event: RunEvent) => {
    host.post(JSON.stringify(event));
  };
  const runtime = createRuntime(host, post);
  runtime.use(input.project, input.now);
  post({ type: 'ready' });
  for (const file of input.tests ?? []) await runtime.runTestFile(file);
  if (input.calls) await runtime.runCalls(input.calls);
  await runtime.settleRejections();
  post({ type: 'done' });
}

function vitestModule(collector: Collector, timers: Timers, clock: SimulatedClock) {
  const vi = {
    fn: createMock,
    useFakeTimers(options?: { now?: number | Date }) {
      timers.fake = true;
      clock.set(options?.now === undefined ? clock.now() : new Date(options.now).getTime());
      return viModule;
    },
    setSystemTime(time: number | string | Date) {
      clock.set(new Date(time).getTime());
      return viModule;
    },
    useRealTimers() {
      timers.fake = false;
      clock.useReal();
      return viModule;
    },
  };
  const viModule: typeof vi = honest(vi, (name) => `vi.${name}`);
  const modifiers = (declare: object, api: string) =>
    new Proxy(declare, {
      get(target, property, receiver) {
        if (typeof property === 'symbol' || property in target) {
          return Reflect.get(target, property, receiver) as unknown;
        }
        throw notAvailable(`${api}.${property}`);
      },
    });
  const test = modifiers(collector.test, 'it');
  return honest(
    {
      __esModule: true,
      describe: modifiers(collector.describe, 'describe'),
      it: test,
      test,
      expect: expectModule,
      vi: viModule,
    },
    (name) => `${name} (de vitest)`,
  );
}
