import type { TestFileResult } from './types';

/** A file without tests never got to them: it could not be loaded, or the run was stopped. */
export const hasFailed = ({ tests, errors }: TestFileResult) =>
  errors.length > 0 || tests.length === 0 || tests.some((test) => test.status === 'failed');
