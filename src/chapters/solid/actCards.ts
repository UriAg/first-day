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
  act2: {
    title: 'Acto 2: Terminaba a las 21',
    assumes:
      'Este acto asume que sabés exportar una función y usarla en otro archivo, y que la regla del cupón vive en `src/coupons/discount.ts`.',
    preview: {
      summary:
        'Un cupón dejó de andar tres horas antes y hoy ya nadie puede repetirlo. Escribís un test que vive en el domingo, y arreglás un mail que sale cuando no debe.',
      topics: [
        'Leer y escribir un test',
        'Pasar la hora como parámetro',
        'Probar sin llamar al proveedor',
        'DIP',
      ],
      uses: ['test', 'expect', 'new Date'],
    },
  },
} satisfies Record<string, Omit<ActChoice, 'index'>>;

/**
 * The acts to pick in the catalog, by their place in the chapter. Act 1 starts from the Prologue,
 * which is 0.
 */
export const SOLID_ACTS: ActChoice[] = Object.values(ACT_CARDS).map((card, i) => ({
  index: i === 0 ? 0 : i + 1,
  ...card,
}));

/** The act that opens the Playground once it is done: Act 5, the last one. */
export const PLAYGROUND_ACT = 5;
