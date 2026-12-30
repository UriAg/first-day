/**
 * What Marina writes in a pull request. The script has the same words (the capture checks it).
 * `{…}` is filled with facts of the player's code. No compiler here: a page can read this alone.
 */
import type { Remark } from './types.ts';

/** Up to three paragraphs. */
type Comment = readonly string[];

/** The remarks that ask for changes: first, second, and third time for the same reason. */
export const CHANGES: Readonly<Record<string, readonly [Comment, Comment, Comment]>> = {
  'cap-twice': [
    [
      'Anda: todos dicen lo que se cobra. Pero ahora el tope está escrito acá y también en {otro}.',
      'Así nació este ticket: se cambió un lugar y nadie se acordó del otro. Cuando Ventas pida otro tope, vuelve a pasar.',
      'Dejá la regla entera en un solo lugar, con la cuenta y el tope juntos, y que los demás se la pidan.',
    ],
    [
      'Sigue habiendo dos topes: este y el de {otro}.',
      'Hacé la prueba: poné 8000 en uno solo, guardá y comprá ese carrito en local. Entre el carrito, el cobro y la factura, alguno va a decir otra cosa. Después dejalo como estaba.',
      'Lo que busco es que con cambiar un lugar alcance.',
    ],
    [
      'Vamos con más detalle: elegí cuál de los dos lugares se queda con la regla entera, este o {otro}.',
      'En el que no elijas, borrá el número y la cuenta, y pedile el descuento a esa función. En el Manual, «Una regla, varias copias» muestra cómo se comparte.',
    ],
  ],
  'sum-twice': [
    [
      'Anda: todos dicen lo que se cobra. Pero la cuenta del cupón se hace acá y también en {otro}.',
      'Si Ventas cambia la forma de calcularlo, hay que acordarse de las dos. Así nació este ticket.',
      'Que la cuenta entera, con el tope adentro, esté en un solo lugar.',
    ],
    [
      'El tope es solo una parte de la regla. También están el porcentaje y cómo se aplican juntos, y eso sigue acá y en {otro}.',
      'Lo que busco es una sola función que reciba la compra y devuelva cuánto se descuenta.',
    ],
    [
      'Vamos con más detalle: elegí una sola función para toda la cuenta, con el porcentaje y el tope adentro.',
      'En los demás lugares no se calcula nada: se le pide a esa función el descuento ya hecho.',
    ],
  ],
  'copied-again': [
    [
      'Lo que pidieron anda. Pero ahora la cuenta del cupón está hecha acá y también en {otro}.',
      'Es lo que le pasó a Ana: cuando Ventas cambie la regla, alguien se va a tener que acordar de los dos lugares.',
      'Que la haga uno solo.',
    ],
    [
      'Sigue habiendo dos cuentas del mismo cupón: esta y la de {otro}. Hoy dan igual.',
      '¿Hace falta hacerla acá, o alcanza con pedirle el resultado a quien ya la hizo?',
    ],
    [
      'Vamos con más detalle: borrá la cuenta de uno de los dos lugares y pedile el descuento a la función que queda.',
    ],
  ],
  'two-texts': [
    [
      'La factura ya dice «Descuento» y el mail quedó igual. Bien ahí.',
      'Pero los dos siguen pasando por `{función}`, y de ahí salen los dos textos. El próximo pedido de Ventas toca lo mismo que usan las facturas.',
      'Separá lo que pide cada uno: que ninguno tenga que pasar por el texto del otro.',
    ],
    [
      'El mail y la factura todavía entran por `{función}`, y adentro se decide cuál de los dos textos va.',
      'Imaginate que mañana Vera pide otra línea y Ventas, un emoji. ¿Cuántas condiciones más entran acá?',
      'La línea del descuento tendría que estar del lado de cada documento.',
    ],
    [
      'Vamos con más detalle. Sacá de `{función}` la línea del descuento, sin condición ni opción que la reemplace.',
      'Después, el mail escribe la suya y la factura, la suya. Lo que nadie pidió distinto puede seguir compartido.',
    ],
  ],
  'one-text': [
    [
      'La factura y el mail ya dicen lo que tienen que decir.',
      'Pero los dos pasan por `{función}`, que tiene escrito el texto de {dueño}. Cuando {dueño} lo cambie, hay que revisar también {otro}.',
      'Ese texto tendría que estar solo del lado de quien lo pide.',
    ],
    [
      'Sigue estando acá: es el texto de {dueño}, adentro de algo que también usa {otro}.',
      'Quien venga a cambiarlo va a tener que revisar los dos documentos, aunque le hayan pedido uno solo.',
    ],
    [
      'Vamos con más detalle: sacá esta línea de `{función}` y escribila en el documento que la necesita.',
      'El otro documento escribe la suya. Lo que nadie pidió distinto puede seguir compartido.',
    ],
  ],
  'date-chooses': [
    [
      'Las facturas viejas ya cierran. Pero acá la fecha decide con qué regla se calcula.',
      'Si alguien cambia el número del tope sin agregar otra fecha, cambian facturas ya cobradas. Lo probé con {monto}: la de Ana pasó a descontar {monto}.',
      'Lo que ya se cobró no tendría que depender de la regla.',
    ],
    [
      'Sigue dependiendo de la fecha: cada cambio de Ventas va a necesitar una más, y alguien que se acuerde de agregarla.',
      'La factura no pregunta cuánto se descuenta. Pregunta cuánto se descontó. ¿Quién lo sabe?',
    ],
    [
      'Vamos con más detalle: el día de la compra ya se hizo esta cuenta, y el resultado se guardó.',
      'Mirá qué datos tiene un `Order` en `api/src/orders/types.ts`. Con eso no hace falta ni la fecha ni la regla.',
    ],
  ],
  'today-rules': [
    [
      'Las facturas viejas ya cierran. Pero acá la factura sigue calculando el descuento con la regla del cupón.',
      'Si alguien cambia el número del tope, cambian facturas ya cobradas. Lo probé con {monto}: la de Ana pasó a descontar {monto}.',
      'Lo que ya se cobró no tendría que depender de la regla.',
    ],
    [
      'Todavía se calcula. Mientras la factura use la regla, quien toque la regla puede cambiarle el pasado.',
      'La factura no pregunta cuánto se descuenta. Pregunta cuánto se descontó. ¿Quién lo sabe?',
    ],
    [
      'Vamos con más detalle: el día de la compra ya se hizo esta cuenta, y el resultado se guardó.',
      'Mirá qué datos tiene un `Order` en `api/src/orders/types.ts`. Con eso no hace falta la regla.',
    ],
  ],
  'old-rule-kept': [
    [
      'Las facturas viejas ya cierran. Pero para algunas se vuelve a hacer la cuenta acá, con una regla que ya no existe.',
      'Cuando un cupón cambie o se borre, esas facturas van a decir otra cosa.',
      'Una compra ya hecha no tendría que cambiar por nada de eso.',
    ],
    [
      'Sigue habiendo una cuenta para las compras viejas. Hoy da bien porque conocemos esa regla.',
      'La factura no pregunta cuánto se descontaría. Pregunta cuánto se descontó. ¿Quién lo sabe?',
    ],
    [
      'Vamos con más detalle: el día de la compra ya se hizo esta cuenta, y el resultado se guardó.',
      'Mirá qué datos tiene un `Order` en `api/src/orders/types.ts`. Sirve igual para las viejas y para las nuevas.',
    ],
  ],
};

/** The remarks of an approval. Each one names only what the probe saw. */
export const APPROVALS: Readonly<Record<string, Comment>> = {
  'rule-approved': [
    'La cuenta del cupón está en un solo lugar, `{función}`, y de ahí sale lo que dicen todos.',
    'Cuando Ventas cambie la regla, el carrito, el cobro, el mail y la factura se enteran juntos.',
  ],
  'left-behind': [
    'Un detalle, que no frena nada: `{función}` quedó acá y ya no la usa nadie. Si la borrás, el próximo no se confunde.',
  ],
  'texts-approved': [
    'El mail y la factura ya escriben cada uno lo suyo.',
    'Ventas puede cambiar su texto cuando quiera, y esta línea no se entera.',
    'Si te quedaron líneas parecidas en los dos, acá está bien. La cuenta del cupón era una sola regla, para todos. Estos textos los pide gente distinta, y van a cambiar por separado.',
  ],
  'texts-approved-common': [
    'Cada documento escribe su línea del descuento, y lo que nadie pidió distinto sigue junto en `{función}`.',
    'Ventas puede cambiar su texto cuando quiera, y esta línea no se entera.',
    'Si te quedaron líneas parecidas en los dos, acá está bien. La cuenta del cupón era una sola regla, para todos. Estos textos los pide gente distinta, y van a cambiar por separado.',
  ],
  'invoice-reads-it': [
    'La factura lee lo que se guardó ese día. Ventas puede cambiar el cupón mil veces, y lo que ya se cobró queda como fue.',
  ],
  'invoice-works-it-out': [
    'La factura saca el descuento de lo que se cobró ese día, sin preguntarle a la regla de hoy. Lo que ya pasó queda como fue.',
  ],
  'email-asks-the-rule': [
    'Lo anoto para más adelante, no frena nada: el mail sigue calculando el descuento con la regla del cupón. Hoy está bien, porque sale el mismo día de la compra.',
  ],
  approved: ['El carrito y el cobro dicen lo mismo, y si cambia la regla cambian juntos.'],
};

/** What she writes when the change does not work yet, by the check that fails first. */
export const NOT_YET: Readonly<Record<string, string>> = {
  compiles: 'El CI quedó en rojo: no compila. En el editor, en Problemas, está la línea.',
  'tests-pass': 'El CI quedó en rojo: hay un test que no pasa. Miralo antes de que lo revise.',
  'charge-keeps-the-cap':
    'Levanté tu rama y cambió lo que se cobra. El cobro estaba bien: el tope lo pidió Ventas y tiene que seguir.',
  'cart-equals-charge':
    'Levanté tu rama y el carrito todavía no dice lo que se cobra. Probalo en local, también con otros productos.',
  'cart-adds-up':
    'Levanté tu rama: el total del carrito está bien, pero el descuento que muestra es otro. A quien compra no le va a cerrar la cuenta.',
  'documents-are-unchanged':
    'Levanté tu rama y cambió el mail o la factura. Para este ticket tenían que quedar igual.',
  'invoice-says-discount':
    'Levanté tu rama y la factura todavía no dice «Descuento» con el monto. Es lo que pidió Vera.',
  'email-keeps-its-text':
    'Levanté tu rama y cambió el mail de compra. El «¡Ahorraste!» lo pidió Ventas, y ahí está bien.',
  'rest-of-the-documents':
    'Levanté tu rama y en el mail o en la factura cambió algo más que el descuento. Compará con producción.',
  'invoice-total-is-unchanged':
    'Levanté tu rama y una factura cambió algo más que el descuento. El total y el IVA ya se cobraron: no se tocan.',
  'invoice-says-what-was-charged':
    'Levanté tu rama y hay facturas que no cierran. Abrí varias en local, las de antes y las de ahora: productos menos descuento tiene que dar el total.',
  'prices-are-unchanged':
    'Levanté tu rama y cambió un precio de la tienda. Eso no era parte del ticket.',
};

const fill = (text: string, names: Remark['names']) =>
  text.replace(/\{([^{}]+)\}/g, (whole, name: string) => names[name] ?? whole);

/** `times`: how many times this reason was already said in the mission. */
export function commentFor({ reason, names }: Remark, times = 0): string[] {
  const comment = CHANGES[reason]?.[Math.min(times, 2)] ?? APPROVALS[reason];
  if (!comment) throw new Error(`Nobody says ${reason}`);
  return comment.map((text) => fill(text, names));
}
