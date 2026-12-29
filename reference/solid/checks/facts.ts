import { api, order } from './lumen.ts';
import type { Project } from './types.ts';

export interface Fact {
  act: string;
  what: string;
  is: unknown;
  /** The solution where it happens, when the base alone does not show it. */
  from?: string;
  ask(project: Project): unknown;
}

/** The last sentence of the confirmation email: how the order arrives. */
export function emailTextFor(project: Project, shipping: string): string | undefined {
  const body = api(project).pay(order({ shipping }), 'card').emails[0]?.body;
  return body?.split('Ya recibimos tu pago. ')[1];
}
