import { AssertionError } from './expect';
import { pretty } from './inspect';
import type { CompiledProject, RunError } from './protocol';
import { projectStack } from './source-map';

/** An error that already knows its place, such as a file that could not be parsed. */
export class PlacedError extends Error {
  constructor(
    message: string,
    readonly place: { file: string; line: number; column: number },
  ) {
    super(message);
  }
}

export function toRunError(thrown: unknown, project: CompiledProject): RunError {
  try {
    if (!(thrown instanceof Error)) {
      const text = typeof thrown === 'object' ? pretty(thrown, { line: true }) : String(thrown);
      const type = typeof thrown === 'object' ? thrown?.constructor?.name : undefined;
      return { name: 'Unknown Error', message: text, ...(type ? { type } : {}), stack: [] };
    }
    const stack =
      thrown instanceof PlacedError ? [thrown.place] : projectStack(thrown.stack ?? '', project);
    const [at] = stack;
    return {
      name: String(thrown.name),
      message: readable(thrown),
      ...(thrown.constructor?.name ? { type: thrown.constructor.name } : {}),
      ...(thrown instanceof AssertionError && thrown.diff ? { diff: thrown.diff } : {}),
      ...(at ? { at } : {}),
      stack,
    };
  } catch {
    // An error whose own getters throw.
    return { name: 'Unknown Error', message: 'Failed to fully serialize error', stack: [] };
  }
}

/**
 * The engine names things as they are in the emitted JavaScript: `(0, pay_1.fee) is not a function`
 * is `fee is not a function` for who reads the TypeScript.
 */
function readable(error: Error): string {
  const message = String(error.message);
  if (!(error instanceof TypeError)) return message;
  return message
    .replace(/\(0 ?, ?\w+_\d+\.(\w+)\)/g, '$1')
    .replace(/\b\w+_\d+\.(\w+)/g, '$1')
    .replace(/\bexports\.(\w+)/g, '$1');
}
