/** The Prologue, from chapters/solid/script.md (section 2). */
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
      title: 'Primeros pasos',
      type: 'tour',
      trigger: [
        marina(
          '¡Hola! Soy Marina, la tech lead del equipo API. ¡Qué bueno que ya estés en Lumen! 👋',
        ),
        marina(
          'Somos los que calculamos cuánto sale una compra, la cobramos y armamos los mails y las facturas. Con vos somos tres: Nico es el otro dev, y escribió buena parte de lo que vas a ver.',
        ),
        marina(
          `Para arrancar, leé la bienvenida del equipo en la Wiki. Es cortita: ${WIKI_WELCOME_URL}`,
        ),
      ],
      goal: 'Leé a Marina y la bienvenida del equipo, y abrí el proyecto. Con eso arranca el día.',
      steps: [
        {
          id: 'chat',
          label: 'Leé los mensajes de Marina en Charla',
          done: happened((event) => event.type === 'chat.caughtUp'),
        },
        {
          id: 'wiki',
          label: 'Leé la bienvenida del equipo en la Wiki',
          done: happened((event) => event.type === 'wiki.opened' && event.url === WIKI_WELCOME_URL),
        },
        {
          id: 'project',
          label: 'Abrí el proyecto en el Editor',
          done: happened((event) => event.type === 'app.opened' && event.app === 'proyecto'),
        },
        {
          id: 'manual',
          optional: true,
          label: 'Abrí el Manual: ahí está «¿Qué es SOLID?» (opcional)',
          done: happened((event) => event.type === 'guide.tab' && event.tab === 'manual'),
        },
      ],
      hints: [
        'Lo que falta está en «Primeros pasos», en Primer Día. Si hacés clic en un paso, se ilumina la app que tenés que abrir.',
        'La Wiki se abre con el link que te pasó Marina, o desde los favoritos del Navegador. El proyecto está en el Editor, en el panel de abajo.',
        'Hacé clic en el link de Marina: es una página corta, y no hace falta aprenderla. Después abrí el Editor. A la izquierda vas a ver `api`, que es lo nuestro, y `web`, que es de otro equipo. Con eso alcanza para empezar.',
      ],
      closing: [],
    },
    {
      id: 'P.2',
      title: 'Primeros pasos',
      type: 'tour',
      trigger: [],
      goal: 'Contale a Marina cuando estés listo para arrancar.',
      questions: [
        {
          id: 'p-ready',
          ask: [marina('¿Cómo vas? ¿Pudiste leer la Wiki y abrir el proyecto?')],
          options: [
            {
              id: 'yes',
              text: 'Sí, ya está',
              correct: true,
              reply: [
                marina(
                  '¡Genial! Acá se trabaja así: cambiás el código en tu máquina, lo probás en local y abrís una PR. Yo la reviso y, cuando la mergeás, el CI la lleva a producción.',
                ),
                marina(
                  'Los pedidos llegan por «Tickets». Ahí están Caro, de Soporte, y Vera, de Administración. Si algo no se entiende, preguntá sin vueltas 🙂',
                ),
              ],
            },
          ],
        },
      ],
      hints: [],
      closing: [],
    },
  ],
  closing: [],
  estimatedMinutes: 4,
};
