import { LUMEN } from './lumen';
import type { Company } from './tipos';

export type { Company, Person } from './tipos';
export { LUMEN } from './lumen';

/** Todas las empresas, por slug. */
export const companies: Record<string, Company> = {
  [LUMEN.slug]: LUMEN,
};
