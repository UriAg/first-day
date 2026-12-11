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
    // Act 4: "Nico · API", the API team's backend dev (script, "Act 4 conventions").
    nico: {
      id: 'nico',
      name: 'Nico',
      title: 'API',
      initials: 'NI',
      color: '#2f9e6e',
    },
  },
  channels: {
    // The team's channel: where Lucía and Nico talk with each other in front of the user.
    team: {
      id: 'plataforma',
      name: 'Equipo Plataforma',
      subtitle: 'Canal del equipo',
      initials: 'EP',
      color: '#2f7d6d',
    },
  },
  sites: {
    store: 'https://lumen.example',
    staging: 'https://staging.lumen.example',
    wiki: 'https://wiki.lumen.example',
  },
} as const satisfies Company;
