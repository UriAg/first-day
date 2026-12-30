/** The Prologue. Its texts are provisional: the story is written in chapters/solid/script.md. */
import { happened } from '../../../engine';
import type { SolidAct } from '../content';
import { WIKI_WELCOME_URL } from '../wiki';
import { createWorld } from '../world';
import { marina, THURSDAY } from './people';

export const prologue: SolidAct = {
  id: 'prologue',
  title: 'Prólogo',
  initialState: () => createWorld('act1', { now: THURSDAY }),
  transition: [],
  manual: [
    'what-is-solid',
    'reading-this-code',
    'how-a-change-ships',
    'how-code-is-checked',
    'compiler-errors',
  ],
  mapStart: ['names:orders-api'],
  flowsIntoNext: true,
  missions: [
    {
      id: 'P.1',
      title: 'Tu primer día',
      type: 'tour',
      trigger: [
        marina(
          '¡Hola! Soy Marina, la tech lead del equipo API. Hacemos lo que hay detrás de la tienda: el carrito, el cobro, los mails y las facturas.',
        ),
        marina(
          'Hoy vas a trabajar conmigo: yo te paso los pedidos y reviso lo que hacés. Date una vuelta por el Proyecto mientras llega el primero.',
        ),
      ],
      goal: 'Leé a Marina y abrí el Proyecto. Lo demás, cuando quieras.',
      steps: [
        {
          id: 'chat',
          label: 'Leé lo que te escribió Marina en la Charla',
          done: happened((event) => event.type === 'chat.caughtUp'),
        },
        {
          id: 'project',
          label: 'Abrí el Proyecto: es el repo de Lumen, y tu equipo lleva `api/`',
          done: happened((event) => event.type === 'app.opened' && event.app === 'proyecto'),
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
        'La Charla y el Proyecto están abajo, en el panel.',
        'Con leer los mensajes de Marina en la Charla y abrir el Proyecto ya arrancás.',
      ],
      closing: [],
    },
  ],
  closing: [],
  estimatedMinutes: 3,
};
