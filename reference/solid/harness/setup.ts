import { afterEach, vi } from 'vitest';

declare global {
  var httpPost: (url: string, body: object) => Record<string, string>;
}

const now = process.env.LUMEN_NOW;
if (!now) throw new Error('LUMEN_NOW is missing');
vi.setSystemTime(new Date(now));

let attempts = 0;
globalThis.httpPost = (url) => {
  attempts += 1;
  throw new Error(`There is no network in the tests: ${url}`);
};

// A test that hides the error of the network still used it.
afterEach(() => {
  const used = attempts;
  attempts = 0;
  if (used > 0) throw new Error(`This test tried to use the network ${used} time(s)`);
});
