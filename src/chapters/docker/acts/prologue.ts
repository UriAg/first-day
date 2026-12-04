/**
 * Prologue — "Tu escritorio". Source of truth: chapters/docker/script.md, "Prologue" and
 * "Prologue — executable detail".
 */
import { any, happened, type Act } from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
import { act1World } from '../world/act1';
import { WIKI_ONBOARDING_URL } from '../wiki';
import { lucia, ranLine, type LumenEvent } from '../events';
import { dockerOnNotebook, firstConnection, neverComposeDown, readOnly } from './shared';

/** Item 4: an SSH connection to prod-01, interactive or one-shot. */
const connected = any<DockerWorld, LumenEvent>(
  happened((e) => e.type === 'ssh.connected'),
  happened((e) => e.type === 'command.executed' && e.argv[0] === 'ssh' && e.exitCode === 0),
);

export const prologue: Act<DockerWorld, LumenEvent> = {
  id: 'prologue',
  title: 'Prólogo',
  initialState: act1World,
  transition: [],
  manual: ['what-is-docker'],
  flowsIntoNext: true,
  reactions: [dockerOnNotebook, firstConnection],
  guards: [neverComposeDown, readOnly],
  missions: [
    {
      id: 'P.1',
      title: 'Primeros pasos',
      type: 'tour',
      trigger: [
        lucia('¡Hola! Soy Lucía, la tech lead del equipo. ¡Qué bueno tenerte en Lumen!'),
        lucia(
          'Ya tenés acceso a prod-01, nuestro servidor de producción. Entrás por SSH desde la Terminal: `ssh prod-01`.',
        ),
        lucia(
          `Antes de tocar nada, leé la página de onboarding de nuestra Wiki. Es cortita: ${WIKI_ONBOARDING_URL}`,
        ),
      ],
      goal: 'Conocé tu escritorio: cinco cositas, en el orden que quieras.',
      steps: [
        {
          id: 'chat',
          label: 'Leé los mensajes de Lucía en Charla',
          done: happened((e) => e.type === 'chat.caughtUp'),
        },
        {
          id: 'wiki',
          label: 'Leé la página de onboarding de la wiki hasta el final',
          done: happened((e) => e.type === 'wiki.read' && e.url === WIKI_ONBOARDING_URL),
        },
        {
          id: 'help',
          label: 'Abrí la Terminal y escribí `help`',
          done: any(
            ranLine('notebook', (l) => l === 'help', 'act'),
            ranLine('server', (l) => l === 'help', 'act'),
          ),
        },
        { id: 'ssh', label: 'Conectate al servidor con `ssh prod-01`', done: connected },
        {
          id: 'manual',
          label: 'Abrí el Manual: ahí está «¿Qué es Docker y para qué sirve?»',
          done: happened((e) => e.type === 'guide.tab' && e.tab === 'manual'),
        },
      ],
      hints: [
        'Lo que falta está en «Primeros pasos», en Primer Día. Si no sabés dónde está algo, hacé clic en el ítem: se ilumina la app que tenés que abrir.',
        'El paso que más cuesta es el del servidor: en la Terminal escribí `ssh prod-01`. Lucía te lo pasó en Charla, y también está en la wiki, en «Dónde corre».',
        'Tu Terminal arranca en tu notebook, y Docker está en prod-01. `ssh prod-01` te conecta sin contraseña porque tu clave ya está en la notebook: vas a ver la bienvenida de Ubuntu y el prompt cambia de `dev@lumen-nb:~$` a `dev@prod-01:~$`. Ahora estás en el servidor. El resto de los ítems está en la lista de «Primeros pasos»: hacé clic en cada uno para ver dónde está su app.',
      ],
      closing: [],
    },
    {
      id: 'P.2',
      title: 'Primeros pasos',
      type: 'tour',
      trigger: [],
      goal: 'Contale a Lucía cuando estés listo para arrancar.',
      questions: [
        {
          id: 'p-ready',
          ask: [lucia('¿Cómo vas? ¿Pudiste entrar a prod-01?')],
          options: [{ id: 'yes', text: 'Sí, ya entré', correct: true, reply: [] }],
        },
      ],
      hints: [],
      closing: [],
    },
  ],
  closing: [],
  estimatedMinutes: 4,
};
