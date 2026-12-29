import { honest } from './honest';

export const MOCK_NAME = 'vi.fn()';

export type AnyMock = ((...args: unknown[]) => unknown) & { mock: { calls: unknown[][] } };

const mocks = new WeakSet<object>();

export const isMock = (value: unknown) => typeof value === 'function' && mocks.has(value);

/** `vi.fn`: records its calls and runs the implementation, if it was given one. */
export function createMock(implementation?: (...args: unknown[]) => unknown): AnyMock {
  const calls: unknown[][] = [];
  const mock = function (this: unknown, ...args: unknown[]) {
    calls.push(args);
    return implementation?.apply(this, args);
  };
  const state = honest({ calls }, (property) => `vi.fn().mock.${property}`);
  const proxy = honest(Object.assign(mock, { mock: state }), (name) => `vi.fn().${name}`);
  mocks.add(proxy);
  return proxy;
}
