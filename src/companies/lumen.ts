import type { Company } from './types';

/** Lumen: a fictional online store. The company of the Docker course. */
export const LUMEN = {
  slug: 'lumen',
  name: 'Lumen',
  business: 'tienda online',
  machine: 'Notebook de Lumen',
  color: '#e0803a',
  user: 'dev',
  people: {
    lucia: {
      id: 'lucia',
      name: 'Lucía',
      title: 'Tech lead',
      initials: 'LU',
      color: '#b4568c',
    },
    caro: {
      id: 'caro',
      name: 'Caro',
      title: 'Soporte',
      initials: 'CA',
      color: '#3a7bd5',
    },
  },
  sites: {
    store: 'https://lumen.example',
    wiki: 'https://wiki.lumen.example',
  },
} as const satisfies Company;
