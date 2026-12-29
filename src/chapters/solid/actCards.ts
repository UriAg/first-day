/**
 * What the catalog shows of each act. It is apart from the acts so the catalog can show it without
 * loading the course: nothing here may import the acts, the worlds or the simulator.
 */
import type { ActChoice } from '../../engine';

export const ACT_CARDS = {
  act1: {
    title: 'Acto 1: Decía 40.000',
    preview: {
      summary:
        'El carrito le dijo $ 40.000 a una clienta y le cobraron $ 45.000. Encontrás la regla que uno de los dos no conoce y decidís dónde tiene que vivir.',
      topics: [
        'Buscar una regla copiada',
        'Compartirla entre archivos',
        'Qué se junta y qué no',
        'SRP',
      ],
      uses: ['import', 'export', 'filter'],
    },
  },
} satisfies Record<string, Omit<ActChoice, 'index'>>;

/** The acts to pick in the catalog, by their place in the chapter (0 is the Prologue). */
export const SOLID_ACTS: ActChoice[] = [{ index: 0, ...ACT_CARDS.act1 }];

/** The act that opens the Playground once it is done: Act 5, the last one. */
export const PLAYGROUND_ACT = 5;
