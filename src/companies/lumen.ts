import type { Company } from './types';

/** Lumen: a fictional online store. The company of the Docker and SOLID courses. */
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
    // From the SOLID course: the player's lead in the API team. She does not appear in Docker's.
    marina: {
      id: 'marina',
      name: 'Marina',
      title: 'Tech lead de API',
      initials: 'MA',
      color: '#7a4fc0',
    },
    // From the SOLID course: invoices, refunds and money that came in or did not.
    vera: {
      id: 'vera',
      name: 'Vera',
      title: 'Administración',
      initials: 'VE',
      color: '#8a6d1f',
    },
  },
  channels: {
    // The developers' channel: where Lucía, Nico and the user talk through a problem. Its id is
    // the one saved progress already uses.
    team: {
      id: 'plataforma',
      name: 'Devs',
      subtitle: 'Lucía, Nico y vos',
      initials: 'DV',
      color: '#2f7d6d',
    },
    // Support's channel, with everyone: Caro reports there and gets quick, plain answers.
    tickets: {
      id: 'tickets',
      name: 'Tickets',
      subtitle: 'Soporte y el equipo',
      initials: 'TK',
      color: '#c0703a',
    },
  },
  sites: {
    store: 'https://lumen.example',
    staging: 'https://staging.lumen.example',
    wiki: 'https://wiki.lumen.example',
    /** The repos and their pull requests. */
    git: 'https://git.lumen.example',
  },
} as const satisfies Company;
