import { describe, expect, it } from 'vitest';
import { lumenBuildHooks } from './build';

const files = (withLock: boolean): Record<string, string> => ({
  '/app/package.json': JSON.stringify({
    name: 'lumen-api',
    dependencies: { 'dbpool-lite': '^2.3.0' },
  }),
  ...(withLock
    ? {
        '/app/package-lock.json': JSON.stringify({
          packages: { 'node_modules/dbpool-lite': { version: '2.3.1' } },
        }),
      }
    : {}),
});

/** The `dbpool-lite` an install step leaves, today (2.4.0 is out). */
function installed(command: string, withLock: boolean): string | undefined {
  const result = lumenBuildHooks.run?.({
    command,
    files: files(withLock),
    workdir: '/app',
    env: {},
    now: Number.MAX_SAFE_INTEGER,
    context: '/home/dev/lumen-api',
    freeBytes: Infinity,
  });
  const text =
    result && 'files' in result
      ? result.files?.['/app/node_modules/dbpool-lite/package.json']
      : undefined;
  return text === undefined ? undefined : (JSON.parse(text) as { version: string }).version;
}

describe('npm in a build step', () => {
  it('npm install without the lockfile resolves now; with it, both install what it says', () => {
    expect(installed('npm install', false)).toBe('2.4.0');
    expect(installed('npm install', true)).toBe('2.3.1');
    expect(installed('npm ci', true)).toBe('2.3.1');
    expect(installed('npm ci', false)).toBeUndefined();
  });
});
