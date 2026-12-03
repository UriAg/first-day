/**
 * Mensajes de Lucía en el Prólogo. Fuente de verdad: capitulos/docker/guion.md, "Prólogo".
 * Es una versión provisoria: en B3 el motor de misiones manda estos mensajes y valida el Prólogo.
 */

export const LUCIA = {
  id: 'lucia',
  name: 'Lucía',
  title: 'Tech lead',
  initials: 'LU',
  color: '#b4568c',
} as const;

export const WIKI_ONBOARDING_URL = 'https://wiki.lumen.example/plataforma/onboarding';
export const STORE_URL = 'https://lumen.example';

export interface ScriptedMessage {
  text: string;
  /** Cuándo empieza: al cargar la página o cuando el usuario abre el chat por primera vez. */
  trigger: 'start' | 'chatOpened';
  /** Espera antes de empezar a escribir, en ms (desde el mensaje anterior o el disparador). */
  delayMs: number;
  /** Cuánto dura el "escribiendo…", en ms. */
  typingMs: number;
}

export const prologoMessages: ScriptedMessage[] = [
  {
    text: '¡Hola! Soy Lucía, la tech lead del equipo. ¡Bienvenida/o a Lumen!',
    trigger: 'start',
    delayMs: 2500,
    typingMs: 0,
  },
  {
    text: 'Ya tenés acceso a prod-01, nuestro servidor de producción. La Terminal del escritorio está conectada ahí.',
    trigger: 'chatOpened',
    delayMs: 900,
    typingMs: 1800,
  },
  {
    text: `Antes de tocar nada, leé la página de onboarding de nuestra Wiki. Es cortita: ${WIKI_ONBOARDING_URL}`,
    trigger: 'chatOpened',
    delayMs: 600,
    typingMs: 2200,
  },
];
