import { notAvailable } from './honest';

export type TestBody = (context: unknown) => unknown;

export interface TestCase {
  kind: 'test';
  name: string;
  body: TestBody;
  timeout: number;
}

export interface Suite {
  kind: 'suite';
  name: string;
  children: (Suite | TestCase)[];
  body?: () => unknown;
}

export const DEFAULT_TIMEOUT = 5000;

/** What `describe` and `it` declare while a test file loads. */
export class Collector {
  readonly root: Suite = { kind: 'suite', name: '', children: [] };
  private current: Suite | undefined = this.root;

  readonly describe = (name: unknown, body?: unknown): void => {
    if (typeof body !== 'function') throw notAvailable('describe sin una función');
    this.open('describe').children.push({
      kind: 'suite',
      name: nameOf(name),
      children: [],
      body: body as () => unknown,
    });
  };

  readonly test = (name: unknown, body?: unknown, timeout?: unknown): void => {
    const suite = this.open('test');
    if (typeof body !== 'function') throw notAvailable('it sin una función');
    suite.children.push({
      kind: 'test',
      name: nameOf(name),
      body: body as TestBody,
      timeout: typeof timeout === 'number' ? timeout : DEFAULT_TIMEOUT,
    });
  };

  /** Runs the `describe` bodies, in Vitest's order: each one after the block that holds it. */
  async collect(suite: Suite = this.root): Promise<void> {
    this.current = suite;
    await suite.body?.();
    for (const child of suite.children) if (child.kind === 'suite') await this.collect(child);
    this.current = undefined;
  }

  private open(what: 'describe' | 'test'): Suite {
    if (this.current) return this.current;
    const word = what === 'test' ? 'test' : 'suite';
    throw new Error(
      `Calling the ${word} function inside another test function is not allowed. Please put it inside "describe" or "suite" so it can be properly collected.`,
    );
  }
}

const nameOf = (name: unknown) =>
  typeof name === 'function' ? name.name || '<anonymous>' : String(name);

export function emptySuites(suite: Suite): Suite[] {
  const nested = suite.children.flatMap((child) =>
    child.kind === 'suite' ? emptySuites(child) : [],
  );
  return suite.children.length === 0 ? [suite] : nested;
}
