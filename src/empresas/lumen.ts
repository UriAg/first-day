import type { Company } from './tipos';

/** Lumen: una tienda online ficticia. Es la empresa del curso Docker. */
export const LUMEN = {
  slug: 'lumen',
  name: 'Lumen',
  business: 'tienda online',
  machine: 'Notebook de Lumen',
  user: 'dev',
  people: {
    lucia: {
      id: 'lucia',
      name: 'Lucía',
      title: 'Tech lead',
      initials: 'LU',
      color: '#b4568c',
    },
  },
  sites: {
    store: 'https://lumen.example',
    wiki: 'https://wiki.lumen.example',
  },
} as const satisfies Company;
