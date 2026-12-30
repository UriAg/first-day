/** Who speaks in the course, and when each act happens. */
import { LUMEN } from '../../../companies/lumen';
import type { ChatMessage } from '../../../engine';

const says =
  (from: string) =>
  (text: string): ChatMessage => ({ from, text });

export const marina = says('marina');
export const nico = says('nico');
export const caro = says('caro');
export const vera = says('vera');
export const lucia = says('lucia');

/**
 * The desktop's clock shows UTC, and this course lives in the customers' time (script, "Settled
 * points"): their time is written as if it were UTC. The code's own clock is the checks'.
 */
export const at = (day: string, time: string) => `${day}T${time}:00Z`;

/** The Prologue and Act 1 are the same morning. */
export const THURSDAY = at('2027-01-14', '09:05');

/** An option of the prediction before a pull request: every one is accepted, and the comparison takes it up. */
export const prediction = (id: string, text: string, reply: string) => ({
  id,
  text,
  correct: true,
  reply: [nico(reply)],
});

/** Said in the «Tickets» channel, with the whole team there. */
export const inTickets = (message: ChatMessage): ChatMessage => ({
  ...message,
  to: LUMEN.channels.tickets.id,
});
