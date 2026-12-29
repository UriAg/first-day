/** The Prologue, "Un pedido que no cierra" (script, section 2). */
import { happened } from '../../../engine';
import type { SolidCondition } from '../conditions';
import type { SolidAct } from '../content';
import type { AppId } from '../events';
import { WIKI_WELCOME_URL } from '../wiki';
import { createWorld } from '../world';
import { nico, THURSDAY } from './people';

const appOpened = (app: AppId): SolidCondition =>
  happened((event) => event.type === 'app.opened' && event.app === app);

export const prologue: SolidAct = {
  id: 'prologue',
  title: 'Prólogo',
  initialState: () => createWorld('act1', { now: THURSDAY }),
  transition: [],
  manual: ['what-is-solid', 'reading-this-code', 'how-code-is-checked', 'compiler-errors'],
  mapStart: ['names:orders-api'],
  flowsIntoNext: true,
  missions: [
    {
      id: 'P.1',
      title: 'Tu primer pedido',
      type: 'tour',
      effects: ['orders:ana-cart'],
      trigger: [
        nico(
          '¡Hola! Soy Nico, del equipo API. ¡Qué bueno que llegaste! Con vos ya somos dos para los pedidos.',
        ),
        nico('Abrí Pedidos y mirá el carrito de Ana Ríos. Hay algo que no cierra.'),
      ],
      goal: 'Mirá el carrito de Ana en Pedidos y después abrí el Proyecto. Lo demás, cuando quieras.',
      steps: [
        {
          id: 'order',
          label: 'Abrí Pedidos y compará lo que dice el carrito con el cobro',
          done: appOpened('pedidos'),
        },
        {
          id: 'project',
          label: 'Abrí el Proyecto: ese pedido sale de ese código',
          done: appOpened('proyecto'),
        },
        {
          id: 'wiki',
          optional: true,
          label: 'Leé la bienvenida del equipo en la Wiki',
          done: happened((e) => e.type === 'wiki.opened' && e.url === WIKI_WELCOME_URL),
        },
        {
          id: 'manual',
          optional: true,
          label: 'En el Manual, «¿Qué es SOLID?»',
          done: happened((e) => e.type === 'guide.tab' && e.tab === 'manual'),
        },
      ],
      hints: [
        'Lo que falta está en la lista de arriba. Si hacés clic en un paso, se ilumina la ventana que tenés que abrir.',
        'Pedidos y Proyecto están abajo, en el panel. En Pedidos, compará «El carrito dice» con «Se cobró».',
        'El carrito de Ana dice $ 40.000 y se cobraron $ 45.000. Los dos números salen del código que ves en el Proyecto. Con abrir las dos ventanas ya arrancás.',
      ],
      closing: [],
    },
  ],
  closing: [],
  estimatedMinutes: 3,
};
