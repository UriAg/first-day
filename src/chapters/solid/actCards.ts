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
        'Tu primer día en el equipo API. A una clienta le cobraron más de lo que decía el carrito. Lo arreglás, lo probás en tu máquina y lo defendés en una revisión.',
      topics: [
        'Compartir una regla entre archivos',
        'Qué se junta y qué se separa',
        'Que te revisen una PR',
        'SRP',
      ],
      uses: ['import', 'export'],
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
  act3: {
    title: 'Acto 3: Lo esperé en casa',
    assumes:
      'Este acto asume que sabés buscar en todo el proyecto, usar una función de otro archivo y leer el resultado de los tests.',
    preview: {
      summary:
        'Agregás el retiro en el local, y un cliente se queda esperando en su casa. Hacés que olvidarse un lugar no compile, y ese mismo día llega otro envío nuevo.',
      topics: [
        'Tipos con una lista de valores',
        'Que el compilador marque lo que falta',
        'Un caso nuevo o una pregunta nueva',
        'OCP',
      ],
      uses: ['switch', 'Record', 'never'],
    },
  },
  act4: {
    title: 'Acto 4: Pagado, pero no',
    assumes:
      "Este acto asume que sabés leer un test, pasar una función como parámetro y leer un tipo con una lista de valores, como `'paid' | 'rejected'`.",
    preview: {
      summary:
        'Entra un segundo proveedor de pagos que contesta algo que el primero nunca dijo. Lo que elijas contestar decide si el pedido sale, se cancela o espera.',
      topics: [
        'Un contrato es más que sus tipos',
        'Los mismos tests para dos proveedores',
        'Pedir solo lo que se usa',
        'LSP e ISP',
      ],
      uses: ['interface', 'describe', '?'],
    },
  },
  act5: {
    title: 'Acto 5: Un caso especial más',
    assumes:
      'Este acto asume que sabés mover una función a otro archivo, leer los tests y los problemas del compilador, y que un pago puede quedar `paid`, `rejected` o `pending`.',
    preview: {
      summary:
        'Un regalo llegó con el precio en el paquete. Decidís si sumás una opción más a una función que ya tiene cinco o si sacás un documento de ahí, y vivís con lo que elegiste.',
      topics: [
        'Funciones con muchas opciones',
        'Deshacer sin romper',
        'Cuándo una pieza compartida conviene',
        'Dónde va cada cambio',
      ],
      uses: ['boolean', 'interface', 'import'],
    },
  },
} satisfies Record<string, Omit<ActChoice, 'index'>>;

/**
 * How many acts the course offers. The others stay in the repo, with their tests, and nobody can
 * reach them: they still save without publishing, and speak of a window that is gone. Each one comes
 * back when it is rewritten, by raising this number. The Playground comes back with the last one.
 */
export const ACTS_OFFERED = 1;

/**
 * The acts to pick in the catalog, by their place in the chapter. Act 1 starts from the Prologue,
 * which is 0.
 */
export const SOLID_ACTS: ActChoice[] = Object.values(ACT_CARDS)
  .slice(0, ACTS_OFFERED)
  .map((card, i) => ({ index: i === 0 ? 0 : i + 1, ...card }));

/** The act that opens the Playground once it is done: Act 5, the last one. */
const LAST_ACT = Object.keys(ACT_CARDS).length;
export const PLAYGROUND_ACT: number | undefined = ACTS_OFFERED < LAST_ACT ? undefined : LAST_ACT;
