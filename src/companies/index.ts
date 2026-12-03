import { LUMEN } from './lumen';
import type { Company } from './types';

export type { Company, Person } from './types';
export { LUMEN } from './lumen';

/** All companies, by slug. */
export const companies: Record<string, Company> = {
  [LUMEN.slug]: LUMEN,
};
