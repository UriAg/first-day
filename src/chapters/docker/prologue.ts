import { LUMEN } from '../../companies/lumen';

/**
 * Lucía's messages in the Prólogo. Source of truth: chapters/docker/script.md, "Prólogo".
 * Provisional: in B3 the mission engine sends these messages and validates the Prólogo.
 */

export const LUCIA = LUMEN.people.lucia;
export const WIKI_ONBOARDING_URL = `${LUMEN.sites.wiki}/plataforma/onboarding`;
export const STORE_URL = LUMEN.sites.store;

export interface ScriptedMessage {
  text: string;
  /** When it starts: on page load or when the user first opens the chat. */
  trigger: 'start' | 'chatOpened';
  /** Wait before starting to type, in ms (from the previous message or the trigger). */
  delayMs: number;
  /** How long "typing…" lasts, in ms. */
  typingMs: number;
}

export const prologueMessages: ScriptedMessage[] = [
  {
    text: '¡Hola! Soy Lucía, la tech lead del equipo. ¡Bienvenida/o a Lumen!',
    trigger: 'start',
    delayMs: 2500,
    typingMs: 0,
  },
  {
    text: 'Ya tenés acceso a prod-01, nuestro servidor de producción. Entrás por SSH desde la Terminal: `ssh prod-01`.',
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
